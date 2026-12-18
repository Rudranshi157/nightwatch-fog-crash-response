// Calls Member B's /cluster and Member C's /plan. Output is validated with Zod; on a timeout,
// HTTP error or bad shape we fall back to the local rules and flag it (aiFallback: true).
// Aligned to support nullable GPS/KM and Dual-Mode Voice metadata while staying backward-compatible.
const { z } = require("zod");
const cfg = require("../config");
const { clusterFallback, planFallback } = require("./fallback");

const Level = z.enum(["LOW", "MEDIUM", "HIGH"]);
const Sev = z.enum(["CRITICAL", "HIGH", "MEDIUM", "LOW"]);
const Facts = z.object({
  vehicleCount: z.number().nullable().optional(),
  fire: z.boolean().nullable().optional(),
  injuries: z.boolean().nullable().optional(),
  trapped: z.boolean().nullable().optional(),
  fuelLeak: z.boolean().nullable().optional(),
  trafficBlocked: z.boolean().nullable().optional(),
  ambulanceNeeded: z.boolean().nullable().optional(),
  victimSafe: z.boolean().nullable().optional(),
}).passthrough();

const Breakdown = z.object({
  eyewitnessCount: z.number().int().min(0),
  victimCount: z.number().int().min(0),
  sensorCount: z.number().int().min(0),
  simulatorCount: z.number().int().min(0),
});

const ClusterOut = z.object({
  decision: z.enum(["MERGE", "NEW_INCIDENT", "NOISE"]),
  incidentId: z.string().nullable().optional(),
  center: z.object({
    lat: z.number().nullable().optional(),
    lon: z.number().nullable().optional(),
    kmMarker: z.number().nullable().optional(),
    direction: z.string().nullable().optional(),
    precision: z.string().nullable().optional(),
  }),
  locationUnknown: z.boolean().optional(),
  reportCount: z.number(),
  hasVictimSOS: z.boolean().optional(),
  reporterBreakdown: Breakdown.optional(),
  confidence: z.number().min(0).max(1),
  confidenceLevel: Level,
  extractedFacts: Facts,
  severityHint: Sev,
  summary: z.string(),
  reasoning: z.string(),
  usedLLM: z.boolean(),
});

const Unit = z.object({ unitId: z.string(), etaMinutes: z.number().nullable().optional(), approachAdvice: z.string().optional() }).nullable().optional();
const PlanOut = z.object({
  safeSpeedKmph: z.number(),
  upstreamWarningZone: z.object({
    startKm: z.number().nullable().optional(),
    endKm: z.number().nullable().optional(),
    tollPlaza: z.string().nullable().optional(),
  }),
  severity: Sev,
  ambulance: Unit,
  police: Unit,
  alertTexts: z.object({ toll: z.string(), ambulance: z.string(), police: z.string(), softWarning: z.string().optional() }),
  reasoning: z.string(),
});

async function post(path, body) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), cfg.aiTimeoutMs);
  try {
    const res = await fetch(cfg.aiServiceUrl.replace(/\/$/, "") + path, {
      method: "POST",
      headers: { "content-type": "application/json", ...(cfg.aiServiceKey ? { "x-api-key": cfg.aiServiceKey } : {}) },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`AI ${path} returned ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function cluster(input, responders) {
  if (cfg.aiServiceUrl) {
    try {
      // TODO(B): the real Haversine + time clustering and Bedrock extraction live in the FastAPI service;
      // this call must use the extended response contract; fallback.js is the safety net.
      return { result: ClusterOut.parse(await post("/cluster", input)), fallback: false };
    } catch (e) {
      console.warn("cluster AI failed, using fallback:", e.message);
      return { result: clusterFallback(input, responders), fallback: true, error: e.message };
    }
  }
  return { result: clusterFallback(input, responders), fallback: true, error: "AI_SERVICE_URL not set" };
}

async function plan(input) {
  if (cfg.aiServiceUrl) {
    try {
      // TODO(C): braking-zone maths, responder matching, severity and alert texts (including alertTexts.softWarning)
      // come from the FastAPI service; contract is docs/plan-response.json.
      return { result: PlanOut.parse(await post("/plan", input)), fallback: false };
    } catch (e) {
      console.warn("plan AI failed, using fallback:", e.message);
      return { result: planFallback(input), fallback: true, error: e.message };
    }
  }
  return { result: planFallback(input), fallback: true, error: "AI_SERVICE_URL not set" };
}

module.exports = { cluster, plan, ClusterOut, PlanOut };
