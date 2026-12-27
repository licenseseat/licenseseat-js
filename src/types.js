/**
 * LicenseSeat SDK Type Definitions
 * These JSDoc types enable TypeScript support via declaration file generation.
 * @module types
 */

/**
 * SDK Configuration options
 * @typedef {Object} LicenseSeatConfig
 * @property {string} [apiBaseUrl="https://licenseseat.com/api/v1"] - Base URL for the LicenseSeat API
 * @property {string} [productSlug] - Product slug (required for API calls, e.g., "my-app")
 * @property {string} [apiKey] - API key for authentication (required for most operations)
 * @property {string} [storagePrefix="licenseseat_"] - Prefix for localStorage keys
 * @property {number} [autoValidateInterval=3600000] - Interval in ms for automatic license validation (default: 1 hour)
 * @property {number} [networkRecheckInterval=30000] - Interval in ms to check network connectivity when offline (default: 30s)
 * @property {number} [maxRetries=3] - Maximum number of retry attempts for failed API calls
 * @property {number} [retryDelay=1000] - Initial delay in ms between retries (exponential backoff applied)
 * @property {boolean} [debug=false] - Enable debug logging to console
 * @property {number} [offlineLicenseRefreshInterval=259200000] - Interval in ms to refresh offline token (default: 72 hours)
 * @property {boolean} [offlineFallbackEnabled=false] - Enable offline validation fallback on network errors
 * @property {number} [maxOfflineDays=0] - Maximum days a license can be used offline (0 = disabled)
 * @property {number} [maxClockSkewMs=300000] - Maximum allowed clock skew in ms for offline validation (default: 5 minutes)
 * @property {boolean} [autoInitialize=true] - Automatically initialize and validate cached license on construction
 * @property {boolean} [telemetryEnabled=true] - Enable bounded platform telemetry on POST requests; assess applicable privacy obligations
 * @property {boolean} [browserHighEntropyTelemetryEnabled=false] - Explicitly request platformVersion, architecture, and model through Chromium UA Client Hints without delaying licensing requests
 * @property {number} [heartbeatInterval=300000] - Interval in ms between automatic heartbeats (default: 5 minutes, set 0 to disable)
 * @property {string} [softwareVersion] - Explicit software version for license decisions, sent even with telemetry disabled
 * @property {string} [appVersion] - User-provided app version string, sent as app_version in telemetry
 * @property {string} [appBuild] - User-provided app build identifier, sent as app_build in telemetry
 * @property {number} [requestTimeoutMs=15000] - Per-attempt network timeout in milliseconds
 * @property {number} [maxResponseBytes=1048576] - Maximum accepted API response body size
 * @property {boolean} [allowInsecureHttp=false] - Explicitly permit HTTP only for a loopback API URL during local development
 * @property {Object<string, string>} [signingPublicKeys] - Pinned Ed25519 public keys keyed by key ID for offline verification across reloads
 */

/**
 * License activation options
 * @typedef {Object} ActivationOptions
 * @property {string} [deviceId] - Custom device ID (auto-generated if not provided)
 * @property {string} [deviceName] - Human-readable device name (e.g., "John's MacBook Pro")
 * @property {Object} [metadata] - Additional metadata to include with the activation
 */

/**
 * License validation options
 * @typedef {Object} ValidationOptions
 * @property {string} [deviceId] - Device ID to validate against (required for hardware_locked mode)
 */

/**
 * Activation details after the SDK normalizes the device identifier.
 * @typedef {Object} ActivationDetails
 * @property {string} object - Object type ("activation")
 * @property {string|number} id - Activation UUID or numeric ID
 * @property {string} fingerprint - Activation fingerprint
 * @property {string} device_id - SDK alias for fingerprint
 * @property {string|null} [device_fingerprint] - Legacy alias when supplied by the server
 * @property {string|null} [device_name] - Human-readable device name
 * @property {string} license_key - The activated license key
 * @property {string} activated_at - ISO8601 timestamp of activation
 * @property {string|null} [deactivated_at] - ISO8601 timestamp of deactivation (null if active)
 * @property {string|null} [ip_address] - IP address of activation request
 * @property {Object} [metadata] - Additional metadata
 */

/**
 * The activation endpoint also returns the license inside the activation.
 * @typedef {ActivationDetails & { license: LicenseObject }} ActivationResponse
 */

