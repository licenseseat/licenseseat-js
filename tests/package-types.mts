import LicenseSeat, {
  LicenseSeatSDK,
  SDK_VERSION,
  parseActiveEntitlements,
  type LicenseSeatConfig,
  type ValidationResult,
  type EntitlementCheckResult,
  type LicenseStatus,
  type ActivationOptions,
  type ActivatedLicense,
  type ActivationDetails,
  type APIErrorData,
  type LicenseObject,
  type SigningKey,
  type ValidationOptions,
  type CachedLicense,
  type Entitlement,
  type DeactivationResponse,
  type HeartbeatResponse,
  type OfflineToken,
  type OfflineTokenPayload,
} from "@licenseseat/js";

// Keep the remaining public declarations importable from the package root.
export type {
  APIErrorObject,
  ActivationResponse,
  AuthenticationResponse,
  EventCallback,
  EventUnsubscribe,
  HealthResponse,
  OfflineEntitlement,
  OfflineTokenClaims,
  OfflineTokenSignature,
  ProductInfo,
  ValidationWarning,
} from "@licenseseat/js";

// This file is compiled against the packed package, never the source tree.
const config: LicenseSeatConfig = {
  productSlug: "demo-app",
  apiKey: "synthetic-public-key",
  autoInitialize: false,
  softwareVersion: "1.2.0",
  telemetryEnabled: false,
  signingPublicKeys: {},
};
const sdk: LicenseSeatSDK = new LicenseSeat(config);
const version: string = SDK_VERSION;
const status: LicenseStatus = sdk.getStatus();
const feature: EntitlementCheckResult = sdk.checkEntitlement("export");
const active: boolean = feature.active;
const entitlements: Entitlement[] | undefined = status.entitlements;
const minimum: string | undefined = feature.entitlement?.minimum_version;
const expires: string | null | undefined = feature.entitlement?.expires_at;

async function lifecycle(key: string, deviceId: string) {
  const activation: ActivationOptions = { deviceId };
  const saved = await sdk.activate(key, activation);
  const fresh: ActivatedLicense = saved;
  const cached: CachedLicense = fresh;
  const id: string | number = saved.activation.id;
  const host: string = saved.activation.fingerprint;
  const alias: string | null | undefined = saved.activation.device_fingerprint;
  const product: string = saved.activation.license.product.object;
  // @ts-expect-error Hosted activations can have UUIDs.
  const numeric: number = saved.activation.id;
  // @ts-expect-error A reloaded identity can omit the activation.
  cached.activation.license;
  // @ts-expect-error Only the canonical device ID and fingerprint are normalized.
  saved.activation.device_fingerprint.toUpperCase();
  // @ts-expect-error A display name is optional on older product objects.
  saved.activation.license.product.name.toUpperCase();
  const options: ValidationOptions = { deviceId: saved.device_id };
  const result: ValidationResult = await sdk.validateLicense(key, options);
  const valid: boolean = result.valid;
  const code: string | undefined = result.code;
  const deadline: string | undefined = result.offline_expires_at;
  const ceiling: string | undefined = result.active_entitlements?.[0]?.below_version;
  const token: OfflineToken = await sdk.getOfflineToken();
  const issued: number = token.token.iat;
  // @ts-expect-error Older signed tokens may carry only a device alias.
  token.token.fingerprint.toUpperCase();
  const binding = token.token.fingerprint ?? token.token.device_id ?? token.token.device_fingerprint;
  const raw = parseActiveEntitlements(token.token);
  const rawExpiry: string | number | null = raw[0].expires_at;
  // @ts-expect-error This helper preserves numeric offline expiries.
  const isoExpiry: string | null = raw[0].expires_at;
  if (result.activation) {
    const details: ActivationDetails = result.activation;
    // @ts-expect-error Validation returns the license alongside the activation.
    result.activation.license;
  }
  if (result.license) {
    const object: string = result.license.object;
    const demo: boolean | undefined = result.license.demo;
    const upgrade: string | null | undefined = result.license.upgrade_url;
  }
  const heartbeat = await sdk.heartbeat();
  const response: HeartbeatResponse | undefined = heartbeat;
  // @ts-expect-error There is no heartbeat receipt without a current active license.
  heartbeat.received_at;
  const release = await sdk.deactivate();
  const receipt: DeactivationResponse = release;
  // @ts-expect-error The deactivation timestamp is text.
  const instant: number = release.deactivated_at;
  const absent: boolean | undefined = release.already_deactivated;
}

// Guard against declarations silently degrading to any.
// @ts-expect-error The version is text, even when telemetry is disabled.
config.softwareVersion = 42;
// @ts-expect-error Validation is a boolean decision.
const invalid: ValidationResult = { valid: "yes" };
// @ts-expect-error The status holds the license key, not an API object.
status.license?.key;
// @ts-expect-error An entitlement check is a boolean decision.
const wrong: string = feature.active;

// The SDK adds device_id to the server's fingerprint.
const details: ActivationDetails = {
  object: "activation", id: "00000000-0000-4000-8000-000000000001",
  license_key: "SYNTHETIC-DEMO", fingerprint: "desktop-01", device_id: "desktop-01",
  activated_at: "2026-03-01T12:00:00Z", device_name: null, ip_address: null,
};
const legacy: ActivationDetails = { ...details, id: 12 };
const unlimited: Pick<LicenseObject, "starts_at" | "seat_limit"> = { starts_at: null, seat_limit: null };
const undated: Pick<SigningKey, "created_at"> = { created_at: null };
declare const claims: Omit<OfflineTokenPayload, "fingerprint" | "device_id" | "device_fingerprint">;
const currentToken: OfflineTokenPayload = { ...claims, fingerprint: "desktop-01" };
const oldToken: OfflineTokenPayload = { ...claims, device_id: "desktop-01", fingerprint: null };
const olderToken: OfflineTokenPayload = { ...claims, device_fingerprint: "desktop-01" };
// @ts-expect-error A signed offline grant must carry a device binding.
const unbound: OfflineTokenPayload = claims;

function code(payload: APIErrorData) {
  const problem = payload.error;
  // @ts-expect-error Authentication and scope failures may use a string.
  problem?.code;
  if (typeof problem === "string") return payload.code ?? payload.reason_code ?? problem;
  // @ts-expect-error Some errors supply only a message or only a code.
  if (problem) problem.message.toUpperCase();
  return problem?.code ?? payload.code ?? payload.reason_code;
}
code({ error: "missing_scope", required_scope: "licenses:validate", key_type: "publishable" });
code({ error: { code: "transfer_cooldown", message: "Try later.", details: { retry_at: "later" } } });
code({ error: { code: "activation_not_found" } });
code({ error: "Already gone", reason_code: "activation_not_found" });
