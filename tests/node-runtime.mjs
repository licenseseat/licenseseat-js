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
const { default: LicenseSeat } = await import(entry);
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
  await sdk.activate(key, { deviceId: fingerprint });
  const result = await sdk.validateLicense(key);
  assert.equal(result.license.metadata.demo, true);
  assert.equal(sdk.hasEntitlement("ocr"), true);
  await sdk.heartbeat();
  await sdk.deactivate();
  assert.equal(sdk.hasEntitlement("ocr"), false);
  assert.deepEqual(calls, Object.keys(replies));
} finally {
  sdk.destroy();
}