/**
 * Deactivation response from the API
 * @typedef {Object} DeactivationResponse
 * @property {string} object - Object type ("deactivation")
 * @property {string|number} activation_id - Activation ID, or "unknown" when unavailable
 * @property {string} deactivated_at - ISO8601 deactivation time, or local observation time if already gone
 * @property {boolean} [already_deactivated] - The server reported this activation was already absent or inactive
 */

/**
 * License object from API responses
 * @typedef {Object} LicenseObject
 * @property {string} object - Object type ("license")
 * @property {string} key - The license key
 * @property {string} status - License status ("active", "revoked", "suspended", etc.)
 * @property {string|null} [starts_at] - ISO8601 start timestamp when available
 * @property {string|null} [expires_at] - ISO8601 expiration timestamp (null for perpetual)
 * @property {string} mode - License mode ("hardware_locked", "floating", "named_user")
 * @property {string} plan_key - License plan key
 * @property {number|null} [seat_limit] - Maximum allowed seats, or null for unlimited
 * @property {number} active_seats - Currently active seats
 * @property {Entitlement[]} active_entitlements - List of active entitlements
 * @property {Object} [metadata] - Additional metadata
 * @property {ProductInfo} product - Product information
 * @property {boolean} [demo] - True on online demo licenses
 * @property {string|null} [upgrade_url] - Optional upgrade link for a demo
 */

/**
 * Product information
 * @typedef {Object} ProductInfo
 * @property {string} object - Object type ("product")
 * @property {string} slug - Product slug
 * @property {string|null} [name] - Product display name when supplied
 */

/**
 * Cached license data
 * @typedef {Object} CachedLicense
 * @property {string} license_key - The license key
 * @property {string} device_id - Device ID
 * @property {ActivationResponse} [activation] - Original activation response
 * @property {string} activated_at - ISO8601 timestamp of activation
 * @property {string} last_validated - ISO8601 timestamp of last validation
 * @property {ValidationResult} [validation] - Latest validation result
 */

/**
 * A fresh activation includes the full activation, unlike a restored identity.
 * @typedef {CachedLicense & { activation: ActivationResponse }} ActivatedLicense
 */

/**
 * Entitlement object
 * @typedef {Object} Entitlement
 * @property {string} key - Unique entitlement key
 * @property {string} [minimum_version] - Inclusive software version floor for updates
 * @property {string} [below_version] - Exclusive software version ceiling for updates
 * @property {string|null} expires_at - ISO8601 expiration timestamp (null for perpetual)
 * @property {Object|null} metadata - Additional metadata
 */

/**
 * Validation result from API or offline verification
 * @typedef {Object} ValidationResult
 * @property {boolean} valid - Whether the license is valid
 * @property {boolean} [offline] - Whether this was an offline validation
 * @property {string} [offline_expires_at] - Earlier of the token and local offline deadline (ISO 8601)
 * @property {string} [code] - Machine-readable reason code (when invalid)
 * @property {string} [message] - Human-readable message (when invalid)
 * @property {ValidationWarning[]} [warnings] - Non-fatal warnings (e.g., expiring soon)
 * @property {LicenseObject} [license] - License returned by online or signed offline validation
 * @property {ActivationDetails} [activation] - Matching online activation, omitted when absent
 * @property {Entitlement[]} [active_entitlements] - List of active entitlements
 * @property {boolean} [optimistic] - Whether this is an optimistic validation (pending server confirmation)
 */

/**
 * Validation warning
 * @typedef {Object} ValidationWarning
 * @property {string} code - Warning code (reserved: the server sends no warnings today)
 * @property {string} message - Human-readable warning message
 */

/**
 * Entitlement check result
 * @typedef {Object} EntitlementCheckResult
 * @property {boolean} active - Whether the entitlement is active
 * @property {string} [reason] - Reason if not active ("no_license" | "not_found" | "expired")
 * @property {string} [expires_at] - ISO8601 expiration timestamp if expired
 * @property {Entitlement} [entitlement] - Full entitlement object if active
 */

/**
 * License status object
 * @typedef {Object} LicenseStatus
 * @property {string} status - Status string ("inactive" | "pending" | "invalid" | "offline-invalid" | "offline-valid" | "active")
 * @property {string} [message] - Human-readable status message
 * @property {string} [license] - License key (if active)
 * @property {string} [device] - Device ID (if active)
 * @property {string} [activated_at] - ISO8601 activation timestamp
 * @property {string} [last_validated] - ISO8601 last validation timestamp
 * @property {Entitlement[]} [entitlements] - List of active entitlements
 */

