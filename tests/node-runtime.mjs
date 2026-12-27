// Exercise the built package with Node's own fetch types and no browser globals.
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import { argv } from "node:process";

if (!globalThis.crypto) globalThis.crypto = webcrypto;
// A data URL has no npm resolver or base directory. Any bare or relative
// module import in the standalone browser build must fail this check.
const entry = argv.includes("--browser-bundle")
  ? `data:text/javascript;base64,${readFileSync(new globalThis.URL("../dist/index.bundled.js", import.meta.url)).toString("base64")}`
  : "../dist/index.js";
const { default: LicenseSeat, parseActiveEntitlements } = await import(entry);
const key = "SYNTHETIC-NODE-TEST";
const fingerprint = "synthetic-node-device";
const time = new Date().toISOString();
const license = {
  object: "license", key, status: "active", starts_at: time, expires_at: null,
  mode: "hardware_locked", plan_key: "trial", seat_limit: 1, active_seats: 1,
  active_entitlements: [{ key: "ocr", expires_at: null }], metadata: { demo: true },
  product: { object: "product", slug: "demo-app", name: "Demo" },
};
const replies = {
  activate: { object: "activation", id: 12, license_key: key, fingerprint, activated_at: time, license },
  validate: { object: "validation_result", valid: true, license },
  heartbeat: { object: "heartbeat", received_at: time, license },
  deactivate: { object: "deactivation", activation_id: 12, deactivated_at: time },
};
const calls = [];
globalThis.fetch = async (url, options) => {
  const operation = new globalThis.URL(url).pathname.split("/").pop();
  calls.push(operation);
  assert.equal(options.method, "POST");
  assert.equal(options.redirect, "manual");
  const body = JSON.parse(options.body);
  assert.equal(body.license_key, key);
  assert.equal(body.fingerprint, fingerprint);
  assert.equal(body.telemetry, undefined);
  return new globalThis.Response(JSON.stringify(replies[operation]), { headers: { "content-type": "application/json" } });
};
const sdk = new LicenseSeat({
  apiKey: "synthetic-public-key", productSlug: "demo-app", apiBaseUrl: "https://service.invalid/api/v1",
  autoInitialize: false, autoValidateInterval: 0, heartbeatInterval: 0, maxRetries: 0, telemetryEnabled: false,
});
try {
  const first = await sdk.activate(key, { deviceId: fingerprint });
  assert.equal(first.activation.id, 12);
  assert.equal(first.activation.fingerprint, fingerprint);
  assert.equal(first.activation.device_id, fingerprint);
  assert.equal("device_fingerprint" in first.activation, false);
  const result = await sdk.validateLicense(key);
  assert.equal(result.license.metadata.demo, true);
  assert.equal("activation" in result, false);
  assert.equal(sdk.hasEntitlement("ocr"), true);
  await sdk.heartbeat();
  await sdk.deactivate();
  assert.equal(sdk.hasEntitlement("ocr"), false);
  assert.deepEqual(calls, Object.keys(replies));
  assert.equal(await sdk.heartbeat(), undefined);

  // The hosted API also returns UUIDs. Only initial activation nests a license.
  const activation = {
    object: "activation", id: "00000000-0000-4000-8000-000000000001",
    license_key: key, fingerprint, activated_at: time, device_name: null, ip_address: null,
  };
  const demo = { ...license, starts_at: null, seat_limit: null, demo: true, upgrade_url: null };
  replies.activate = { ...activation, license: demo };
  replies.validate = { object: "validation_result", valid: true, license: demo, activation };
  replies.heartbeat = { object: "heartbeat", received_at: time, license: demo };
  replies.deactivate = { object: "deactivation", activation_id: activation.id, deactivated_at: time };

  const saved = await sdk.activate(key, { deviceId: fingerprint });
  assert.equal(saved.activation.id, activation.id);
  assert.equal(saved.activation.license.demo, true);
  const checked = await sdk.validateLicense(key);
  assert.equal(checked.activation.fingerprint, fingerprint);
  assert.equal(checked.activation.device_id, fingerprint);
  assert.equal(checked.activation.device_name, null);
  assert.equal(checked.activation.ip_address, null);
  assert.equal("license" in checked.activation, false);
  assert.equal(checked.license.upgrade_url, null);
  assert.equal(checked.license.starts_at, null);
  assert.equal(checked.license.seat_limit, null);
  assert.equal((await sdk.heartbeat()).received_at, time);
  assert.equal((await sdk.deactivate()).activation_id, activation.id);

  // Both legacy spellings are normalized online, without fabricating a
  // third alias, a product display name, or a nested validation license.
  for (const alias of ["device_id", "device_fingerprint"]) {
    const device = {
      object: "activation", id: 12, license_key: key, [alias]: fingerprint, activated_at: time,
    };
    const minimal = {
      ...license, product: { object: "product", slug: "demo-app" },
      active_entitlements: [{ key: "ocr", minimum_version: null, below_version: "2.0.0" }],
    };
    replies.activate = { ...device, license: minimal };
    replies.validate = { object: "validation_result", valid: true, license: minimal, activation: device };
    replies.deactivate = { object: "deactivation", activation_id: device.id, deactivated_at: time };
    const initial = await sdk.activate(key, { deviceId: fingerprint });
    const validation = await sdk.validateLicense(key);
    for (const record of [initial.activation, validation.activation]) {
      assert.equal(record.fingerprint, fingerprint);
      assert.equal(record.device_id, fingerprint);
      assert.equal("device_fingerprint" in record, alias === "device_fingerprint");
      assert.equal("device_name" in record, false);
    }
    assert.equal("name" in initial.activation.license.product, false);
    assert.equal("license" in validation.activation, false);
    assert.deepEqual(validation.active_entitlements, [
      { key: "ocr", expires_at: null, metadata: null, below_version: "2.0.0" },
    ]);
    assert.equal((await sdk.deactivate()).activation_id, 12);
  }
  const raw = { entitlements: [{ key: "ocr", expires_at: 1893456000 }] };
  assert.equal(parseActiveEntitlements(raw)[0].expires_at, 1893456000);

  for (const [status, error] of [
    [403, { error: "missing_scope", required_scope: "licenses:validate", key_type: "publishable" }],
    [401, { error: { code: "unauthorized", message: "Authorization required." } }],
    [401, { error: { code: "invalid_token" } }],
    [401, { error: "Not authorized.", reason_code: "invalid_token" }],
  ]) {
    globalThis.fetch = async () => new globalThis.Response(JSON.stringify(error), {
      status, headers: { "content-type": "application/json" },
    });
    await assert.rejects(sdk.testAuth(), (failure) => {
      assert.equal(failure.status, status);
      assert.deepEqual(failure.data, error);
      return true;
    });
  }
} finally {
  sdk.destroy();
}
