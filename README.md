# LicenseSeat - JavaScript SDK

[![CI](https://github.com/licenseseat/licenseseat-js/actions/workflows/ci.yml/badge.svg)](https://github.com/licenseseat/licenseseat-js/actions/workflows/ci.yml)
[![npm version](https://img.shields.io/npm/v/@licenseseat/js.svg)](https://www.npmjs.com/package/@licenseseat/js)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](https://opensource.org/licenses/MIT)

The official JavaScript/TypeScript SDK for [LicenseSeat](https://licenseseat.com) – the simple, secure licensing platform for apps, games, and plugins.

---

## Features

- **License activation & deactivation** – Activate licenses with a random installation ID or an explicit stable device ID
- **Online & offline validation** – Validate licenses with optional offline fallback
- **Entitlement checking** – Check feature access with `hasEntitlement()` and `checkEntitlement()`
- **Heartbeat** – Automatic periodic heartbeats to report device activity
- **Telemetry** – Optional bounded device and environment data attached to POST requests
- **Local caching** – Bounded convenience state plus signed offline material; cached online responses never grant authority after reload
- **Auto-retry with exponential backoff** – Resilient network handling
- **Event-driven architecture** – Subscribe to SDK lifecycle events
- **TypeScript support** – Full type definitions included (auto-generated from JSDoc)
- **Modern ESM package** – Native ES modules, tree-shakeable

---

## Installation

For an exact copy of 0.7.1, use the [GitHub archive](#install-from-the-github-release)
below. If you prefer npm, check that your registry already has that version.

```bash
npm view @licenseseat/js@0.7.1 version && npm install --save-exact @licenseseat/js@0.7.1
```

If the lookup reports a missing version, use the archive instead.
Commit the lockfile. It pins the exact archive and its integrity hash for
clean installs and CI. Named TypeScript imports require 0.6.1 or later.

### Install from the GitHub release

The SDK is attached to the [GitHub 0.7.1 release](https://github.com/licenseseat/licenseseat-js/releases/tag/v0.7.1)
with a SHA-256 checksum file. In your project, run these commands together
with curl and shasum. Installation stops if a download fails or the
checksum differs.

```bash
curl -fLO https://github.com/licenseseat/licenseseat-js/releases/download/v0.7.1/licenseseat-js-0.7.1.tgz &&
  curl -fLO https://github.com/licenseseat/licenseseat-js/releases/download/v0.7.1/licenseseat-js-0.7.1.tgz.sha256 &&
  shasum -a 256 -c licenseseat-js-0.7.1.tgz.sha256 &&
  npm install ./licenseseat-js-0.7.1.tgz
```

Keep the verified archive at the same relative path for clean installs and
CI. The import name stays `@licenseseat/js`.

### Standalone browser module

If your site serves `public/` at its root, copy the installed bundle there.
It includes its dependencies. The regular entry needs a package resolver
or import map.

```bash
mkdir -p public/vendor/licenseseat
cp node_modules/@licenseseat/js/dist/index.bundled.js public/vendor/licenseseat/0.7.1.js
```

```html
<script type="module">
  import LicenseSeat from '/vendor/licenseseat/0.7.1.js';

  const sdk = new LicenseSeat({
    apiKey: 'your-api-key',
    productSlug: 'your-product'
  });
</script>
```

#### Cross-origin API access

Browser/CDN integrations call `https://licenseseat.com` from the application's
own origin. The hosted LicenseSeat API permits this for `/api/v1/*`, including
the preflighted `Authorization` and `Content-Type` headers used by the SDK.
There is no per-origin dashboard setting required. The SDK deliberately uses
bearer headers and does not send cookies or set Fetch's `credentials` option.

If a self-hosted or older deployment returns no
`Access-Control-Allow-Origin` header, that server must enable CORS for its
licensing API namespace; changing SDK configuration or using a different
publishable key cannot add a missing response header. Do not enable
credentialed wildcard CORS. Restrict the route, methods, and request headers
to the SDK contract instead.

---

## Quick Start

Use a product-scoped publishable key with `licenses:activate` and
`licenses:validate`. Allow `licenses:heartbeat` for the default heartbeat.
Use your actual `softwareVersion` if your plan checks versions.

Call `restorePro()` on startup. A missing record, a denial or a rejected
promise grants no access. Keep Pro disabled and offer recovery. Call
`activatePro()` only when the user explicitly submits a license key.

### JavaScript (ESM)

```javascript
import LicenseSeat, { LicenseCache } from '@licenseseat/js';

export const sdk = new LicenseSeat({
  apiKey: 'pk_live_your_publishable_key',
  productSlug: 'your-product',
  softwareVersion: '1.2.0',
  telemetryEnabled: false,
  autoInitialize: false
});

async function checkPro(licenseKey, deviceId) {
  const result = await sdk.validateLicense(licenseKey, { deviceId });
  return result.valid && sdk.hasEntitlement('pro');
}

export async function restorePro() {
  const saved = new LicenseCache().getLicense();
  if (!saved) return false;
  return checkPro(saved.license_key, saved.device_id);
}

export async function activatePro(licenseKey, options = {}) {
  const installed = await sdk.activate(licenseKey, options);
  return checkPro(licenseKey, installed.device_id);
}
```

These examples set `autoInitialize: false` to await a single validation
instead of racing the background check. Use the same `storagePrefix` for
`LicenseCache` and the SDK if you customize it. Browser storage supplies an
installation ID. In Node.js, pass `{ deviceId: installationId }` to
`activatePro` and reuse that ID across launches. Call `sdk.destroy()` to stop
timers when closing the app. This leaves the activation in place.

### TypeScript

```typescript
import LicenseSeat, {
  LicenseCache,
  type LicenseSeatConfig,
  type ValidationResult,
  type EntitlementCheckResult,
  type LicenseStatus
} from '@licenseseat/js';

const config: LicenseSeatConfig = {
  apiKey: 'pk_live_your_publishable_key',
  productSlug: 'your-product',
  softwareVersion: '1.2.0',
  telemetryEnabled: false,
  autoInitialize: false
};

export const sdk = new LicenseSeat(config);

async function checkPro(licenseKey: string, deviceId: string) {
  const result: ValidationResult = await sdk.validateLicense(licenseKey, { deviceId });
  const status: LicenseStatus = sdk.getStatus();
  const pro: EntitlementCheckResult = sdk.checkEntitlement('pro');
  return { status: status.status, hasPro: result.valid && pro.active };
}

export async function restorePro() {
  const saved = new LicenseCache().getLicense();
  if (!saved) return { status: sdk.getStatus().status, hasPro: false };
  return checkPro(saved.license_key, saved.device_id);
}

export async function activatePro(licenseKey: string, deviceId: string) {
  await sdk.activate(licenseKey, { deviceId });
  return checkPro(licenseKey, deviceId);
}
```

Check `hasPro` on the returned object before enabling Pro.
Import types with `import type` or the inline `type` modifier. The package
includes its own declarations. JavaScript imports and the browser module
continue to expose runtime values only. If you have 0.6.0 installed, use
`Awaited<ReturnType<LicenseSeat['validateLicense']>>` for the validation
result until you upgrade.

#### Migrating TypeScript consumers from 0.6.1 to 0.7.0

The JavaScript behavior is unchanged. Check these assumptions in typed code
and test fixtures before upgrading.

- Keep activation IDs as `string | number` to preserve UUIDs. A successful
  `activate()` includes `activation.license`. During validation read
  `result.license` and use `result.activation` only for optional device details.
  Include the `object` markers on product and license fixtures.
- Handle null or missing dates, device names, IP addresses and product names.
  A `null` seat limit means unlimited. Check for a skipped heartbeat before
  using its receipt. A completed `deactivate()` returns a `DeactivationResponse`.
- Online activations expose both `fingerprint` and `device_id`. Offline tokens
  keep their signed fields, including older `device_id` or `device_fingerprint`
  bindings. The raw `parseActiveEntitlements()` helper preserves Unix seconds
  from offline tokens. Validation results use ISO timestamps or `null`.
- Narrow flat authorization errors before reading a nested error code.
  Older responses can pair a message in `error` with a separate `reason_code`.

```typescript
import type { APIErrorData, ValidationResult } from '@licenseseat/js';

export function describeValidation(result: ValidationResult) {
  if (!result.valid) return { valid: false, code: result.code };
  return {
    valid: true,
    activationId: result.activation?.id,
    seatLimit: result.license?.seat_limit,
  };
}

export function failureCode(data: APIErrorData) {
  const problem = data.error;
  if (typeof problem === 'string') return data.code ?? data.reason_code ?? problem;
  return problem?.code ?? data.code ?? data.reason_code;
}
```

### Security model

- HTTPS is required. Plain HTTP is accepted only for an explicitly enabled loopback development URL.
- License keys and device identifiers are sent in JSON request bodies, not URL paths. Bearer credentials are never sent to public health or signing-key endpoints.
- Browser and renderer-process code cannot keep an API key secret from the end user or from injected scripts. Use only least-privilege client credentials and enforce authorization, product tenancy, seat limits, and license state on the server.
- `localStorage` is attacker-writable and is not a trust anchor. The SDK revalidates cached online state before granting entitlements. Persistent offline use requires Ed25519 public keys pinned through trusted application configuration.
- Response bodies, JSON structure, identifiers, timestamps, retries, redirects, and request deadlines are bounded and validated fail-closed.

No client SDK can protect licensing decisions from an attacker who controls the application process. Treat local checks as enforcement for ordinary use and keep high-value authorization on a trusted server.

---

## Configuration

```javascript
const sdk = new LicenseSeat({
  // Required
  productSlug: 'your-product',            // Your product slug from LicenseSeat dashboard

  // Required for authenticated operations
  apiKey: 'your-api-key',

  // API Configuration
  apiBaseUrl: 'https://licenseseat.com/api/v1',  // Default
  requestTimeoutMs: 15000,                       // Per-attempt request/body deadline
  maxResponseBytes: 1048576,                     // Request/response JSON size ceiling
  allowInsecureHttp: false,                      // HTTP only for explicit loopback development

  // Storage
  storagePrefix: 'licenseseat_',              // localStorage key prefix

  // Auto-Validation
  autoValidateInterval: 3600000,              // 1 hour (in ms)
  autoInitialize: true,                       // Auto-validate cached license on init

  // Heartbeat
  heartbeatInterval: 300000,                  // 5 minutes (in ms), 0 to disable

  // Telemetry
  telemetryEnabled: true,                     // Set false to disable (e.g. GDPR)
  browserHighEntropyTelemetryEnabled: false,  // Opt in to Chromium UA-CH enrichment
  softwareVersion: '1.2.0',                   // Explicit software version for license checks
  appVersion: '1.2.0',                        // Your app version (sent in telemetry)
  appBuild: '42',                             // Your app build number (sent in telemetry)

  // Offline Support
  offlineFallbackEnabled: false,              // Enable offline validation fallback
  maxOfflineDays: 0,                          // Max days offline (0 = disabled)
  offlineLicenseRefreshInterval: 259200000,   // 72 hours
  maxClockSkewMs: 300000,                     // 5 minutes
  signingPublicKeys: {},                       // Pin trusted public keys before offline use

  // Network
  maxRetries: 3,                              // Retry attempts for failed requests
  retryDelay: 1000,                           // Initial retry delay (ms)
  networkRecheckInterval: 30000,              // Check connectivity every 30s when offline

  // Debug
  debug: false                                // Enable console logging
});
```

### Configuration Options

| Option                   | Type      | Default                            | Description                                               |
| ------------------------ | --------- | ---------------------------------- | --------------------------------------------------------- |
| `productSlug`            | `string`  | –                                  | **Required.** Your product slug from the dashboard        |
| `apiKey`                 | `string`  | `null`                             | API key for authentication (required for most operations) |
| `apiBaseUrl`             | `string`  | `'https://licenseseat.com/api/v1'` | HTTPS API base URL                                        |
| `requestTimeoutMs`       | `number`  | `15000`                            | Per-attempt deadline covering headers and response body   |
| `maxResponseBytes`       | `number`  | `1048576`                          | Maximum request or response JSON body size                |
| `allowInsecureHttp`      | `boolean` | `false`                            | Permit HTTP only for a loopback development URL           |
| `storagePrefix`          | `string`  | `'licenseseat_'`                   | Prefix for localStorage keys                              |
| `autoValidateInterval`   | `number`  | `3600000`                          | Auto-validation interval in ms (1 hour)                   |
| `autoInitialize`         | `boolean` | `true`                             | Auto-initialize and validate cached license               |
| `heartbeatInterval`      | `number`  | `300000`                           | Heartbeat interval in ms (5 minutes). Set `0` to disable  |
| `telemetryEnabled`       | `boolean` | `true`                             | Attach bounded platform telemetry to POST requests        |
| `browserHighEntropyTelemetryEnabled` | `boolean` | `false`                  | Opt in to in-memory Chromium platform version, architecture, and model hints |
| `softwareVersion`        | `string`  | `null`                             | Explicit license version, 1–64 visible ASCII characters |
| `appVersion`             | `string`  | `null`                             | Your app version string (sent as `app_version` in telemetry) |
| `appBuild`               | `string`  | `null`                             | Your app build identifier (sent as `app_build` in telemetry) |
| `offlineFallbackEnabled` | `boolean` | `false`                            | Enable offline validation on network errors               |
| `maxOfflineDays`         | `number`  | `0`                                | Maximum days license works offline (0 = disabled)         |
| `offlineLicenseRefreshInterval` | `number` | `259200000`                 | Offline-token refresh interval in ms                      |
| `maxClockSkewMs`         | `number`  | `300000`                           | Permitted clock skew during offline verification          |
| `signingPublicKeys`      | `object`  | `{}`                               | Trusted Ed25519 keys by key ID for offline use after reload |
| `maxRetries`             | `number`  | `3`                                | Max retry attempts for failed API calls                   |
| `retryDelay`             | `number`  | `1000`                             | Initial retry delay in ms (exponential backoff)           |
| `networkRecheckInterval` | `number`  | `30000`                            | Connectivity probe interval after transport failure       |
| `debug`                  | `boolean` | `false`                            | Enable debug logging to console                           |

---

## API Reference

### Core Methods

#### `sdk.activate(licenseKey, options?)`

Activates a license key on this device.

```javascript
const result = await sdk.activate('LICENSE-KEY', {
  deviceId: 'custom-device-id',       // Optional: auto-generated if not provided
  deviceName: "John's MacBook Pro",   // Optional: human-readable device name
  metadata: { version: '1.0.0' }      // Optional: custom metadata
});

console.log('Activation ID:', result.activation.id);
// {
//   license_key: 'LICENSE-KEY',
//   device_id: 'custom-device-id',
//   activated_at: '2024-01-15T10:30:00Z',
//   last_validated: '2024-01-15T10:30:00Z',
//   activation: {
//     object: 'activation',
//     id: 123,
//     fingerprint: 'custom-device-id',
//     device_id: 'custom-device-id',
//     license_key: 'LICENSE-KEY',
//     activated_at: '2024-01-15T10:30:00Z',
//     license: { ... }
//   }
// }
```

#### `sdk.deactivate()`

Deactivates the current license and clears cached data.

```javascript
const result = await sdk.deactivate();
console.log(result);
// {
//   object: 'deactivation',
//   activation_id: 123,
//   deactivated_at: '2024-01-15T12:00:00Z'
// }
```

If this device's activation was already removed, `deactivate()` accepts
HTTP 404 with `error.code` set to `activation_not_found`. Older servers
return HTTP 404 with `error.code` set to `not_found` and the exact text
`Activation not found.` in `error.message`. Other generic 404s leave
the local activation in place. The SDK also preserves local state when
codes or messages conflict or the response mixes in an `errors` list.
An HTTP 200 receipt with a top-level `error` or `errors` field is invalid
and leaves the license in place. Nested metadata is preserved.

On either recognized response the SDK clears the matching local state and
returns `already_deactivated: true`. The `deactivated_at` timestamp records
when the client learned the seat was gone. The `activation_id` is the
cached ID or `"unknown"`. Use the server's event history for the original
deactivation time.

#### `sdk.validateLicense(licenseKey, options?)`

Validates a license with the server.

```javascript
const result = await sdk.validateLicense('LICENSE-KEY', {
  deviceId: 'custom-device-id'  // Use the same ID as activation
});

console.log('License valid:', result.valid);
// {
//   valid: true,
//   license: {
//     object: 'license',
//     key: 'LICENSE-KEY',
//     status: 'active',
//     mode: 'hardware_locked',
//     plan_key: 'pro',
//     active_seats: 1,
//     seat_limit: 3,
//     active_entitlements: [
//       { key: 'pro', expires_at: null, metadata: null },
//       { key: 'beta', expires_at: '2024-12-31T23:59:59Z', metadata: null }
//     ],
//     product: { object: 'product', slug: 'your-product', name: 'Your Product' }
//   },
//   active_entitlements: [...]
// }
```

### Entitlement Methods

> **Note:** Entitlements are optional. A license may have zero entitlements if the associated plan has no entitlements configured. The `active_entitlements` array may be empty or the field may be undefined/null.

#### `sdk.hasEntitlement(key)`

Check if an entitlement is active. Returns a simple boolean. Returns `false` if no entitlements exist.

```javascript
if (sdk.hasEntitlement('pro')) {
  enableProFeatures();
}

if (sdk.hasEntitlement('beta')) {
  showBetaUI();
}
```

#### `sdk.checkEntitlement(key)`

Check entitlement with detailed information.

```javascript
const result = sdk.checkEntitlement('pro');

if (result.active) {
  console.log('Entitlement:', result.entitlement);
  console.log('Expires:', result.entitlement.expires_at);
} else {
  console.log('Reason:', result.reason);
  // Possible reasons: 'no_license', 'not_found', 'expired'
}
```

### Status Methods

#### `sdk.getStatus()`

Get current license status.

```javascript
const status = sdk.getStatus();

// Possible status values:
// - 'inactive': No license activated
// - 'pending': License pending validation
// - 'active': License valid (online)
// - 'invalid': License invalid
// - 'offline-valid': License valid (offline verification)
// - 'offline-invalid': License invalid (offline verification)

console.log(status);
// {
//   status: 'active',
//   license: 'LICENSE-KEY',
//   device: 'web-abc123',
//   activated_at: '2024-01-15T10:30:00Z',
//   last_validated: '2024-01-15T11:30:00Z',
//   entitlements: [...]
// }
```

#### `sdk.testAuth()`

Verify the configured API credential and its baseline `licenses:validate` scope using the protected, side-effect-free `/auth` endpoint.

```javascript
try {
  const result = await sdk.testAuth();
  console.log('Authenticated:', result.authenticated);  // true only after protected auth succeeds
  console.log('Healthy:', result.healthy);              // endpoint was reachable and valid
  console.log('API Version:', result.api_version);      // e.g., '1.0.0'
} catch (error) {
  console.error('Connection failed:', error);
}
```

An invalid, expired, cross-tenant, or insufficiently scoped credential causes the method to reject. The public `/health` endpoint is deliberately not treated as proof of authentication.

#### `sdk.heartbeat()`

Send a heartbeat to report that the current device is still active. Heartbeats are sent automatically at the configured `heartbeatInterval`, but you can also send one manually.

```javascript
try {
  const result = await sdk.heartbeat();
  if (result) console.log('Heartbeat received at:', result.received_at);
} catch (error) {
  console.error('Heartbeat failed:', error);
}
```

Returns `undefined` if no active license is cached. When auto-heartbeat is enabled (the default), the SDK sends heartbeats every 5 minutes while a license is active. It starts after activation or successful online revalidation of a saved license.

To disable auto-heartbeat, set `heartbeatInterval: 0` in the configuration.

#### `sdk.reset()`

Clear all cached data and reset SDK state.

```javascript
sdk.reset();
```

#### `sdk.destroy()`

Destroy the SDK instance and release all resources. Call this when you no longer need the SDK to prevent memory leaks. After calling `destroy()`, the SDK instance should not be used.

```javascript
// When unmounting a component or closing an app
sdk.destroy();
```

#### `sdk.initialize()`

With `autoInitialize: false`, call `initialize()` to opt into background
validation. It returns immediately. A cached license can be `pending`
until validation finishes. Subscribe to validation events before calling
it, or use the explicit validation flow in the quick start.

```javascript
const sdk = new LicenseSeat({
  apiKey: 'key',
  productSlug: 'your-product',
  autoInitialize: false  // Don't auto-initialize
});

// Later, when ready:
sdk.initialize();
```

---

## Events

Subscribe to SDK lifecycle events for reactive UIs.

```javascript
// Subscribe
const unsubscribe = sdk.on('activation:success', (data) => {
  console.log('License activated:', data);
});

// Unsubscribe
unsubscribe();
// or
sdk.off('activation:success', handler);
```

### Available Events

| Event                               | Description                         | Data                            |
| ----------------------------------- | ----------------------------------- | ------------------------------- |
| **Lifecycle**                       |                                     |                                 |
| `license:loaded`                    | Cached license loaded on init       | `CachedLicense`                 |
| `sdk:reset`                         | SDK was reset                       | –                               |
| `sdk:destroyed`                     | SDK was destroyed                   | –                               |
| `sdk:error`                         | General SDK error                   | `{ message, error? }`           |
| **Activation**                      |                                     |                                 |
| `activation:start`                  | Activation started                  | `{ licenseKey, deviceId }`      |
| `activation:success`                | Activation succeeded                | `CachedLicense`                 |
| `activation:error`                  | Activation failed                   | `{ licenseKey, error }`         |
| **Deactivation**                    |                                     |                                 |
| `deactivation:start`                | Deactivation started                | `CachedLicense`                 |
| `deactivation:success`              | Deactivation succeeded              | `DeactivationResponse`          |
| `deactivation:error`                | Deactivation failed                 | `{ error, license }`            |
| **Validation**                      |                                     |                                 |
| `validation:start`                  | Validation started                  | `{ licenseKey }`                |
| `validation:success`                | Online validation succeeded         | `ValidationResult`              |
| `validation:failed`                 | Validation failed (invalid license) | `ValidationResult`              |
| `validation:error`                  | Validation error (network, etc.)    | `{ licenseKey, error }`         |
| `validation:offline-success`        | Offline validation succeeded        | `ValidationResult`              |
| `validation:offline-failed`         | Offline validation failed           | `ValidationResult`              |
| `validation:auth-failed`            | Auth failed during validation       | `{ licenseKey, error, cached }` |
| **Auto-Validation**                 |                                     |                                 |
| `autovalidation:cycle`              | Auto-validation scheduled           | `{ nextRunAt: Date }`           |
| `autovalidation:stopped`            | Auto-validation stopped             | –                               |
| **Heartbeat**                       |                                     |                                 |
| `heartbeat:success`                 | Heartbeat acknowledged by server    | `HeartbeatResponse`             |
| `heartbeat:cycle`                   | Auto-heartbeat tick completed       | `{ nextRunAt: Date }`           |
| **Network**                         |                                     |                                 |
| `network:online`                    | Network connectivity restored       | –                               |
| `network:offline`                   | Network connectivity lost           | `{ error }`                     |
| **Offline Token**                   |                                     |                                 |
| `offlineToken:fetching`             | Fetching offline token              | `{ licenseKey }`                |
| `offlineToken:fetched`              | Offline token fetched               | `{ licenseKey, keyId }`         |
| `offlineToken:fetchError`           | Offline token fetch failed          | `{ licenseKey, error }`         |
| `offlineToken:ready`                | Current token readable from cache   | `{ kid, exp }`                  |
| `offlineToken:verified`             | Offline signature verified          | `{ payload }`                   |
| `offlineToken:verificationFailed`   | Offline signature invalid           | `{ payload }`                   |

---

## Singleton Pattern

For applications that need a shared SDK instance:

```javascript
import { configure, getSharedInstance } from '@licenseseat/js';

// Configure once at app startup
configure({
  apiKey: 'your-key',
  productSlug: 'your-product'
});

// Recheck at the point of use, including after background validation.
export function hasPro() {
  return getSharedInstance().hasEntitlement('pro');
}

// resetSharedInstance() clears stored state. Reserve it for an explicit reset.
```

---

## Offline Support

The SDK supports offline license validation using cryptographically signed offline tokens (Ed25519).

Load the signing key ID and matching Base64 public key from trusted app
configuration before constructing the SDK.

```javascript
import LicenseSeat, { LicenseCache } from '@licenseseat/js';

export const sdk = new LicenseSeat({
  apiKey: 'pk_live_your_publishable_key',
  productSlug: 'your-product',
  autoInitialize: false,
  offlineFallbackEnabled: true,  // Enable offline fallback
  maxOfflineDays: 7,             // Allow at most 7 days offline
  signingPublicKeys: {
    [signingKeyId]: publicKeyBase64
  }
});

// Call only when the user submits a license key. Offline assets then sync
// in the background.
export async function activateLicense(licenseKey, options = {}) {
  await sdk.activate(licenseKey, options);
}

// Call on startup. This never activates or takes a seat. If the network is
// down, a valid signed token returns a result with offline: true. A denial
// returns valid: false. Any other failure rejects and grants no access.
export async function restoreLicense() {
  const saved = new LicenseCache().getLicense();
  if (!saved) return false;
  const result = await sdk.validateLicense(saved.license_key, { deviceId: saved.device_id });
  return result.valid;
}
```

### How Offline Validation Works

1. On activation, the SDK fetches a signed offline token from the server
2. The offline token contains:
   - License data (key, plan, entitlements, expiration)
   - Ed25519 signature
   - Canonical JSON for verification
3. When offline, the SDK verifies the signature locally
4. The SDK enforces signed time bounds, local policy, product/license/device binding, and a defense-in-depth clock-rollback check

The public key is part of the trust decision. For offline authority that survives an application reload, embed or inject the expected key through trusted application configuration using `signingPublicKeys`. A public key recovered from `localStorage` is intentionally ignored. Fetching a key over authenticated HTTPS is suitable for the current process, but it does not turn attacker-writable storage into a durable trust anchor.

Clock-rollback detection is defense in depth, not tamper-proof storage. An attacker controlling the process, system clock, or application bundle can bypass local enforcement; keep valuable authorization on trusted infrastructure.

### Offline Methods

#### `sdk.syncOfflineAssets()`

With offline fallback enabled and a positive `maxOfflineDays`, activation starts a background sync. Call `syncOfflineAssets()` to wait for that sync or retry it later. The promise resolves without a value, even if the cache is unavailable.

Listen before activation for `offlineToken:ready`. It means the SDK read the current token back from storage. If storage is unavailable or full, online access can still work. Check `verifyCachedOffline()` before relying on offline access. A successful read today cannot guarantee that the host will retain storage across restarts.

```javascript
sdk.on('offlineToken:ready', ({ exp }) => {
  console.log('Cached offline token expires at', new Date(exp * 1000));
});

// Call only when the user submits a license key.
export async function activateForOffline(licenseKey, options = {}) {
  await sdk.activate(licenseKey, options);
  await sdk.syncOfflineAssets();
  const offline = await sdk.verifyCachedOffline();
  if (!offline.valid) console.log('Offline access unavailable:', offline.code);
  return offline.valid;
}
```

#### `sdk.getOfflineToken()`

Fetches a signed offline token for the currently cached license. Returns the token structure containing the license data and Ed25519 signature.

```javascript
// Must have an active license cached first
const token = await sdk.getOfflineToken();
console.log(token);
// {
//   object: 'offline_token',
//   token: { license_key, product_slug, plan_key, ... },
//   signature: { algorithm: 'Ed25519', key_id, value },
//   canonical: '...'
// }
```

#### `sdk.getSigningKey(keyId)`

Fetches the Ed25519 public key used for verifying offline token signatures.

```javascript
const signingKey = await sdk.getSigningKey('key-id-001');
console.log(signingKey);
// {
//   object: 'signing_key',
//   key_id: 'key-id-001',
//   public_key: 'base64-encoded-public-key',
//   algorithm: 'Ed25519',
//   created_at: '2024-01-01T00:00:00Z'
// }
```

#### `sdk.verifyOfflineToken(token, publicKeyB64)`

Verifies an offline token's Ed25519 signature locally. **Both parameters are required.**

```javascript
// Fetch the token and signing key first
const token = await sdk.getOfflineToken();
const signingKey = await sdk.getSigningKey(token.signature.key_id);

// Verify the signature
const isValid = await sdk.verifyOfflineToken(token, signingKey.public_key);
console.log('Signature valid:', isValid);
```

> **Important:** `verifyOfflineToken()` proves that the token matches the public key you supply; it does not establish that the supplied key is trusted. Pin the expected key in application configuration for persistent offline decisions.

### Offline Token Structure

```javascript
{
  object: 'offline_token',
  token: {
    schema_version: 1,
    license_key: 'LICENSE-KEY',
    product_slug: 'your-product',
    plan_key: 'pro',
    mode: 'hardware_locked',
    seat_limit: 5,          // Present when the plan has a seat limit
    fingerprint: 'install-random-id',
    iat: 1704067200,        // Issued at (Unix timestamp)
    exp: 1706659200,        // Expires at (Unix timestamp)
    nbf: 1704067200,        // Not before (Unix timestamp)
    license_expires_at: 1735689600, // Absent (not null) when the license never expires
    kid: 'key-id-001',
    entitlements: [
      { key: 'pro', expires_at: null }
    ],
    metadata: {}
  },
  signature: {
    algorithm: 'Ed25519',
    key_id: 'key-id-001',
    value: 'base64-signature'  // Standard Base64 with padding
  },
  canonical: '{"entitlements":[...],"exp":...}'
}
```

---

## Telemetry

The SDK can collect bounded device and environment data and include it with POST requests sent to the LicenseSeat API. This data helps you understand what platforms and environments your customers use.

Telemetry is **enabled by default** and can be disabled at any time.

### Collected Fields

| Field                | Type     | Example                | Description                                      |
| -------------------- | -------- | ---------------------- | ------------------------------------------------ |
| `sdk_name`           | `string` | `"js"`                 | Always `"js"` for this SDK                       |
| `sdk_version`        | `string` | `"0.7.1"`              | SDK version                                      |
| `os_name`            | `string` | `"macOS"`              | Operating system name                            |
| `os_version`         | `string` | `"14.2.1"`             | Operating system version                         |
| `platform`           | `string` | `"browser"`            | Runtime platform (`browser`, `node`, `electron`, `react-native`, `deno`, `bun`) |
| `device_model`       | `string` | `null`                 | Device model (Chromium userAgentData only)        |
| `device_type`        | `string` | `"desktop"`            | Device type (`desktop`, `phone`, `tablet`, `server`) |
| `locale`             | `string` | `"en-US"`              | Full locale string                               |
| `timezone`           | `string` | `"America/New_York"`   | IANA timezone                                    |
| `language`           | `string` | `"en"`                 | 2-letter language code                           |
| `architecture`       | `string` | `"arm64"`              | CPU architecture                                 |
| `cpu_cores`          | `number` | `10`                   | Number of logical CPU cores                      |
| `memory_gb`          | `number` | `16`                   | Approximate RAM in GB (supported browsers only)  |
| `screen_resolution`  | `string` | `"1920x1080"`          | Screen resolution                                |
| `display_scale`      | `number` | `2`                    | Device pixel ratio                               |
| `browser_name`       | `string` | `"Chrome"`             | Browser name (browser environments only)         |
| `browser_version`    | `string` | `"123.0"`              | Browser version (browser environments only)      |
| `runtime_version`    | `string` | `"20.11.0"`            | Runtime version (Node.js, Deno, Bun, Electron)   |
| `app_version`        | `string` | `"1.2.0"`              | Your app version (from `appVersion` config)      |
| `app_build`          | `string` | `"42"`                 | Your app build (from `appBuild` config)          |

Fields that cannot be detected in the current environment are omitted (not sent as `null`).

Browsers intentionally reduce several values in the ordinary user-agent
surface. To request Chromium's higher-entropy `platformVersion`,
`architecture`, and `model` values, opt in explicitly:

```javascript
const sdk = new LicenseSeat({
  apiKey: 'your-key',
  productSlug: 'your-product',
  browserHighEntropyTelemetryEnabled: true
});
```

The request starts during `initialize()` but never delays activation,
validation, or another API call. Successfully returned values are bounded and
cached only in this SDK instance's memory; they are not written to
`localStorage`. Unsupported browsers, denied permissions, invalid values, and
failed requests simply use the ordinary reduced telemetry. Setting
`softwareVersion` is optional and independent of telemetry. Supply it when a plan
limits software versions. The SDK sends it as `software_version` on activation,
validation, heartbeats and offline grant requests even when telemetry is off. A successful
HTTP response may still contain `valid: false` and `code: "version_not_entitled"`.
Check the validation result before granting access.

`telemetryEnabled: false` prevents both the high-entropy request and telemetry
attachment.

### Providing App Version

Pass your own app version and build number via configuration so they appear in telemetry:

```javascript
const sdk = new LicenseSeat({
  apiKey: 'your-key',
  productSlug: 'your-product',
  appVersion: '1.2.0',
  appBuild: '42'
});
```

### Disabling Telemetry

To disable SDK telemetry collection entirely:

```javascript
const sdk = new LicenseSeat({
  apiKey: 'your-key',
  productSlug: 'your-product',
  telemetryEnabled: false
});
```

When telemetry is disabled, no device or environment data is attached to API requests.

### Privacy

The SDK does not intentionally collect names, email addresses, or application data in telemetry. Platform, locale, timezone, model, and display attributes can nevertheless be personal data or contribute to device fingerprinting when combined. The server will also ordinarily observe the request IP address independently of this telemetry object. Document the collection, apply appropriate retention/access controls, and assess the privacy rules that apply to your deployment.

Ordinary telemetry is enabled by default, but high-entropy browser hints are
disabled by default and require the separate opt-in above. Set
`telemetryEnabled: false` to disable SDK collection completely.

---

## Heartbeat

The SDK sends periodic heartbeat signals to let the server know a device is still actively using the license. This enables usage analytics and helps detect inactive seats.

### How It Works

- After activation or successful online revalidation, a heartbeat timer starts automatically.
- The default interval is **5 minutes** (`300000` ms), configurable via `heartbeatInterval`.
- Each heartbeat sends the current `device_id` to the server.
- Heartbeats also run alongside auto-validation cycles.

### Manual Heartbeat

For a configured client, `heartbeat()` returns `undefined` when there is
no currently validated license. Check for a receipt before reading it.

```javascript
const receipt = await sdk.heartbeat();
if (receipt) console.log('Heartbeat received at', receipt.received_at);
```

### Configuring the Interval

```javascript
const sdk = new LicenseSeat({
  apiKey: 'your-key',
  productSlug: 'your-product',
  heartbeatInterval: 600000  // 10 minutes
});
```

Set `heartbeatInterval: 0` to disable auto-heartbeat entirely. You can still call `sdk.heartbeat()` manually.

### Heartbeat Events

| Event               | Description                        | Data                    |
| -------------------- | ---------------------------------- | ----------------------- |
| `heartbeat:success`  | Heartbeat acknowledged by server   | `HeartbeatResponse`     |
| `heartbeat:cycle`    | Auto-heartbeat tick completed      | `{ nextRunAt: Date }`   |

```javascript
sdk.on('heartbeat:success', (data) => {
  console.log('Heartbeat received at:', data.received_at);
});
```

### Heartbeat Lifecycle

- **Starts** automatically after `sdk.activate()` succeeds, or after successful online revalidation of a cached license.
- **Stops** automatically when `sdk.deactivate()`, `sdk.reset()`, or `sdk.destroy()` is called.
- Scheduled heartbeats catch request errors. A manual `heartbeat()` call can reject.

---

## Error Handling

Call this helper from a catch block when a license request fails.

```javascript
import {
  APIError,
  LicenseError,
  ConfigurationError,
  CryptoError
} from '@licenseseat/js';

export function reportLicenseError(error) {
  if (error instanceof APIError) {
    console.log('HTTP Status:', error.status);
    const problem = error.data?.error;
    const code = typeof problem === 'string'
      ? error.data?.code ?? error.data?.reason_code ?? problem
      : problem?.code ?? error.data?.code ?? error.data?.reason_code;
    console.log('Error code:', code);
  } else if (error instanceof LicenseError) {
    console.log('License error:', error.code);
  } else if (error instanceof ConfigurationError) {
    console.log('Config error:', error.message);
  } else if (error instanceof CryptoError) {
    console.log('Offline verification failed.');
  } else {
    throw error;
  }
}
```

### Error Types

| Error                | Description                                          |
| -------------------- | ---------------------------------------------------- |
| `APIError`           | HTTP request failures (includes `status` and `data`) |
| `LicenseError`       | License operation failures (includes `code`)         |
| `ConfigurationError` | SDK misconfiguration (e.g., missing `productSlug`)   |
| `CryptoError`        | Cryptographic operation failures                     |

### API Error Format

License failures usually carry a nested error object.

```javascript
{
  error: {
    code: 'license_not_found',       // Machine-readable error code
    message: 'License not found.',   // Human-readable message
    details: {}                      // Optional additional details
  }
}
```

Common error codes:
- `license_not_found` - License key doesn't exist
- `expired` - License has expired
- `revoked` - License has been revoked
- `suspended` - License is suspended
- `not_active` - License is not active (for example pending or canceled)
- `seat_limit_exceeded` - All seats are in use
- `organization_limit_reached` - The publisher cannot accept a new activation right now. Keep working devices connected and contact the software publisher.
- `device_not_activated` - This device is not activated for the license
- `activation_not_found` on deactivation HTTP 404 confirms the seat is absent. Older servers use the exact nested pair `not_found` and `Activation not found.` on HTTP 404. A generic `not_found` does not confirm release.
- `rate_limit_exceeded` - Too many requests (HTTP 429)

Activating an already-activated device returns the existing activation. Authentication failures (401/403) have a flat body such as `{ "error": "invalid_token", "message": "..." }`.

---

## Browser Support

- **Modern browsers**: Chrome 80+, Firefox 75+, Safari 14+, Edge 80+
- **Bundlers**: Vite, Webpack, Rollup, esbuild, Parcel
- **Node.js**: 18+ with an explicit device ID

### Node.js Usage

Pass a stable, app-scoped device ID for Node.js. The SDK can operate in memory without a browser. Configure a persistent Web Storage implementation before constructing the client if you need to restore a license across processes. Keep each customer's storage separate.

```javascript
import { webcrypto } from "node:crypto";
if (!globalThis.crypto) globalThis.crypto = webcrypto;
const { default: LicenseSeat } = await import("@licenseseat/js");

export const client = new LicenseSeat({
  apiKey: process.env.LICENSESEAT_API_KEY,
  productSlug: "your-product",
  telemetryEnabled: false,
});
// Call only on explicit user submission, with a saved ID of 8–255 characters.
export async function activatePro(licenseKey, installationId) {
  const options = { deviceId: installationId };
  await client.activate(licenseKey, options);
  const result = await client.validateLicense(licenseKey, options);
  return result.valid && client.hasEntitlement('pro');
}
```

Call `client.destroy()` at shutdown to stop timers.

Run the development suite on a current Node 22 or 24 release. CI also runs the built package on Node 18 without browser shims.

---

## Usage Guide

### For JavaScript Users

Simply import and use:

```javascript
import LicenseSeat from '@licenseseat/js';

const sdk = new LicenseSeat({
  apiKey: 'your-key',
  productSlug: 'your-product'
});
```

### For TypeScript Users

The package includes TypeScript declarations (`.d.ts` files) automatically. No additional `@types/` package needed.

```typescript
import LicenseSeat from '@licenseseat/js';

// Types are automatically available
const sdk = new LicenseSeat({
  apiKey: 'your-key',
  productSlug: 'your-product'
});

// Import specific types if needed
import type {
  LicenseSeatConfig,
  ValidationResult,
  EntitlementCheckResult,
  LicenseStatus,
  Entitlement,
  CachedLicense,
  ActivationResponse,
  DeactivationResponse,
  OfflineToken
} from '@licenseseat/js';
```

### For browser users

Use the self-hosted standalone ES module from the installation step.

```html
<!DOCTYPE html>
<html>
<head>
  <title>LicenseSeat Demo</title>
</head>
<body>
  <script type="module">
    import LicenseSeat from '/vendor/licenseseat/0.7.1.js';

    const sdk = new LicenseSeat({
      apiKey: 'pk_live_your_publishable_key',
      productSlug: 'your-product',
      autoInitialize: false,
      telemetryEnabled: false
    });
    const button = document.getElementById('activate-btn');
    const status = document.getElementById('status');

    function report(message) {
      status.textContent = message;
      button.disabled = false;
    }

    sdk.on('license:loaded', () => {
      button.disabled = true;
      status.textContent = 'Checking saved license…';
    });
    sdk.on('validation:success', () => {
      report(sdk.hasEntitlement('pro') ? 'Pro enabled.' : 'No Pro entitlement.');
    });
    sdk.on('validation:failed', () => report('No access. Check your license.'));
    sdk.on('validation:error', () => report('Could not validate. Try again later.'));
    sdk.initialize();

    button.onclick = async () => {
      const key = document.getElementById('license-key').value.trim();
      if (!key) return;
      button.disabled = true;
      status.textContent = 'Checking license…';
      try {
        await sdk.activate(key);
        await sdk.validateLicense(key);
      } catch {
        report('Could not activate or validate. Check your license and connection.');
      }
    };
  </script>

  <p id="status" role="status">No license loaded.</p>
  <input id="license-key" type="password" placeholder="Enter license key" />
  <button id="activate-btn">Activate</button>
</body>
</html>
```

---

## Development

### Setup

```bash
git clone https://github.com/licenseseat/licenseseat-js.git
cd licenseseat-js
npm install
```

### Scripts

| Command                 | Description                               |
| ----------------------- | ----------------------------------------- |
| `npm run build`         | Build JS bundle + TypeScript declarations |
| `npm run build:js`      | Build the npm entry point                 |
| `npm run build:bundle`  | Build the standalone browser ESM file     |
| `npm run build:types`   | Generate TypeScript declarations          |
| `npm run build:iife`    | Build global/IIFE bundle                  |
| `npm run dev`           | Watch mode for development                |
| `npm test`              | Run tests                                 |
| `npm run test:watch`    | Run tests in watch mode                   |
| `npm run test:coverage` | Run tests with coverage report            |
| `npm run typecheck`     | Type-check without emitting               |
| `npm run test:types`    | After building, compile packed Node ESM and bundler consumers |

### Integration Tests

Use `npm test` for the mocked SDK tests. The repository's live tools are
separate from the installable archive. They contact the service and can
activate or release a seat. Use only a disposable test product and license.

- `test-live.mjs` requires a built checkout and the environment variables
  `LICENSESEAT_API_KEY`, `LICENSESEAT_PRODUCT_SLUG` and `LICENSESEAT_LICENSE_KEY`.
  Use a scoped publishable key.
- `test-live.html` loads an unversioned registry-backed CDN module, saves
  inputs and clears browser storage for its origin. Keep it on an isolated
  test origin. Use the self-hosted browser example above to check 0.7.1.

### Project Structure

```
licenseseat-js/
├── src/
│   ├── index.js          # Entry point, exports
│   ├── LicenseSeat.js    # Main SDK class
│   ├── telemetry.js      # Telemetry collection (device/environment data)
│   ├── cache.js          # LicenseCache (localStorage)
│   ├── errors.js         # Error classes
│   ├── types.js          # JSDoc type definitions
│   └── utils.js          # Utility functions
├── tests/                # Unit tests (mocked API)
│   ├── setup.js          # Test setup
│   ├── mocks/            # MSW handlers
│   ├── LicenseSeat.test.js
│   └── utils.test.js
├── test-live.mjs         # Integration tests (Node.js)
├── test-live.html        # Integration tests (Browser)
├── dist/                 # Build output
│   ├── index.js          # npm ESM entry point
│   ├── index.bundled.js  # Standalone browser ESM file
│   └── types/            # TypeScript declarations
├── package.json
├── tsconfig.json
└── vitest.config.js
```

---

## Publishing

### Publishing to npm

1. **Update version** in `package.json`:
   ```bash
   npm version patch  # or minor, major
   ```

2. **Build the package**:
   ```bash
   npm run build
   ```

3. **Verify the build**:
   ```bash
   # Check what will be published
   npm pack --dry-run

   # Verify TypeScript imports and field types from the packed archive
   npm run test:types
   ```

4. **Publish**:
   ```bash
   # Login if needed
   npm login

   # Publish (public package)
   npm publish --access public
   ```

### What Gets Published

The `files` field in `package.json` controls what's included:

```json
{
  "files": ["dist/", "src/"]
}
```

Users receive:
- `dist/index.js` – npm ESM entry point
- `dist/index.bundled.js` – standalone browser ESM file with dependency notices
- `dist/types/*.d.ts` – TypeScript declarations
- `src/*.js` – Source files (for debugging/reference)

### Package Exports

```json
{
  "main": "dist/index.js",
  "module": "dist/index.js",
  "types": "dist/types/index.d.ts",
  "exports": {
    ".": {
      "types": "./dist/types/index.d.ts",
      "import": "./dist/index.js"
    }
  }
}
```

This ensures:
- JavaScript users get `dist/index.js`
- TypeScript users get type definitions from `dist/types/index.d.ts`
- Both ESM `import` and bundlers work correctly

### CDN Distribution

Self-host the standalone module as shown in [Installation](#installation)
when you can. These CDN links only work after npm carries 0.7.1 and the CDN
has synced. Verify the pinned link before using it. Until then, serve the
bundle from the GitHub archive.

| CDN          | URL                                                                        |
| ------------ | -------------------------------------------------------------------------- |
| **unpkg**    | `https://unpkg.com/@licenseseat/js@0.7.1/dist/index.bundled.js`            |
| **jsDelivr** | `https://cdn.jsdelivr.net/npm/@licenseseat/js@0.7.1/dist/index.bundled.js` |

### Self-Hosting

To host the SDK yourself:

1. Build the package:
   ```bash
   npm run build
   ```

2. Copy `dist/index.bundled.js` to your CDN/server

3. Serve with correct MIME type (`application/javascript`) and CORS headers

### Building an IIFE Bundle (Legacy Browsers)

For a global `LicenseSeat` variable (non-module script tags):

```bash
npm run build:iife
```

This creates `dist/index.global.js`:

```html
<script src="/path/to/index.global.js"></script>
<script>
  const sdk = new LicenseSeat.default({
    apiKey: 'your-key',
    productSlug: 'your-product'
  });
</script>
```

---

## Versioning

This project follows [Semantic Versioning](https://semver.org/):

- **MAJOR** (1.0.0 → 2.0.0): Breaking changes
- **MINOR** (1.0.0 → 1.1.0): New features (backward compatible)
- **PATCH** (1.0.0 → 1.0.1): Bug fixes

---

## Migration from v0.2.x

### Breaking Changes in v0.3.0

This version introduces the v1 API with significant changes:

| Change                           | Before (v0.2.x)                 | After (v0.3.0)                            |
| -------------------------------- | ------------------------------- | ----------------------------------------- |
| `productSlug` config             | Not required                    | **Required** for all API operations       |
| `apiBaseUrl` default             | `https://licenseseat.com/api`   | `https://licenseseat.com/api/v1`          |
| `deviceIdentifier` option        | `deviceIdentifier`              | `deviceId`                                |
| `device_identifier` field        | `device_identifier`             | `device_id`                               |
| Deactivation response            | Returns full activation object  | Returns `{ object, activation_id, deactivated_at }` |
| `getOfflineLicense()` method     | Available                       | Renamed to `getOfflineToken()`            |
| `getPublicKey()` method          | Available                       | Renamed to `getSigningKey()`              |
| Offline license structure        | Legacy format                   | New token/signature/canonical format      |
| Error format                     | Various                         | `{ error: { code, message, details? } }`  |

### Migration Steps

1. **Add `productSlug` to configuration:**
   ```javascript
   // Before
   const sdk = new LicenseSeat({ apiKey: 'key' });

   // After
   const sdk = new LicenseSeat({
     apiKey: 'key',
     productSlug: 'your-product'  // Required!
   });
   ```

2. **Update activation options:**
   ```javascript
   // Before
   await sdk.activate('KEY', { deviceIdentifier: 'id' });

   // After
   await sdk.activate('KEY', { deviceId: 'custom-device-id' });
   ```

3. **Update response field access:**
   ```javascript
   // Before
   const result = await sdk.activate('KEY');
   console.log(result.device_identifier);

   // After
   const result = await sdk.activate('KEY');
   console.log(result.device_id);
   ```

4. **Update deactivation handling:**
   ```javascript
   // Before
   const result = await sdk.deactivate();
   console.log(result.license_key);

   // After
   const result = await sdk.deactivate();
   console.log(result.activation_id);
   console.log(result.deactivated_at);
   ```

5. **Update offline method calls:**
   ```javascript
   // Before
   await sdk.getOfflineLicense(key);
   await sdk.getPublicKey(keyId);

   // After (note: getOfflineToken uses cached license, no parameter needed)
   await sdk.getOfflineToken();
   await sdk.getSigningKey(keyId);
   ```

---

## License

MIT License – see [LICENSE](LICENSE) for details.

---

## Links

- [LicenseSeat Website](https://licenseseat.com)
- [Documentation](https://licenseseat.com/docs)
- [API Reference](https://licenseseat.com/docs/api)
- [GitHub Repository](https://github.com/licenseseat/licenseseat-js)
- [npm Package](https://www.npmjs.com/package/@licenseseat/js)
- [Report Issues](https://github.com/licenseseat/licenseseat-js/issues)