/**
 * Offline token data (new v1 format)
 * @typedef {Object} OfflineToken
 * @property {string} object - Object type ("offline_token")
 * @property {OfflineTokenPayload} token - The token payload
 * @property {OfflineTokenSignature} signature - Signature information
 * @property {string} canonical - Canonical JSON string that was signed
 */

/**
 * Offline claims shared by current and legacy device bindings.
 * @typedef {Object} OfflineTokenClaims
 * @property {number} schema_version - Token schema version (currently 1)
 * @property {string} license_key - License key
 * @property {string} product_slug - Product slug
 * @property {string} plan_key - License plan key
 * @property {string} mode - License mode ("hardware_locked", "floating", "named_user")
 * @property {number|null} [seat_limit] - Seat limit (null for unlimited)
 * @property {string|null} [fingerprint] - Current device binding
 * @property {string|null} [device_id] - Legacy device binding
 * @property {string|null} [device_fingerprint] - Legacy device binding
 * @property {number} iat - Issued at (Unix timestamp in seconds)
 * @property {number} exp - Expires at (Unix timestamp in seconds)
 * @property {number} nbf - Not before (Unix timestamp in seconds)
 * @property {number|null} [license_expires_at] - License expiration (Unix timestamp in seconds, null for perpetual)
 * @property {string} kid - Key ID for signature verification
 * @property {OfflineEntitlement[]} entitlements - Active entitlements
 * @property {Object|null} [metadata] - Additional metadata
 */

/**
 * The SDK preserves signed fields. At least one device binding is present.
 * @typedef {OfflineTokenClaims & ({ fingerprint: string } | { device_id: string } | { device_fingerprint: string })} OfflineTokenPayload
 */

/**
 * Offline token entitlement
 * @typedef {Object} OfflineEntitlement
 * @property {string} key - Entitlement key
 * @property {number|null} [expires_at] - Expiration (Unix timestamp in seconds)
 */

/**
 * Offline token signature
 * @typedef {Object} OfflineTokenSignature
 * @property {string} algorithm - Signature algorithm (e.g., "Ed25519")
 * @property {string} key_id - Key ID for public key lookup
 * @property {string} value - Signature value: standard Base64 with padding (Base64URL is also accepted)
 */

/**
 * Signing key response from API
 * @typedef {Object} SigningKey
 * @property {string} object - Object type ("signing_key")
 * @property {string} key_id - Key ID
 * @property {string} algorithm - Algorithm (e.g., "Ed25519")
 * @property {string} public_key - Base64-encoded public key
 * @property {string|null} [created_at] - ISO8601 creation timestamp when available
 * @property {string} status - Key status ("active", "revoked")
 */

/**
 * Heartbeat response from the API
 * @typedef {Object} HeartbeatResponse
 * @property {string} object - Object type ("heartbeat")
 * @property {string} received_at - ISO8601 timestamp of when the heartbeat was received
 * @property {LicenseObject} license - The license object
 */

/**
 * Health check response
 * @typedef {Object} HealthResponse
 * @property {string} object - Object type ("health")
 * @property {string} status - Health status ("healthy")
 * @property {string} api_version - API version string
 * @property {string} timestamp - ISO8601 timestamp
 */

/**
 * Protected authentication-check response
 * @typedef {Object} AuthenticationResponse
 * @property {string} object - Object type ("authentication")
 * @property {boolean} authenticated - Always true for a successful authenticated response
 * @property {string} scope - Verified baseline scope ("licenses:validate")
 * @property {string} api_version - API version string
 * @property {string} timestamp - RFC 3339 server timestamp
 */

/**
 * Event callback function
 * @callback EventCallback
 * @param {*} data - Event data
 * @returns {void}
 */

/**
 * Event unsubscribe function
 * @callback EventUnsubscribe
 * @returns {void}
 */

/**
 * API Error data (new format)
 * @typedef {Object} APIErrorData
 * @property {APIErrorObject|string} [error] - Structured failure, flat authorization code or legacy message
 * @property {string} [required_scope] - Scope needed for the requested operation
 * @property {string} [key_type] - Key type for a scope refusal
 * @property {string} [reason_code] - Legacy error code
 * @property {string} [code] - Machine-readable error code (fallback)
 * @property {string} [message] - Human-readable error message (fallback)
 */

/**
 * API Error object
 * @typedef {Object} APIErrorObject
 * @property {string} [code] - Machine-readable error code when supplied
 * @property {string} [message] - Human-readable error message when supplied
 * @property {Object} [details] - Additional error details
 * @property {Object} [meta] - Additional context on some offline checkout errors
 */

// Export empty object to make this a module
export {};
