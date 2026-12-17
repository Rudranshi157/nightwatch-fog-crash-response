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
  corsOrigin: e.CORS_ORIGIN || "*",
  windowMs: 5 * 60 * 1000, // sliding window: max 5 minutes
};
