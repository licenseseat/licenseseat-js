import { afterEach, describe, expect, it, vi } from "vitest";
import { http, HttpResponse } from "msw";

import { LicenseSeatSDK } from "../src/LicenseSeat.js";
import { APIError, ConfigurationError } from "../src/errors.js";
import {
  buildMockOfflineToken,
  mockData,
  mockActivationResponse,
  mockDeactivationResponse,
  mockLicenseObject,
  mockValidValidationResponse,
} from "./mocks/handlers.js";
import { server } from "./mocks/server.js";

const API_BASE = "https://licenseseat.com/api/v1";

function isDenialRecord(serialized) {
  const validation = serialized ? JSON.parse(serialized).validation : null;
  return Boolean(validation && validation.valid === false && validation.code === "not_entitled");
}

function deferred() {
  let resolve;
  const promise = new Promise((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

describe("SDK lifecycle security", () => {
  const instances = [];

  function create(overrides = {}) {
    const instance = new LicenseSeatSDK({
      apiKey: mockData.apiKey,
      productSlug: mockData.productSlug,
      autoInitialize: false,
      autoValidateInterval: 0,
      heartbeatInterval: 0,
      networkRecheckInterval: 0,
      offlineLicenseRefreshInterval: 0,
      maxRetries: 0,
      retryDelay: 0,
      telemetryEnabled: false,
      ...overrides,
    });
    instances.push(instance);
    return instance;
  }

  it.each(["activate", "validate", "offline-token", "machine-file", "heartbeat", "deactivate"])(
    "sends a telemetry-independent software version only for gated actions (%s)",
    async (action) => {
      const instance = create({ softwareVersion: "3.2.1", appVersion: "4.0" });
      let received;
      server.use(http.post(`${API_BASE}/products/:slug/licenses/${action}`, async ({ request }) => {
        received = await request.json();
        return HttpResponse.json({ ok: true });
      }));
      await instance.apiCall(instance.licenseActionPath(action), {
        method: "POST",
        body: { license_key: mockData.validLicenseKey },
      });
      expect(received).not.toHaveProperty("telemetry");
      if (action === "deactivate") {
        expect(received).not.toHaveProperty("software_version");
      } else {
        expect(received.software_version).toBe("3.2.1");
      }
    }
  );

  it("does not promote a telemetry version to an explicit declaration", async () => {
    const instance = create({ appVersion: "4.0" });
    let received;
    server.use(http.post(`${API_BASE}/products/:slug/licenses/validate`, async ({ request }) => {
      received = await request.json();
      return HttpResponse.json({ object: "validation_result", valid: false, code: "version_not_entitled" });
    }));
    const response = await instance.validateLicense(mockData.validLicenseKey, { deviceId: mockData.deviceId });
    expect(response).toMatchObject({ valid: false, code: "version_not_entitled" });
    expect(received).not.toHaveProperty("telemetry");
    expect(received).not.toHaveProperty("software_version");
  });

  it.each(["", "a".repeat(65), "1 2", "1\n2", "été", 15])(
    "rejects an invalid software version (%j) before sending",
    (softwareVersion) => {
      expect(() => create({ softwareVersion })).toThrow(/softwareVersion/);
    }
  );

  async function prepareOffline(prefix = "offline_", overrides = {}) {
    const instance = create({
      storagePrefix: prefix,
      offlineFallbackEnabled: true,
      maxOfflineDays: 30,
      signingPublicKeys: { [mockData.keyId]: mockData.publicKey },
      ...overrides,
    });
    await instance.activate(mockData.validLicenseKey, { deviceId: mockData.deviceId });
    await vi.waitFor(() => {
      expect(instance.syncingOfflineAssets).toBe(false);
      expect(instance.cache.getOfflineToken()).not.toBeNull();
    });
    return instance;
  }

  afterEach(() => {
    for (const instance of instances.splice(0)) instance.destroy();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("expires a running trial without waiting for the next validation and accepts a later renewal", async () => {
    const instance = create();
    const cutoff = Date.now() + 60_000;
    const license = {
      ...mockLicenseObject,
      expires_at: new Date(cutoff).toISOString(),
      metadata: { demo: true, upgrade_url: "https://example.test/upgrade" },
    };
    vi.spyOn(instance, "apiCall")
      .mockResolvedValueOnce({ ...mockActivationResponse, license })
      .mockResolvedValueOnce({ ...mockValidValidationResponse, license: mockLicenseObject });
    await instance.activate(mockData.validLicenseKey, { deviceId: mockData.deviceId });
    vi.useFakeTimers();
    vi.setSystemTime(cutoff - 1);
    expect(instance.hasEntitlement("pro")).toBe(true);
    vi.setSystemTime(cutoff);
    expect(instance.hasEntitlement("pro")).toBe(false);
    expect(instance.getStatus()).toMatchObject({ status: "invalid", message: "license_expired" });
    vi.setSystemTime(cutoff - 5_000);
    expect(instance.hasEntitlement("pro")).toBe(false);
    await instance.validateLicense(mockData.validLicenseKey);
    expect(instance.getStatus().status).toBe("active");
  });

  it.each([1, 30])("checks the earliest signed and local offline deadline at runtime (%i days)", async (days) => {
    const instance = await prepareOffline("runtime_offline_", { maxOfflineDays: days });
    server.use(http.post(`${API_BASE}/products/:slug/licenses/validate`, () => HttpResponse.error()));
    const token = instance.cache.getOfflineToken().token;
    const deadline = Math.min(token.exp, token.iat + days * 86_400) * 1_000;
    const result = await instance.validateLicense(mockData.validLicenseKey);
    expect(result).toMatchObject({ valid: true, offline: true });
    vi.useFakeTimers();
    vi.setSystemTime(deadline - 1);
    expect(instance.hasEntitlement("pro")).toBe(true);
    vi.setSystemTime(deadline);
    expect(instance.getStatus()).toMatchObject({ status: "offline-invalid", message: "offline_expired" });
    expect(instance.hasEntitlement("pro")).toBe(false);
  });

  it("keeps a validation, its feature list and activation identity independent of caller edits", async () => {
    const instance = create();
    const activation = await instance.activate(mockData.validLicenseKey, { deviceId: mockData.deviceId });
    activation.device_id = "discarded-test-edit";
    activation.activation.license.active_entitlements.length = 0;
    expect(instance.getStatus().device).toBe(mockData.deviceId);
    expect(instance.hasEntitlement("pro")).toBe(true);
    const validation = await instance.validateLicense(mockData.validLicenseKey);
    validation.active_entitlements.push({ key: "unexpected" });
    instance.getStatus().entitlements.push({ key: "extra" });
    instance.checkEntitlement("pro").entitlement.key = "edited";
    expect(instance.hasEntitlement("pro")).toBe(true);
    for (const key of ["unexpected", "extra", "edited"]) expect(instance.hasEntitlement(key)).toBe(false);
  });

  it("filters expired entitlements in status while the perpetual license remains active", async () => {
    const instance = create();
    await instance.activate(mockData.validLicenseKey, { deviceId: mockData.deviceId });
    vi.useFakeTimers();
    vi.setSystemTime(Date.now() + 31 * 86_400_000);
    expect(instance.getStatus().entitlements.map((entry) => entry.key)).toEqual(["pro"]);
    expect(instance.checkEntitlement("beta").reason).toBe("expired");
  });

  it("allows timer retries after a validation or heartbeat throws", async () => {
    const instance = create({ autoValidateInterval: 100, heartbeatInterval: 100 });
    vi.useFakeTimers();
    vi.spyOn(instance, "apiCall").mockResolvedValue(mockActivationResponse);
    await instance.activate(mockData.validLicenseKey, { deviceId: mockData.deviceId });
    const validation = vi.spyOn(instance, "validateLicense")
      .mockRejectedValueOnce(new Error("lost connection"))
      .mockResolvedValueOnce({ valid: true, offline: true })
      .mockResolvedValue({ valid: true, offline: false });
    const heartbeat = vi.spyOn(instance, "heartbeat").mockRejectedValue(new Error("offline"));
    const failed = vi.fn();
    instance.on("validation:auto-failed", failed);
    await vi.advanceTimersByTimeAsync(310);
    expect(validation).toHaveBeenCalledTimes(3);
    expect(failed).toHaveBeenCalledOnce();
    expect(heartbeat).toHaveBeenCalledTimes(4);
  });

  it("reports failed revalidation after a reconnect without restoring access", async () => {
    const instance = create({ networkRecheckInterval: 10 });
    vi.useFakeTimers();
    instance.online = false;
    instance.currentLicense = { license_key: mockData.validLicenseKey };
    vi.spyOn(instance, "apiCall").mockResolvedValue({ status: "healthy" });
    vi.spyOn(instance, "validateLicense").mockRejectedValue(new Error("connection interrupted"));
    instance.startConnectivityPolling();
    await vi.advanceTimersByTimeAsync(10);
    expect(instance.connectivityTimer).toBeNull();
    expect(instance.hasEntitlement("pro")).toBe(false);
  });

  it("revalidates cached identity online before restoring authority", async () => {
    localStorage.setItem("restore_license", JSON.stringify({
      license_key: mockData.validLicenseKey,
      device_id: mockData.deviceId,
      activated_at: new Date().toISOString(),
      last_validated: new Date().toISOString(),
      validation: { valid: true, active_entitlements: [{ key: "forged" }] },
    }));
    const instance = create({
      storagePrefix: "restore_",
      autoInitialize: true,
    });

    expect(instance.hasEntitlement("forged")).toBe(false);
    await vi.waitFor(() => expect(instance.getStatus().status).toBe("active"));
    expect(instance.hasEntitlement("pro")).toBe(true);
    instance.initialize();
    expect(instance.initialized).toBe(true);
  });

  it("restores offline authority across reloads only with an explicitly pinned key", async () => {
    const first = await prepareOffline("pinned_reload_");
    first.destroy();
    const reloaded = create({
      apiKey: null,
      storagePrefix: "pinned_reload_",
      autoInitialize: true,
      offlineFallbackEnabled: true,
      maxOfflineDays: 30,
      signingPublicKeys: { [mockData.keyId]: mockData.publicKey },
    });

    await vi.waitFor(() => expect(reloaded.getStatus().status).toBe("offline-valid"));
    expect(reloaded.hasEntitlement("pro")).toBe(true);
  });

  it("uses signed offline authority only for transport failures", async () => {
    const instance = await prepareOffline("network_fallback_");
    server.use(http.post(`${API_BASE}/products/:slug/licenses/validate`, () => HttpResponse.error()));

    const result = await instance.validateLicense(mockData.validLicenseKey);

    expect(result).toMatchObject({ valid: true, offline: true });
    expect(instance.getStatus().status).toBe("offline-valid");
    expect(instance.hasEntitlement("pro")).toBe(true);
    expect(instance.online).toBe(false);
  });

  it.each([401, 403, 500, 503])(
    "does not hide an explicit HTTP %s denial behind offline fallback",
    async (status) => {
      const instance = await prepareOffline(`denial_${status}_`);
      server.use(http.post(`${API_BASE}/products/:slug/licenses/validate`, () =>
        HttpResponse.json({
          error: { code: status === 503 ? "temporary" : "unauthorized", message: "Denied" },
        }, { status })
      ));

      await expect(instance.validateLicense(mockData.validLicenseKey)).rejects.toMatchObject({ status });
      expect(instance.hasEntitlement("pro")).toBe(false);
    }
  );

  it.each(["device_not_activated", "version_not_entitled", "seat_limit_exceeded"])(
    "keeps a heartbeat refusal (%s) effective across a subsequent connection failure", async (code) => {
      const instance = await prepareOffline("heartbeat_refusal_");
      server.use(http.post(`${API_BASE}/products/:slug/licenses/heartbeat`, () =>
        HttpResponse.json({ error: { code, message: "Denied" } }, { status: 422 })
      ));
      await expect(instance.heartbeat()).rejects.toMatchObject({ status: 422 });
      await expect(instance.verifyCachedOffline()).resolves.toMatchObject({ valid: false, code });
      expect(instance.hasEntitlement("pro")).toBe(false);
      await instance.validateLicense(mockData.validLicenseKey);
      expect(instance.hasEntitlement("pro")).toBe(true);
    }
  );

  describe("offline token readiness", () => {
    const options = {
      storagePrefix: "ready_",
      offlineFallbackEnabled: true,
      maxOfflineDays: 30,
      signingPublicKeys: { [mockData.keyId]: mockData.publicKey },
    };

    it.each(["absent", "blocked", "quota", "ignored", "unreadable"])(
      "keeps online access without reporting a cached token when storage is %s",
      async (failure) => {
        const storage = globalThis.localStorage;
        const blocked = () => { throw new Error("storage blocked"); };
        let instance;
        try {
          if (failure === "absent") globalThis.localStorage = undefined;
          if (failure === "blocked") {
            globalThis.localStorage = { getItem: blocked, setItem: blocked, removeItem: blocked };
          }
          instance = create(options);
        } finally {
          globalThis.localStorage = storage;
        }
        if (failure === "quota" || failure === "ignored") {
          const write = storage.setItem.bind(storage);
          vi.spyOn(storage, "setItem").mockImplementation((key, value) => {
            if (key !== "ready_offline_token") return write(key, value);
            if (failure === "quota") throw new Error("quota exceeded");
          });
        }
        if (failure === "unreadable") {
          const read = storage.getItem.bind(storage);
          vi.spyOn(storage, "getItem").mockImplementation((key) =>
            key === "ready_offline_token" ? blocked() : read(key)
          );
        }
        const fetched = vi.fn();
        const ready = vi.fn();
        instance.on("offlineToken:fetched", fetched);
        instance.on("offlineToken:ready", ready);
        await instance.activate(mockData.validLicenseKey, { deviceId: mockData.deviceId });
        await expect(instance.syncOfflineAssets()).resolves.toBeUndefined();
        expect(fetched).toHaveBeenCalled();
        expect(ready).not.toHaveBeenCalled();
        await expect(instance.verifyCachedOffline()).resolves.toMatchObject({
          valid: false, code: "no_offline_token",
        });
        expect(instance.getStatus().status).toBe("active");
        expect(instance.hasEntitlement("pro")).toBe(true);
      }
    );

    it("does not mistake an older token for the replacement and reports readiness after a retry", async () => {
      const instance = await prepareOffline(options.storagePrefix);
      const old = instance.cache.getOfflineToken();
      const write = localStorage.setItem.bind(localStorage);
      const ignored = vi.spyOn(localStorage, "setItem").mockImplementation((key, value) => {
        if (key !== "ready_offline_token") write(key, value);
      });
      const ready = vi.fn();
      instance.on("offlineToken:ready", ready);
      const paid = "LS-PAID-REPLACEMENT";
      await instance.activate(paid, { deviceId: mockData.deviceId });
      await instance.syncOfflineAssets();
      expect(instance.cache.getOfflineToken().canonical).toBe(old.canonical);
      expect(ready).not.toHaveBeenCalled();
      expect(instance.getStatus().status).toBe("active");
      expect(instance.hasEntitlement("pro")).toBe(true);

      ignored.mockRestore();
      await expect(instance.syncOfflineAssets()).resolves.toBeUndefined();
      const current = instance.cache.getOfflineToken();
      expect(current.token.license_key).toBe(paid);
      expect(current.signature.key_id).toBe(old.signature.key_id);
      expect(ready).toHaveBeenCalledExactlyOnceWith({ kid: current.signature.key_id, exp: current.token.exp });
      await expect(instance.verifyCachedOffline()).resolves.toMatchObject({ valid: true, offline: true });
      expect(instance.getStatus().status).toBe("active");
    });
  });

  it("awaits the running refresh for the same activation without issuing a second request", async () => {
    const instance = await prepareOffline("join_");
    const gate = deferred();
    const token = instance.cache.getOfflineToken();
    const fetchToken = vi.spyOn(instance, "getOfflineToken").mockReturnValueOnce(gate.promise);
    const first = instance.syncOfflineAssets();
    const done = vi.fn();
    const second = instance.syncOfflineAssets().then(done);
    await Promise.resolve();
    expect(fetchToken).toHaveBeenCalledOnce();
    expect(done).not.toHaveBeenCalled();
    gate.resolve(token);
    await Promise.all([first, second]);
    expect(done).toHaveBeenCalledOnce();
    expect(instance.syncingOfflineAssets).toBe(false);
  });

  it("fetches paid offline access even if a trial refresh is still pending", async () => {
    const instance = await prepareOffline("upgrade_");
    const old = instance.cache.getOfflineToken();
    const gate = deferred();
    const fetchToken = vi.spyOn(instance, "getOfflineToken").mockReturnValueOnce(gate.promise);
    const trialRefresh = instance.syncOfflineAssets();
    await Promise.resolve();
    expect(fetchToken).toHaveBeenCalledOnce();
    const paid = "LS-PAID-REPLACEMENT";
    await instance.activate(paid, { deviceId: mockData.deviceId });
    expect(fetchToken).toHaveBeenCalledTimes(2);
    await instance.syncOfflineAssets();
    expect(instance.cache.getOfflineToken()?.token.license_key).toBe(paid);
    gate.resolve(old);
    await trialRefresh;
    expect(instance.cache.getOfflineToken()?.token.license_key).toBe(paid);
    await expect(instance.verifyCachedOffline()).resolves.toMatchObject({ valid: true, offline: true });
  });

  it("does not apply an old offline-token refresh failure to a replacement activation", async () => {
    const instance = create();
    await instance.activate(mockData.validLicenseKey, { deviceId: mockData.deviceId });
    const gate = deferred();
    vi.spyOn(instance, "getOfflineToken").mockReturnValueOnce(gate.promise);
    const refresh = instance.syncOfflineAssets();
    vi.spyOn(instance, "apiCall").mockResolvedValueOnce({
      ...mockActivationResponse, license_key: "LS-REPLACEMENT",
      license: { ...mockLicenseObject, key: "LS-REPLACEMENT" },
    });
    await instance.activate("LS-REPLACEMENT", { deviceId: mockData.deviceId });
    gate.resolve(Promise.reject(new APIError("Old activation", 422, { error: { code: "license_revoked" } })));
    await refresh;
    expect(instance.getStatus().status).toBe("active");
    expect(instance.hasEntitlement("pro")).toBe(true);
  });

  // Cross-SDK contract (licenseseat-swift #26): an authoritative denial is never
  // overridden by the offline grant, not by a later outage and not after a reload.
  describe.each([
    [200, "device_not_activated"],
    [200, "seat_limit_exceeded"],
    [200, "not_entitled"],
    [200, "version_not_entitled"],
    [200, "product_mismatch"],
    [200, "FLOATING_NOT_IMPLEMENTED"],
    [200, "named_user_not_implemented"],
    [403, "not_entitled"],
    [403, "version_not_entitled"],
    [422, "product_mismatch"],
    [501, "floating_not_implemented"],
    [501, "named_user_not_implemented"],
  ])("authoritative denial %s %s", (status, code) => {
    const denialHandler = () =>
      status === 200
        ? HttpResponse.json({
          object: "validation_result",
          valid: false,
          code,
          message: "Denied by the server",
        })
        : HttpResponse.json({ error: { code, message: "Denied by the server" } }, { status });

    it("is not overridden by the offline grant after an outage or a reload", async () => {
      const prefix = `authoritative_${status}_${code}_`;
      const instance = await prepareOffline(prefix);

      server.use(http.post(`${API_BASE}/products/:slug/licenses/validate`, denialHandler));
      if (status === 200) {
        await expect(instance.validateLicense(mockData.validLicenseKey)).resolves.toMatchObject({ valid: false });
      } else {
        await expect(instance.validateLicense(mockData.validLicenseKey)).rejects.toMatchObject({ status });
      }
      // A denial is not a revocation: the signed grant stays on disk.
      expect(instance.cache.getOfflineToken()).not.toBeNull();

      server.use(http.post(`${API_BASE}/products/:slug/licenses/validate`, () => HttpResponse.error()));
      const duringOutage = await instance.validateLicense(mockData.validLicenseKey).catch((error) => error);
      expect(duringOutage?.valid).not.toBe(true);
      expect(instance.hasEntitlement("pro")).toBe(false);
      await expect(instance.verifyCachedOffline()).resolves.toMatchObject({
        valid: false,
        code: code.toLowerCase(),
      });
      instance.destroy();

      const reloaded = create({
        apiKey: null,
        storagePrefix: prefix,
        autoInitialize: true,
        offlineFallbackEnabled: true,
        maxOfflineDays: 30,
        signingPublicKeys: { [mockData.keyId]: mockData.publicKey },
      });
      await vi.waitFor(() => expect(reloaded.lastOfflineValidation).toBeTruthy());
      expect(reloaded.getStatus().status).not.toBe("offline-valid");
      expect(reloaded.hasEntitlement("pro")).toBe(false);
    });
  });

  it("clears a recorded denial after a successful online validation", async () => {
    const instance = await prepareOffline("denial_cleared_");
    server.use(http.post(`${API_BASE}/products/:slug/licenses/validate`, () =>
      HttpResponse.json({ object: "validation_result", valid: false, code: "not_entitled", message: "Denied" })
    ));
    await instance.validateLicense(mockData.validLicenseKey);
    server.resetHandlers();
    await expect(instance.validateLicense(mockData.validLicenseKey)).resolves.toMatchObject({ valid: true });
    server.use(http.post(`${API_BASE}/products/:slug/licenses/validate`, () => HttpResponse.error()));
    await expect(instance.validateLicense(mockData.validLicenseKey)).resolves.toMatchObject({
      valid: true,
      offline: true,
    });
  });

  it("retires the offline token when a denial cannot be persisted", async () => {
    const instance = await prepareOffline("denial_unpersisted_");
    vi.spyOn(instance.cache, "setLicense").mockImplementation(() => {});
    server.use(http.post(`${API_BASE}/products/:slug/licenses/validate`, () =>
      HttpResponse.json({ object: "validation_result", valid: false, code: "not_entitled", message: "Denied" })
    ));
    await instance.validateLicense(mockData.validLicenseKey);
    expect(instance.cache.getOfflineToken()).toBeNull();
  });

  // Codex round 1 on #18.
  const VALIDATE = `${API_BASE}/products/:slug/licenses/validate`;
  const deny = (code = "not_entitled") => () =>
    HttpResponse.json({ object: "validation_result", valid: false, code, message: "Denied" });
  const outage = () => HttpResponse.error();

  it.each([
    ["an HTTP 503", () =>
      HttpResponse.json({ error: { code: "service_unavailable", message: "Unavailable" } }, { status: 503 })],
    ["an unrelated invalid result", deny("some_other_reason")],
  ])("keeps a recorded denial through %s (item 1)", async (_label, laterHandler) => {
    const instance = await prepareOffline(`denial_kept_${_label.replace(/\W/g, "_")}_`);
    server.use(http.post(VALIDATE, deny()));
    await instance.validateLicense(mockData.validLicenseKey);
    server.use(http.post(VALIDATE, laterHandler));
    await instance.validateLicense(mockData.validLicenseKey).catch(() => {});
    expect(instance.cache.getLicense().validation).toMatchObject({ valid: false, code: "not_entitled" });
    server.use(http.post(VALIDATE, outage));
    const duringOutage = await instance.validateLicense(mockData.validLicenseKey).catch((error) => error);
    expect(duringOutage?.valid).not.toBe(true);
    expect(instance.hasEntitlement("pro")).toBe(false);
  });

  it("never falls back offline past a denial carried by an HTTP 408 (item 2)", async () => {
    const instance = await prepareOffline("denial_408_");
    server.use(http.post(VALIDATE, () =>
      HttpResponse.json({ error: { code: "NOT_ENTITLED", message: "Denied" } }, { status: 408 })
    ));
    const result = await instance.validateLicense(mockData.validLicenseKey).catch((error) => error);
    expect(result?.valid).not.toBe(true);
    expect(result).toMatchObject({ status: 408 });
    expect(instance.hasEntitlement("pro")).toBe(false);
    expect(instance.cache.getLicense().validation).toMatchObject({ valid: false, code: "NOT_ENTITLED" });
    // A plain 408 (no denial code) still falls back.
    server.resetHandlers();
    await instance.validateLicense(mockData.validLicenseKey);
    server.use(http.post(VALIDATE, () =>
      HttpResponse.json({ error: { code: "request_timeout", message: "Slow" } }, { status: 408 })
    ));
    await expect(instance.validateLicense(mockData.validLicenseKey)).resolves.toMatchObject({
      valid: true,
      offline: true,
    });
  });

  it("lets a denial recorded during offline verification win (item 3)", async () => {
    const instance = await prepareOffline("denial_inflight_");
    const entered = deferred();
    const gate = deferred();
    const verify = instance.verifyOfflineToken.bind(instance);
    instance.verifyOfflineToken = async (...args) => {
      entered.resolve();
      await gate.promise;
      return verify(...args);
    };
    const pending = instance.verifyCachedOffline();
    await entered.promise;
    server.use(http.post(VALIDATE, deny()));
    instance.verifyOfflineToken = verify;
    await instance.validateLicense(mockData.validLicenseKey);
    gate.resolve();
    await expect(pending).resolves.toMatchObject({ valid: false, code: "not_entitled" });
  });

  it("does not let a reload's in-flight offline restore overwrite a newer denial (item 3)", async () => {
    const prefix = "denial_reload_race_";
    const instance = await prepareOffline(prefix);
    instance.destroy();
    const verify = LicenseSeatSDK.prototype.verifyOfflineToken;
    const entered = deferred();
    const gate = deferred();
    vi.spyOn(LicenseSeatSDK.prototype, "verifyOfflineToken").mockImplementation(async function (...args) {
      entered.resolve();
      await gate.promise;
      return verify.apply(this, args);
    });
    const reloaded = create({
      apiKey: null,
      storagePrefix: prefix,
      autoInitialize: true,
      offlineFallbackEnabled: true,
      maxOfflineDays: 30,
      signingPublicKeys: { [mockData.keyId]: mockData.publicKey },
    });
    await entered.promise;
    // Another instance (e.g. another tab) records the denial meanwhile.
    vi.mocked(LicenseSeatSDK.prototype.verifyOfflineToken).mockRestore();
    const other = create({
      storagePrefix: prefix,
      offlineFallbackEnabled: true,
      maxOfflineDays: 30,
      signingPublicKeys: { [mockData.keyId]: mockData.publicKey },
    });
    server.use(http.post(VALIDATE, deny()));
    await other.validateLicense(mockData.validLicenseKey);
    gate.resolve();
    await vi.waitFor(() => expect(reloaded.lastOfflineValidation).toBeTruthy());
    expect(reloaded.lastOfflineValidation).toMatchObject({ valid: false, code: "not_entitled" });
    expect(reloaded.hasEntitlement("pro")).toBe(false);
    expect(reloaded.cache.getLicense().validation).toMatchObject({ valid: false, code: "not_entitled" });
  });

  // Sol round 2 on #18.
  it.each([408, 429, 503])(
    "ends retries on a denial carried by HTTP %s and never falls back past it (r2 item 1)",
    async (status) => {
      const instance = await prepareOffline(`denial_retry_${status}_`, { maxRetries: 3, retryDelay: 0 });
      let calls = 0;
      server.use(http.post(VALIDATE, () => {
        calls += 1;
        if (calls === 1) {
          return HttpResponse.json(
            { error: { code: "NOT_ENTITLED", message: "Denied" } },
            { status, headers: { "Retry-After": "0" } }
          );
        }
        return HttpResponse.error();
      }));
      const result = await instance.validateLicense(mockData.validLicenseKey).catch((error) => error);
      expect(calls).toBe(1);
      expect(result?.valid).not.toBe(true);
      expect(result).toMatchObject({ status });
      expect(instance.hasEntitlement("pro")).toBe(false);
      server.use(http.post(VALIDATE, outage));
      const duringOutage = await instance.validateLicense(mockData.validLicenseKey).catch((error) => error);
      expect(duringOutage?.valid).not.toBe(true);
      expect(instance.hasEntitlement("pro")).toBe(false);
    }
  );

  it("does not apply an old license's denial to a newly activated key (r2 item 2)", async () => {
    const instance = await prepareOffline("denial_other_key_");
    server.use(http.post(VALIDATE, deny()));
    await instance.validateLicense(mockData.validLicenseKey);
    server.resetHandlers();
    const newKey = "LS-TEST-NEW-PAID-LICENSE";
    await instance.activate(newKey, { deviceId: mockData.deviceId });
    await vi.waitFor(() => {
      expect(instance.syncingOfflineAssets).toBe(false);
      expect(instance.cache.getOfflineToken()?.token.license_key).toBe(newKey);
    });
    server.use(http.post(VALIDATE, outage));
    await expect(instance.validateLicense(newKey)).resolves.toMatchObject({ valid: true, offline: true });
    expect(instance.hasEntitlement("pro")).toBe(true);
  });

  it("lifts the denial after an online success even when the full result cannot be cached (r2 item 3)", async () => {
    const prefix = "denial_quota_";
    const instance = await prepareOffline(prefix);
    server.use(http.post(VALIDATE, deny()));
    await instance.validateLicense(mockData.validLicenseKey);
    // Storage is nearly full: the denial record fits, nothing larger does.
    const limit = JSON.stringify(instance.cache.getLicense()).length;
    const write = instance.cache.writeJson.bind(instance.cache);
    vi.spyOn(instance.cache, "writeJson").mockImplementation((suffix, value) =>
      suffix === "license" && JSON.stringify(value).length > limit ? false : write(suffix, value)
    );
    server.resetHandlers();
    await expect(instance.validateLicense(mockData.validLicenseKey)).resolves.toMatchObject({ valid: true });
    server.use(http.post(VALIDATE, outage));
    await expect(instance.validateLicense(mockData.validLicenseKey)).resolves.toMatchObject({
      valid: true,
      offline: true,
    });
    expect(instance.hasEntitlement("pro")).toBe(true);
    instance.destroy();
    // The clear itself reached storage, so a reload is not locked out either.
    expect(isDenialRecord(localStorage.getItem(`${prefix}license`))).toBe(false);
  });

  it("keeps an online-valid override for the session when the denial record cannot be cleared (r2 item 3)", async () => {
    const instance = await prepareOffline("denial_unclearable_");
    server.use(http.post(VALIDATE, deny()));
    await instance.validateLicense(mockData.validLicenseKey);
    const write = instance.cache.writeJson.bind(instance.cache);
    vi.spyOn(instance.cache, "writeJson").mockImplementation((suffix, value) =>
      suffix === "license" ? false : write(suffix, value)
    );
    server.resetHandlers();
    await expect(instance.validateLicense(mockData.validLicenseKey)).resolves.toMatchObject({ valid: true });
    expect(isDenialRecord(localStorage.getItem("denial_unclearable_license"))).toBe(true);
    server.use(http.post(VALIDATE, outage));
    await expect(instance.validateLicense(mockData.validLicenseKey)).resolves.toMatchObject({
      valid: true,
      offline: true,
    });
    // A new denial still takes over from the override.
    server.use(http.post(VALIDATE, deny()));
    await instance.validateLicense(mockData.validLicenseKey);
    server.use(http.post(VALIDATE, outage));
    const duringOutage = await instance.validateLicense(mockData.validLicenseKey).catch((error) => error);
    expect(duringOutage?.valid).not.toBe(true);
  });

  it.each(["revoked", "suspended"])(
    "clears the offline token on a valid:false %s response (item 4)",
    async (code) => {
      const instance = await prepareOffline(`valid_false_${code}_`);
      server.use(http.post(VALIDATE, deny(code)));
      await instance.validateLicense(mockData.validLicenseKey);
      expect(instance.cache.getOfflineToken()).toBeNull();
      server.use(http.post(VALIDATE, outage));
      const duringOutage = await instance.validateLicense(mockData.validLicenseKey).catch((error) => error);
      expect(duringOutage?.valid).not.toBe(true);
    }
  );

  it("keeps the offline fallback after an unrelated invalid result", async () => {
    const instance = await prepareOffline("non_denial_");
    server.use(http.post(`${API_BASE}/products/:slug/licenses/validate`, () =>
      HttpResponse.json({ object: "validation_result", valid: false, code: "some_other_reason", message: "No" })
    ));
    await instance.validateLicense(mockData.validLicenseKey);
    server.use(http.post(`${API_BASE}/products/:slug/licenses/validate`, () => HttpResponse.error()));
    await expect(instance.validateLicense(mockData.validLicenseKey)).resolves.toMatchObject({
      valid: true,
      offline: true,
    });
  });

  it("detects a persisted clock rollback before granting offline authority", async () => {
    const instance = await prepareOffline("clock_rollback_");
    instance.cache.setLastSeenTimestamp(Date.now() + 3_600_000);

    await expect(instance.verifyCachedOffline()).resolves.toMatchObject({
      valid: false,
      code: "clock_tamper",
    });
  });

  it("clears malformed cached identity and its associated offline token", () => {
    localStorage.setItem("malformed_license", JSON.stringify({
      license_key: "bad\nkey",
      device_id: "short",
      activated_at: "not-a-date",
      last_validated: "not-a-date",
    }));
    localStorage.setItem("malformed_offline_token", JSON.stringify({ forged: true }));
    const instance = create({ apiKey: null, storagePrefix: "malformed_" });

    expect(instance.loadCachedIdentity()).toBeNull();
    expect(instance.cache.getLicense()).toBeNull();
    expect(instance.cache.getOfflineToken()).toBeNull();
  });

  it("returns a stable cryptorandom installation ID and replaces malformed storage", () => {
    const instance = create();
    localStorage.setItem("licenseseat_device_id", "short");

    const first = instance.getOrCreateDeviceId();
    const second = instance.getOrCreateDeviceId();

    expect(first).toMatch(/^web-[0-9a-f-]{36}$/i);
    expect(second).toBe(first);
  });

  it("maps unavailable secure randomness to a configuration failure", () => {
    vi.stubGlobal("crypto", undefined);
    const instance = create();

    expect(() => instance.getOrCreateDeviceId()).toThrow(ConfigurationError);
  });

  it("accepts exact idempotent deactivation errors but not unrelated 404s", async () => {
    const gone = create({ storagePrefix: "gone_" });
    await gone.activate(mockData.validLicenseKey, { deviceId: mockData.deviceId });
    server.use(http.post(`${API_BASE}/products/:slug/licenses/deactivate`, () =>
      HttpResponse.json({
        error: { code: "already_deactivated", message: "Already gone" },
      }, { status: 404 })
    ));
    await expect(gone.deactivate()).resolves.toMatchObject({ object: "deactivation" });
    expect(gone.getStatus().status).toBe("inactive");

    const unrelated = create({ storagePrefix: "unrelated_" });
    await unrelated.activate(mockData.validLicenseKey, { deviceId: mockData.deviceId });
    server.use(http.post(`${API_BASE}/products/:slug/licenses/deactivate`, () =>
      HttpResponse.json({
        error: { code: "route_not_found", message: "Wrong route" },
      }, { status: 404 })
    ));
    await expect(unrelated.deactivate()).rejects.toMatchObject({ status: 404 });
    expect(unrelated.getStatus().status).toBe("active");
  });

  it.each([
    [404, { error: "Already gone", reason_code: "activation_not_found" }],
    [410, { code: "activation_not_found" }],
    [422, { error: "Already gone", reason_code: "already_deactivated" }],
    [422, { error: { code: "revoked" } }],
    [422, { code: "license_expired", message: "Expired" }],
    [422, { error: { code: "expired", message: "Expired" }, code: "expired", message: "Expired", errors: [] }],
  ])("still honors an unambiguous HTTP %s deactivation code", async (status, data) => {
    const instance = create({ storagePrefix: "prior_api_" });
    await instance.activate(mockData.validLicenseKey, { deviceId: mockData.deviceId });
    server.use(http.post(`${API_BASE}/products/:slug/licenses/deactivate`, () =>
      HttpResponse.json(data, { status })
    ));
    await expect(instance.deactivate()).resolves.toMatchObject({ already_deactivated: true });
    expect(instance.cache.getLicense()).toBeNull();
  });

  it.each([
    ["the dedicated code", { code: "activation_not_found", message: "No activation remains." }],
    ["the dedicated code without a message", { code: "activation_not_found" }],
    ["the exact legacy receipt", { code: "not_found", message: "Activation not found." }],
  ])("completes deactivation on HTTP 404 with %s", async (_label, error) => {
    const instance = await prepareOffline("server_gone_");
    const success = vi.fn();
    instance.on("deactivation:success", success);
    server.use(http.post(`${API_BASE}/products/:slug/licenses/deactivate`, () =>
      HttpResponse.json({ error }, { status: 404 })
    ));

    const receipt = await instance.deactivate();
    expect(receipt).toMatchObject({
      object: "deactivation",
      activation_id: mockActivationResponse.id,
      already_deactivated: true,
    });
    expect(success).toHaveBeenCalledOnce();
    expect(success).toHaveBeenCalledWith(receipt);
    expect(instance.getStatus().status).toBe("inactive");
    expect(instance.hasEntitlement("pro")).toBe(false);
    expect(instance.cache.getLicense()).toBeNull();
    expect(instance.cache.getOfflineToken()).toBeNull();
  });

  it.each([
    [404, "license_not_found", "License not found."],
    [404, "tenant_not_found", "Activation not found."],
    [404, "not_found", "Resource not found."],
    [404, "not_found", "Activation not found"],
    [404, "not_found", "Activation not found. "],
    [404, "not_found", "activation not found."],
    [404, "ACTIVATION_NOT_FOUND", "Activation not found."],
    [410, "not_found", "Activation not found."],
    [410, "gone", "Route retired"],
    [422, "activation_not_found", "Activation not found."],
  ])("retains the activation for an unrelated %s %s response (%s)", async (status, code, message) => {
    const instance = await prepareOffline("keep_activation_");
    const license = instance.cache.getLicense();
    const token = instance.cache.getOfflineToken();
    const success = vi.fn();
    instance.on("deactivation:success", success);
    server.use(http.post(`${API_BASE}/products/:slug/licenses/deactivate`, () =>
      HttpResponse.json({ error: { code, message } }, { status })
    ));
    await expect(instance.deactivate()).rejects.toMatchObject({ status });
    expect(success).not.toHaveBeenCalled();
    expect(instance.getStatus().status).toBe("active");
    expect(instance.hasEntitlement("pro")).toBe(true);
    expect(instance.cache.getLicense()).toEqual(license);
    expect(instance.cache.getOfflineToken()).toEqual(token);
  });

  it.each([
    ["an uncoded 404", { error: { message: "Activation not found." } }],
    ["a flat generic code", { code: "not_found", message: "Activation not found." }],
    ["a conflicting error list", {
      error: { code: "not_found", message: "Activation not found." },
      errors: [{ code: "product_not_found" }],
    }],
    ["a conflicting top-level code", {
      error: { code: "activation_not_found" }, code: "product_not_found",
    }],
    ["an unrelated nested error with a fallback code", {
      error: { message: "Route not found." }, reason_code: "activation_not_found",
    }],
  ])("keeps local state on %s during deactivation", async (_label, data) => {
    const instance = await prepareOffline("keep_malformed_");
    server.use(http.post(`${API_BASE}/products/:slug/licenses/deactivate`, () =>
      HttpResponse.json(data, { status: 404 })
    ));
    await expect(instance.deactivate()).rejects.toMatchObject({ status: 404 });
    expect(instance.hasEntitlement("pro")).toBe(true);
    expect(instance.cache.getLicense()).not.toBeNull();
    expect(instance.cache.getOfflineToken()).not.toBeNull();
  });

  it.each([
    [404, "activation_not_found"],
    [410, "already_deactivated"],
    [422, "revoked"],
  ])("rejects conflicting HTTP %s deactivation receipts for %s", async (status, code) => {
    const instance = await prepareOffline("ambiguous_activation_");
    const license = instance.cache.getLicense();
    const token = instance.cache.getOfflineToken();
    const error = { code, message: "Removed" };
    const errors = [{ code, detail: "Removed" }, { code: "tenant_not_found", detail: "Wrong tenant" }];
    for (const body of [
      { error, message: "Wrong tenant" },
      { error, code: "tenant_not_found" },
      { error, reason_code: "tenant_not_found" },
      { error, errors },
      { code, errors },
      { errors },
    ]) {
      server.use(http.post(`${API_BASE}/products/:slug/licenses/deactivate`, () =>
        HttpResponse.json(body, { status })
      ));
      await expect(instance.deactivate()).rejects.toMatchObject({ status });
      expect(instance.hasEntitlement("pro")).toBe(true);
      expect(instance.cache.getLicense()).toEqual(license);
      expect(instance.cache.getOfflineToken()).toEqual(token);
    }
  });

  it.each(["activation_not_found", "not_found"])(
    "keeps a replacement activation after a delayed %s deactivation receipt",
    async (code) => {
      const instance = create({ storagePrefix: "new_activation_" });
      await instance.activate(mockData.validLicenseKey, { deviceId: mockData.deviceId });
      const response = deferred();
      server.use(http.post(`${API_BASE}/products/:slug/licenses/deactivate`, async () => {
        await response.promise;
        return HttpResponse.json({ error: { code, message: "Activation not found." } }, { status: 404 });
      }));
      const old = instance.deactivate();
      const replacement = await instance.activate("replacement-license", { deviceId: mockData.deviceId });
      response.resolve();
      await expect(old).rejects.toMatchObject({ status: 404 });
      expect(instance.cache.getLicense().license_key).toBe(replacement.license_key);
      expect(instance.hasEntitlement("pro")).toBe(true);
    }
  );

  it.each([
    ["an error object", { error: { code: "activation_not_found", message: "Activation not found." } }],
    ["an errors list", { errors: [{ code: "tenant_not_found" }] }],
    ["a null error", { error: null }],
    ["an empty errors list", { errors: [] }],
  ])("rejects an HTTP 200 deactivation receipt containing %s", async (_label, fields) => {
    const instance = await prepareOffline("mixed_success_");
    const license = instance.cache.getLicense();
    const token = instance.cache.getOfflineToken();
    const success = vi.fn();
    const failure = vi.fn();
    instance.on("deactivation:success", success);
    instance.on("deactivation:error", failure);
    server.use(http.post(`${API_BASE}/products/:slug/licenses/deactivate`, () =>
      HttpResponse.json({ ...mockDeactivationResponse, ...fields }, { status: 200 })
    ));

    await expect(instance.deactivate()).rejects.toThrow("Invalid deactivation response");
    expect(failure).toHaveBeenCalledOnce();
    expect(success).not.toHaveBeenCalled();
    expect(instance.getStatus().status).toBe("active");
    expect(instance.hasEntitlement("pro")).toBe(true);
    expect(instance.cache.getLicense()).toEqual(license);
    expect(instance.cache.getOfflineToken()).toEqual(token);
  });

  it("preserves nested metadata on a successful deactivation receipt", async () => {
    const instance = await prepareOffline("success_metadata_");
    const receipt = { ...mockDeactivationResponse, metadata: { error: null, errors: [], source: "dashboard" } };
    server.use(http.post(`${API_BASE}/products/:slug/licenses/deactivate`, () =>
      HttpResponse.json(receipt, { status: 200 })
    ));

    await expect(instance.deactivate()).resolves.toEqual(receipt);
    expect(instance.cache.getLicense()).toBeNull();
    expect(instance.cache.getOfflineToken()).toBeNull();
    expect(instance.hasEntitlement("pro")).toBe(false);
  });

  it("rejects a deactivation response for a different activation", async () => {
    const instance = create();
    await instance.activate(mockData.validLicenseKey, { deviceId: mockData.deviceId });
    server.use(http.post(`${API_BASE}/products/:slug/licenses/deactivate`, () =>
      HttpResponse.json({
        object: "deactivation",
        activation_id: 999,
        deactivated_at: new Date().toISOString(),
      })
    ));

    await expect(instance.deactivate()).rejects.toThrow("identity mismatch");
    expect(instance.getStatus().status).toBe("active");
  });

  it("rejects an explicit device switch for current validation and offline issuance", async () => {
    const instance = await prepareOffline("device_binding_");

    await expect(instance.validateLicense(mockData.validLicenseKey, {
      deviceId: "different-device-123",
    })).rejects.toMatchObject({ code: "device_mismatch" });
    await expect(instance.getOfflineToken({
      deviceId: "different-device-123",
    })).rejects.toMatchObject({ code: "device_mismatch" });
  });

  it("revokes current authority when a successful HTTP response has the wrong identity", async () => {
    const instance = create();
    await instance.activate(mockData.validLicenseKey, { deviceId: mockData.deviceId });
    server.use(http.post(`${API_BASE}/products/:slug/licenses/validate`, () =>
      HttpResponse.json({
        ...mockValidValidationResponse,
        license: { ...mockLicenseObject, key: "LS-ATTACKER-KEY" },
      })
    ));

    await expect(instance.validateLicense(mockData.validLicenseKey)).rejects.toThrow("identity");
    expect(instance.hasEntitlement("pro")).toBe(false);
    expect(instance.getStatus().status).toBe("pending");
  });

  it("enforces offline issuance policy and option bounds before network access", async () => {
    const disabled = create();
    await expect(disabled.getOfflineToken()).rejects.toThrow("Offline validation requires");

    const enabled = create({ offlineFallbackEnabled: true, maxOfflineDays: 30 });
    await expect(enabled.getOfflineToken()).rejects.toMatchObject({ code: "no_license" });
    await enabled.activate(mockData.validLicenseKey, { deviceId: mockData.deviceId });
    await expect(enabled.getOfflineToken({ ttlDays: 0 })).rejects.toThrow("ttlDays");
    await expect(enabled.getOfflineToken({ ttlDays: 36_601 })).rejects.toThrow("ttlDays");
    await expect(enabled.getOfflineToken({ typo: true })).rejects.toThrow("Unknown offline token");
  });

  it("returns false and emits no authority for a well-formed but invalid signature", async () => {
    const token = buildMockOfflineToken(mockData.validLicenseKey, mockData.deviceId);
    const bytes = Buffer.from(token.signature.value, "base64");
    bytes[32] ^= 0x01;
    token.signature.value = bytes.toString("base64");
    const instance = create();
    const failed = vi.fn();
    instance.on("offlineToken:verificationFailed", failed);

    await expect(instance.verifyOfflineToken(token, mockData.publicKey)).resolves.toBe(false);
    expect(failed).toHaveBeenCalledWith({ keyId: mockData.keyId });
  });

  it("reports expired and offline status without granting expired entitlements", () => {
    const instance = create();
    instance.currentLicense = {
      license_key: mockData.validLicenseKey,
      device_id: mockData.deviceId,
      activated_at: new Date().toISOString(),
      last_validated: new Date().toISOString(),
    };
    instance.trustedValidation = {
      valid: true,
      offline: true,
      active_entitlements: [{ key: "expired", expires_at: new Date(Date.now() - 1_000).toISOString() }],
    };

    expect(instance.getStatus().status).toBe("offline-valid");
    expect(instance.checkEntitlement("expired")).toMatchObject({ active: false, reason: "expired" });

    instance.trustedValidation = { valid: false, offline: true, code: "expired" };
    expect(instance.getStatus()).toEqual({ status: "offline-invalid", message: "expired" });
  });

  it("bounds event names, callbacks, and listener counts", () => {
    const instance = create();
    expect(() => instance.on("__proto__", () => {})).toThrow("event name");
    expect(() => instance.on("bad event", () => {})).toThrow("event name");
    expect(() => instance.on("valid:event", "not a function")).toThrow("callback");
    for (let index = 0; index < 100; index += 1) instance.on("bounded:event", () => {});
    expect(() => instance.on("bounded:event", () => {})).toThrow("Too many listeners");
    expect(() => instance.off(null, null)).not.toThrow();
  });

  it("prevents overlapping automatic validation and heartbeat cycles", async () => {
    vi.useFakeTimers();
    const instance = create({ autoValidateInterval: 10, heartbeatInterval: 10 });
    instance.currentLicense = {
      license_key: mockData.validLicenseKey,
      device_id: mockData.deviceId,
      activated_at: new Date().toISOString(),
      last_validated: new Date().toISOString(),
    };
    instance.trustedValidation = { valid: true, active_entitlements: [] };
    const validationGate = deferred();
    const validate = vi.spyOn(instance, "validateLicense").mockReturnValue(validationGate.promise);
    const heartbeat = vi.spyOn(instance, "heartbeat").mockResolvedValue({});
    instance.startAutoValidation(mockData.validLicenseKey);
    instance.startHeartbeat();

    await vi.advanceTimersByTimeAsync(35);
    expect(validate).toHaveBeenCalledOnce();
    expect(heartbeat).toHaveBeenCalledTimes(3);
    validationGate.resolve({ valid: true, offline: false });
    await Promise.resolve();
    await Promise.resolve();
    expect(heartbeat).toHaveBeenCalledTimes(4);
  });

  it("revalidates immediately when connectivity returns", async () => {
    vi.useFakeTimers();
    const instance = create({ networkRecheckInterval: 10 });
    instance.online = false;
    instance.currentLicense = {
      license_key: mockData.validLicenseKey,
      device_id: mockData.deviceId,
      activated_at: new Date().toISOString(),
      last_validated: new Date().toISOString(),
    };
    instance.trustedValidation = { valid: true, active_entitlements: [] };
    const apiCall = vi.spyOn(instance, "apiCall").mockResolvedValue({ status: "healthy" });
    const validate = vi.spyOn(instance, "validateLicense").mockResolvedValue({ valid: true });

    instance.startConnectivityPolling();
    await vi.advanceTimersByTimeAsync(10);

    expect(apiCall).toHaveBeenCalledWith("/health", expect.objectContaining({
      authenticated: false,
      manageConnectivity: false,
    }));
    expect(instance.online).toBe(true);
    expect(validate).toHaveBeenCalledWith(mockData.validLicenseKey);
    expect(instance.connectivityTimer).toBeNull();
  });

  it("schedules offline refresh only while local offline policy is enabled", async () => {
    vi.useFakeTimers();
    const instance = create({
      offlineFallbackEnabled: true,
      maxOfflineDays: 30,
      offlineLicenseRefreshInterval: 10,
    });
    const sync = vi.spyOn(instance, "syncOfflineAssets").mockResolvedValue();
    instance.scheduleOfflineRefresh();
    await vi.advanceTimersByTimeAsync(31);
    expect(sync).toHaveBeenCalledTimes(3);
  });

  it("rejects unsafe request paths, methods, authentication, bodies, and retry classes", async () => {
    const instance = create();
    expect(() => instance.buildRequestUrl("https://attacker.invalid")).toThrow("path is invalid");
    expect(() => instance.buildRequestUrl("/../escaped")).toThrow("escaped");
    expect(() => instance.buildRequestUrl("/health?secret=1")).toThrow("path is invalid");
    expect(() => instance.licenseActionPath("../escape")).toThrow("license action");
    await expect(instance.apiCall("/health", { method: "DELETE" })).rejects.toThrow("Unsupported");
    await expect(instance.apiCall("/health", { method: "GET", body: {} })).rejects.toThrow("cannot include a body");

    const noKey = create({ apiKey: null });
    await expect(noKey.apiCall("/health")).rejects.toThrow("API key is required");

    const bounded = create({ maxResponseBytes: 1024 });
    await expect(bounded.apiCall("/health", {
      method: "POST",
      body: { value: "x".repeat(2_000) },
    })).rejects.toThrow("request body exceeds");

    expect(instance.shouldRetryError(new APIError("network", 0))).toBe(true);
    expect(instance.shouldRetryError(new APIError("timeout", 408))).toBe(true);
    expect(instance.shouldRetryError(new APIError("rate", 429))).toBe(true);
    expect(instance.shouldRetryError(new APIError("server", 500))).toBe(true);
    expect(instance.shouldRetryError(new APIError("not implemented", 501))).toBe(false);
    expect(instance.shouldRetryError(new Error("ordinary"))).toBe(false);
  });

  it("sanitizes control characters in server error messages and supports legacy reason codes", async () => {
    const instance = create();
    server.use(http.get(`${API_BASE}/health`, () =>
      HttpResponse.json({
        error: "Denied\nInjected",
        reason_code: "license_revoked",
      }, { status: 422 })
    ));

    let error;
    try {
      await instance.apiCall("/health", { authenticated: false, retryable: false });
    } catch (caught) {
      error = caught;
    }
    expect(error).toMatchObject({ status: 422, message: "Denied Injected" });
    expect(instance.isRevocationError(error)).toBe(true);
    expect(instance.isAlreadyGoneError(error)).toBe(true);
  });
});
