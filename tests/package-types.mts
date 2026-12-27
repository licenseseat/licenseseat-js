import LicenseSeat, {
  LicenseSeatSDK,
  SDK_VERSION,
  type LicenseSeatConfig,
  type ValidationResult,
  type EntitlementCheckResult,
  type LicenseStatus,
  type ActivationOptions,
  type ValidationOptions,
  type CachedLicense,
  type Entitlement,
  type DeactivationResponse,
  type HeartbeatResponse,
  type OfflineToken,
} from "@licenseseat/js";

// Keep the remaining public declarations importable from the package root.
export type {
  APIErrorData,
  APIErrorObject,
  ActivationResponse,
  AuthenticationResponse,
  EventCallback,
  EventUnsubscribe,
  HealthResponse,
  LicenseObject,
  OfflineEntitlement,
  OfflineTokenPayload,
  OfflineTokenSignature,
  ProductInfo,
  SigningKey,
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
  const saved: CachedLicense = await sdk.activate(key, activation);
  const options: ValidationOptions = { deviceId: saved.device_id };
  const result: ValidationResult = await sdk.validateLicense(key, options);
  const valid: boolean = result.valid;
  const code: string | undefined = result.code;
  const deadline: string | undefined = result.offline_expires_at;
  const ceiling: string | undefined = result.active_entitlements?.[0]?.below_version;
  const token: OfflineToken = await sdk.getOfflineToken();
  const issued: number = token.token.iat;
  const heartbeat: HeartbeatResponse | undefined = await sdk.heartbeat();
  const release: DeactivationResponse = await sdk.deactivate();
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
