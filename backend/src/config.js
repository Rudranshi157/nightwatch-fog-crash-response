// All configuration comes from environment variables (set by infra/template.yaml).
const e = process.env;

module.exports = {
  storage: e.STORAGE || "memory", // "dynamo" in Lambda
  region: e.AWS_REGION || "ap-south-1",
  tables: {
    reports: e.REPORTS_TABLE,
    incidents: e.INCIDENTS_TABLE,
    responders: e.RESPONDERS_TABLE,
    fog: e.FOG_TABLE,
    audit: e.AUDIT_TABLE,
    flagged: e.FLAGGED_TABLE,
    counters: e.COUNTERS_TABLE,
    sessions: e.SESSIONS_TABLE,
    otps: e.OTPS_TABLE,
    authSessions: e.AUTH_SESSIONS_TABLE,
    devices: e.DEVICES_TABLE,
    deviceLocations: e.DEVICE_LOCATIONS_TABLE,
    rateLimits: e.RATE_LIMITS_TABLE,
  },
  queueUrl: e.QUEUE_URL, // unset locally -> in-process queue
  topics: { toll: e.SNS_TOLL_ARN, ambulance: e.SNS_AMBULANCE_ARN, police: e.SNS_POLICE_ARN },
  anchorBucket: e.ANCHOR_BUCKET, // unset locally -> in-memory anchors
  // TODO(INTEGRATE): set to the deployed FastAPI base URL.
  aiServiceUrl: e.AI_SERVICE_URL || "", // unset -> built-in rule-based fallback only
  aiServiceKey: e.AI_SERVICE_KEY || "",
  aiTimeoutMs: Number(e.AI_TIMEOUT_MS || 10000),
  operatorKey: e.OPERATOR_API_KEY || "operator-key",
  simulatorKey: e.SIMULATOR_API_KEY || "simulator-key",
  publicVoiceKey: e.PUBLIC_VOICE_API_KEY !== undefined
    ? e.PUBLIC_VOICE_API_KEY
    : (e.STORAGE === "dynamo" ? "" : "public-voice-key"),
  corsOrigin: e.CORS_ORIGIN || "*",
  windowMs: 5 * 60 * 1000, // sliding window: max 5 minutes
  sessionDedupWindowMs: 5 * 60 * 1000, // 5-minute SOS/report deduplication window

  // Citizen nearby incident radius
  citizenIncidentRadiusKm: Number(e.CITIZEN_INCIDENT_RADIUS_KM || 10),

  // Citizen OTP & JWT configuration
  jwtSecret: e.JWT_SECRET || (e.STORAGE === "dynamo" || e.NODE_ENV === "production" ? "" : "local-dev-only-jwt-secret-minimum-32-chars"),
  jwtTtlSec: Number(e.JWT_TTL_SEC || 86400),
  otpProvider: e.OTP_PROVIDER || (e.STORAGE === "dynamo" || e.NODE_ENV === "production" ? "none" : "dev"),
  otpTtlMs: Number(e.OTP_TTL_MS || 5 * 60 * 1000),
  otpCooldownMs: Number(e.OTP_COOLDOWN_MS || 30 * 1000),
  otpMaxAttempts: Number(e.OTP_MAX_ATTEMPTS || 5),
  otpMaxRequestsPerWindow: Number(e.OTP_MAX_REQUESTS_PER_WINDOW || 5),
  otpRateWindowMs: Number(e.OTP_RATE_WINDOW_MS || 15 * 60 * 1000),
  otpIpMaxRequests: Number(e.OTP_IP_MAX_REQUESTS || 15),
  otpVerifyIpMaxRequests: Number(e.OTP_VERIFY_IP_MAX_REQUESTS || 25),
  otpIpWindowMs: Number(e.OTP_IP_WINDOW_MS || 15 * 60 * 1000),

  // Speech transcription provider configuration
  speechProvider: e.SPEECH_PROVIDER || "none",
  speechProviderUrl: e.SPEECH_PROVIDER_URL || "",
  speechProviderKey: e.SPEECH_PROVIDER_KEY || "",
  speechTimeoutMs: Number(e.SPEECH_TIMEOUT_MS || 15000),
  speechMaxBytes: Number(e.SPEECH_MAX_BYTES || 10 * 1024 * 1024),
};
