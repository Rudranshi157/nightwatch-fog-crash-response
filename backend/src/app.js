const express = require("express");
const crypto = require("crypto");
const { z } = require("zod");
const cors = require("cors");
const cfg = require("./config");
const repo = require("./repo");
const queue = require("./queue");
const alerts = require("./services/alerts");
const anchor = require("./services/anchor");
const { appendAudit, verifyChain } = require("./services/audit");
const { ConflictError, NotFoundError } = require("./errors");
const { emptyBreakdown } = require("./services/fallback");
const { haversineKm } = require("./geo");
const { AuthError } = require("./services/auth");
const {
  requireOperator,
  requireOperatorOrCitizen,
  requireReportSubmitter,
} = require("./middleware/auth");
const {
  isCitizenVisibleIncident,
  serializeCitizenIncident,
} = require("./serializers/incidentSerializer");
const authRoutes = require("./routes/auth");
const deviceRoutes = require("./routes/devices");
const notificationRoutes = require("./routes/notifications");
const speechRoutes = require("./routes/speech");
const notificationService = require("./services/notifications");

const app = express();

// ---------- CORS (for the Amplify dashboard) ----------
// app.use((req, res, next) => {
//   res.set({
//     "Access-Control-Allow-Origin": cfg.corsOrigin,
//     "Access-Control-Allow-Headers": "Content-Type,x-api-key",
//     "Access-Control-Allow-Methods": "GET,POST,PATCH,OPTIONS",
//   });
//   if (req.method === "OPTIONS") return res.sendStatus(204);
//   next();
// });
app.use(cors());

app.use("/speech", speechRoutes);
app.use(express.json({ limit: "100kb" }));

const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);

app.use("/auth", authRoutes);
app.use("/devices", deviceRoutes);
app.use("/notifications", notificationRoutes);

// ---------- schemas ----------
const ExtractedFactsInputSchema = z.object({
  whatHappened: z.string().max(500).nullable().optional(),
  vehicleCount: z.number().int().min(0).max(500).nullable().optional(),
  vehicleTypes: z.array(z.string().max(50)).max(20).nullable().optional(),
  injuries: z.boolean().nullable().optional(),
  injuryCountEstimate: z.number().int().min(0).max(1000).nullable().optional(),
  trapped: z.boolean().nullable().optional(),
  fire: z.boolean().nullable().optional(),
  fireOrSmoke: z.boolean().nullable().optional(),
  fuelLeak: z.boolean().nullable().optional(),
  trafficBlocked: z.boolean().nullable().optional(),
  severitySelfReport: z.enum(["CRITICAL", "HIGH", "MEDIUM", "LOW"]).nullable().optional(),
  fogVisibility: z.string().max(50).nullable().optional(),
  approachingDanger: z.boolean().nullable().optional(),
  ambulanceNeeded: z.boolean().nullable().optional(),
  victimSafe: z.boolean().nullable().optional(),
  additionalInfo: z.string().max(1000).nullable().optional(),
}).passthrough();

const LocationMetaSchema = z.object({
  addressText: z.string().max(300).nullable().optional(),
  gpsGranted: z.boolean().nullable().optional(),
  accuracyMeters: z.number().min(0).max(100000).nullable().optional(),
  precision: z.enum(["GPS", "KM_MARKER", "TEXT_ONLY", "UNKNOWN"]).optional(),
});

const ReportSchema = z.object({
  text: z.string().trim().max(2000).nullable().optional(),
  originalTranscript: z.string().max(4000).nullable().optional(),
  lat: z.number().min(-90).max(90).nullable().optional(),
  lon: z.number().min(-180).max(180).nullable().optional(),
  kmMarker: z.number().min(0).max(5000).nullable().optional(),
  direction: z.enum(["UP", "DOWN", "DELHI_TO_AGRA", "AGRA_TO_DELHI", "NORTHBOUND", "SOUTHBOUND", "UNKNOWN"]).nullable().optional(),
  source: z.enum(["CALLER", "APP", "TOLL_SENSOR", "SIMULATOR", "VOICE", "VOICE_EYEWITNESS", "VOICE_SOS", "WEB_FORM"]),
  reportingMode: z.enum(["DETAILED_EYEWITNESS", "QUICK_SOS", "LEGACY_TEXT", "SENSOR"]).optional(),
  reporterType: z.enum(["EYEWITNESS", "VICTIM", "SENSOR", "SIMULATOR"]).optional(),
  inputMethod: z.enum(["VOICE", "HYBRID", "TEXT_FALLBACK", "TAP_SOS", "API"]).optional(),
  language: z.enum(["en-IN", "hi-IN", "hinglish", "en", "hi", "unknown"]).optional(),
  answersCompleted: z.number().int().min(0).max(12).optional(),
  totalQuestions: z.number().int().min(0).max(12).optional(),
  location: LocationMetaSchema.optional(),
  extractedFacts: ExtractedFactsInputSchema.nullable().optional(),
  confidence: z.number().min(0).max(1).nullable().optional(),
  clientSessionId: z.string().trim().min(1).max(128).optional(),
  idempotencyKey: z.string().trim().min(1).max(128).optional(),
  reporterId: z.string().max(100).optional(),
  timestamp: z.string().datetime().optional(),
  createdAt: z.string().datetime().optional(),
}).superRefine((data, ctx) => {
  const mode = data.reportingMode || (
    data.source === "VOICE_SOS" ? "QUICK_SOS"
      : data.source === "VOICE_EYEWITNESS" ? "DETAILED_EYEWITNESS"
        : data.source === "TOLL_SENSOR" ? "SENSOR"
          : "LEGACY_TEXT"
  );

  // Pair validation: lat and lon must both be present or both null/omitted
  if ((data.lat == null) !== (data.lon == null)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "lat and lon must both be provided together", path: ["lat"] });
  }

  // Legacy & sensor/simulator reports require GPS coordinates and non-empty text
  if (mode === "LEGACY_TEXT" || mode === "SENSOR") {
    if (data.lat == null || data.lon == null) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "lat and lon are required for legacy and sensor reports", path: ["lat"] });
    }
    if (!data.text || data.text.length < 1) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "text is required", path: ["text"] });
    }
  } else if (mode === "DETAILED_EYEWITNESS") {
    const hasFacts = data.extractedFacts && Object.values(data.extractedFacts).some((v) => v != null && (!Array.isArray(v) || v.length > 0));
    const hasTranscript = !!(data.originalTranscript && data.originalTranscript.trim().length > 0);
    const hasText = !!(data.text && data.text.trim().length > 0);
    if (!hasTranscript && !hasText && !hasFacts) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "detailed eyewitness report needs transcript, text, or extractedFacts", path: ["originalTranscript"] });
    }
  }
  // QUICK_SOS permits null/empty text, null/empty transcript, and null lat/lon.
});

const ApproveSchema = z.object({
  operatorId: z.string().min(1).max(60),
  mode: z.enum(["FULL", "SOFT_WARNING"]).default("FULL"),
  edits: z.object({ warningText: z.string().max(300).optional(), safeSpeedKmph: z.number().min(5).max(120).optional() }).optional(),
});
const RejectSchema = z.object({ operatorId: z.string().min(1).max(60), reason: z.string().min(1).max(300), isPrank: z.boolean().default(false) });

function normalizeIncomingReport(body) {
  const reportingMode = body.reportingMode || (
    body.source === "VOICE_SOS" ? "QUICK_SOS"
      : body.source === "VOICE_EYEWITNESS" ? "DETAILED_EYEWITNESS"
        : body.source === "TOLL_SENSOR" ? "SENSOR"
          : "LEGACY_TEXT"
  );
  const reporterType = body.reporterType || (
    reportingMode === "QUICK_SOS" || body.source === "VOICE_SOS" ? "VICTIM"
      : body.source === "TOLL_SENSOR" ? "SENSOR"
        : body.source === "SIMULATOR" ? "SIMULATOR"
          : "EYEWITNESS"
  );
  const transcript = body.originalTranscript !== undefined ? body.originalTranscript : null;
  let canonicalText = (body.text && body.text.trim()) || (transcript && transcript.trim()) || "";
  if (!canonicalText && reportingMode === "QUICK_SOS") {
    canonicalText = "Quick Victim SOS triggered (minimal info)";
  } else if (!canonicalText && body.extractedFacts) {
    canonicalText = body.extractedFacts.whatHappened || "Structured eyewitness report submitted";
  }

  const { timestamp, createdAt, ...rest } = body;
  return {
    ...rest,
    text: canonicalText,
    originalTranscript: transcript,
    reportingMode,
    reporterType,
    lat: body.lat ?? null,
    lon: body.lon ?? null,
    kmMarker: body.kmMarker ?? null,
    direction: body.direction ?? null,
    createdAtOverride: createdAt || timestamp || null,
  };
}

// ---------- routes ----------
app.get("/health", (req, res) => res.json({ status: "ok", version: "1.0.0", storage: cfg.storage, ai: cfg.aiServiceUrl ? "remote+fallback" : "fallback-only" }));

// Intake: validate, deduplicate Idempotency-Key / clientSessionId atomically, save, enqueue, answer fast.
app.post("/reports", requireReportSubmitter, wrap(async (req, res) => {
  const body = ReportSchema.parse(req.body);
  if ((req.role === "voice" || req.role === "citizen") && (body.source === "SIMULATOR" || body.source === "TOLL_SENSOR")) {
    return res.status(403).json({ error: `${req.role} credentials cannot submit simulator or sensor reports` });
  }

  const headerIdem = req.get("Idempotency-Key")?.trim() || undefined;
  const bodyIdem = body.idempotencyKey?.trim() || undefined;
  if (headerIdem && bodyIdem && headerIdem !== bodyIdem) {
    return res.status(400).json({ error: "Idempotency-Key header and idempotencyKey body do not match" });
  }
  const effectiveIdem = headerIdem || bodyIdem;
  if (effectiveIdem && body.clientSessionId && effectiveIdem !== body.clientSessionId) {
    return res.status(400).json({ error: "idempotencyKey and clientSessionId must match when both are provided" });
  }

  const normalized = normalizeIncomingReport(body);
  const sessionKey = effectiveIdem || normalized.clientSessionId;
  if (req.role === "citizen") {
    normalized.reporterId = req.citizen.userId;
  }

  const now = new Date();
  const reportId = `RPT-${now.getTime().toString(36)}-${crypto.randomBytes(3).toString("hex")}`;

  if (sessionKey) {
    const claim = await repo.claimClientSession(sessionKey, reportId, now.getTime(), cfg.sessionDedupWindowMs);
    if (!claim.acquired) {
      const existing = await repo.getReport(claim.reportId);
      return res.status(200).json({
        reportId: claim.reportId,
        incidentId: existing?.incidentId ?? null,
        deduplicated: true,
      });
    }
  }

  try {
    let reporterFlagged = false;
    if (normalized.reporterId) {
      const f = await repo.getFlagged(normalized.reporterId);
      reporterFlagged = !!(f && f.legalReview);
    }
    const { createdAtOverride, idempotencyKey: _ik, ...rest } = normalized;
    await repo.putReport({
      reportId,
      ...rest,
      ...(sessionKey ? { clientSessionId: sessionKey } : {}),
      createdAt: createdAtOverride || now.toISOString(),
      receivedAt: now.toISOString(),
      incidentId: null,
      reporterFlagged,
    });
    await queue.enqueue(reportId);
    res.status(202).json({ reportId, incidentId: null, deduplicated: false });
  } catch (err) {
    if (sessionKey) {
      await repo.releaseClientSession(sessionKey, reportId).catch((e) => console.error("releaseClientSession failed", e));
    }
    throw err;
  }
}));

const CitizenNearbyQuerySchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  locationConsent: z.string().optional(),
});

app.get("/incidents", requireOperatorOrCitizen, wrap(async (req, res) => {
  if (req.role === "citizen") {
    if (req.query.locationConsent !== "true") {
      return res.status(400).json({ error: "explicit locationConsent=true is required to query nearby incidents" });
    }
    if (req.query.lat == null || req.query.lng == null || req.query.lat === "" || req.query.lng === "") {
      return res.status(400).json({ error: "lat and lng query parameters are required for citizen incident lookup" });
    }
    const { lat, lng } = CitizenNearbyQuerySchema.parse(req.query);
    const all = await repo.listIncidents();
    const radiusKm = cfg.citizenIncidentRadiusKm;
    const nearby = all
      .filter((i) => isCitizenVisibleIncident(i) && !i.locationUnknown && i.location?.lat != null && i.location?.lon != null)
      .map((i) => ({ inc: i, dist: haversineKm(lat, lng, i.location.lat, i.location.lon) }))
      .filter((x) => x.dist <= radiusKm)
      .sort((a, b) => a.dist - b.dist);
    return res.json(nearby.map((x) => serializeCitizenIncident(x.inc, x.dist)));
  }

  const list = await repo.listIncidents(req.query.status);
  list.sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""));
  res.json(list.map((i) => ({
    incidentId: i.incidentId,
    status: i.status,
    severity: i.severity,
    reportCount: i.reportCount,
    confidenceLevel: i.confidenceLevel,
    location: i.location,
    locationUnknown: !!i.locationUnknown,
    hasVictimSOS: !!i.hasVictimSOS,
    reporterBreakdown: i.reporterBreakdown || emptyBreakdown(),
    safeSpeedKmph: i.safeSpeedKmph,
    upstreamWarningZone: i.upstreamWarningZone,
    flaggedReporterPresent: !!i.flaggedReporterPresent,
    planReady: !!i.alertTexts,
    updatedAt: i.updatedAt,
  })));
}));

app.get("/incidents/:id", requireOperatorOrCitizen, wrap(async (req, res) => {
  const inc = await repo.getIncident(req.params.id);
  if (req.role === "citizen") {
    if (!inc || !isCitizenVisibleIncident(inc)) {
      return res.status(404).json({ error: "unknown incident" });
    }
    return res.json(serializeCitizenIncident(inc));
  }
  if (!inc) return res.status(404).json({ error: "unknown incident" });
  const reports = await Promise.all(inc.mergedReportIds.map((id) => repo.getReport(id)));
  res.json({
    ...inc,
    locationUnknown: !!inc.locationUnknown,
    hasVictimSOS: !!inc.hasVictimSOS,
    reporterBreakdown: inc.reporterBreakdown || emptyBreakdown(),
    reports: reports.filter(Boolean),
  });
}));

// Approve = the human-in-the-loop gate. The DB condition makes it idempotent.
app.post("/incidents/:id/approve", requireOperator, wrap(async (req, res) => {
  const { operatorId, mode, edits } = ApproveSchema.parse(req.body);
  const inc = await repo.getIncident(req.params.id);
  if (!inc) return res.status(404).json({ error: "unknown incident" });
  if (!inc.alertTexts) return res.status(409).json({ error: "plan not ready yet, try again in a few seconds" });
  if (inc.confidenceLevel === "LOW" && mode === "FULL") {
    return res.status(400).json({ error: "LOW CONFIDENCE: only SOFT_WARNING is allowed" });
  }
  const candidateUnits = mode === "FULL" ? [inc.proposedUnits?.ambulance?.unitId, inc.proposedUnits?.police?.unitId].filter(Boolean) : [];
  if (inc.locationUnknown && mode === "FULL" && candidateUnits.length === 0) {
    return res.status(400).json({ error: "LOCATION_UNKNOWN: verify incident location or use SOFT_WARNING" });
  }

  try {
    await repo.approveIncident(inc.incidentId, { operatorId, mode });
  } catch (e) {
    if (e instanceof ConflictError) {
      const cur = await repo.getIncident(inc.incidentId);
      return res.status(409).json({ error: `already ${cur.status}`, alertsSent: false });
    }
    throw e;
  }
  await appendAudit(inc.incidentId, { actorType: "DISPATCHER", actorId: operatorId, action: "OPERATOR_APPROVED", payloadSummary: `mode=${mode}` });

  // Reserve units atomically BEFORE sending dispatch alerts so concurrent incidents cannot double-book.
  let dispatchedUnits = [];
  let unitConflicts = [];
  if (candidateUnits.length) {
    const resv = await repo.reserveResponders(candidateUnits, inc.incidentId);
    dispatchedUnits = resv.reserved;
    unitConflicts = resv.conflicts;
  }

  // apply operator edits to the texts safely (including unlocated incidents)
  const t = { ...inc.alertTexts };
  if (edits?.safeSpeedKmph && inc.safeSpeedKmph != null && edits.safeSpeedKmph !== inc.safeSpeedKmph) {
    for (const k of Object.keys(t)) {
      if (typeof t[k] === "string") t[k] = t[k].replace(`${inc.safeSpeedKmph} km/h`, `${edits.safeSpeedKmph} km/h`);
    }
  }
  if (edits?.warningText) { t.toll = edits.warningText; t.softWarning = edits.warningText; }

  const subject = `NightWatch ${inc.incidentId}`;
  const messages = mode === "SOFT_WARNING"
    ? [{ topic: "toll", message: t.softWarning, subject }]
    : [{ topic: "toll", message: t.toll, subject }, { topic: "ambulance", message: t.ambulance, subject }, { topic: "police", message: t.police, subject }];
  const alertResults = await alerts.sendAll(messages);
  const failed = alertResults.filter((r) => !r.ok);

  await repo.recordDispatch(inc.incidentId, { alertResults, dispatchedUnits });

  const dispatchedNotifications = await notificationService.dispatchIncidentNotifications(inc, {
    mode,
    editedTexts: t,
    alertResults,
  });

  const conflictNote = unitConflicts.length ? ` unitConflicts=${unitConflicts.join(",")}` : "";
  const last = await appendAudit(inc.incidentId, {
    actorType: "SYSTEM", actorId: "sns-publisher",
    action: failed.length ? "ALERT_FAILED" : "ALERT_SENT",
    payloadSummary: `${alertResults.length - failed.length}/${alertResults.length} sent: ${alertResults.map((r) => `${r.topic}:${r.ok ? "ok" : "FAIL"}`).join(",")}${conflictNote}`,
  });
  await anchor.put(inc.incidentId, { seq: last.seq, entryHash: last.entryHash }).catch((e) => console.error("anchor failed", e));

  res.status(failed.length ? 502 : 200).json({
    status: "DISPATCHED",
    mode,
    dispatchedUnits,
    ...(unitConflicts.length ? { unitConflicts } : {}),
    alertResults,
    notificationCount: dispatchedNotifications.length,
    ...(failed.length ? { error: "some alerts failed; use POST /incidents/:id/resend-alerts" } : {}),
  });
}));

// Re-send only the topics that failed. Safe to call repeatedly.
app.post("/incidents/:id/resend-alerts", requireOperator, wrap(async (req, res) => {
  const { operatorId } = z.object({ operatorId: z.string().min(1) }).parse(req.body);
  const inc = await repo.getIncident(req.params.id);
  if (!inc) return res.status(404).json({ error: "unknown incident" });
  if (inc.status === "PENDING_APPROVAL" || !inc.alertResults) return res.status(409).json({ error: "nothing was dispatched yet" });
  const failedTopics = inc.alertResults.filter((r) => !r.ok).map((r) => r.topic);
  if (!failedTopics.length) return res.json({ resent: [], message: "no failed alerts" });
  const subject = `NightWatch ${inc.incidentId}`;
  const msgs = failedTopics.map((topic) => ({ topic, message: inc.alertTexts[topic === "toll" && inc.approvalMode === "SOFT_WARNING" ? "softWarning" : topic], subject }));
  const results = await alerts.sendAll(msgs);
  const merged = inc.alertResults.map((r) => results.find((n) => n.topic === r.topic) || r);
  await repo.recordDispatch(inc.incidentId, { alertResults: merged, dispatchedUnits: inc.dispatchedUnits });
  const last = await appendAudit(inc.incidentId, { actorType: "DISPATCHER", actorId: operatorId, action: results.every((r) => r.ok) ? "ALERT_SENT" : "ALERT_FAILED", payloadSummary: `resend: ${results.map((r) => `${r.topic}:${r.ok ? "ok" : "FAIL"}`).join(",")}` });
  await anchor.put(inc.incidentId, { seq: last.seq, entryHash: last.entryHash }).catch((e) => console.error("anchor failed", e));
  res.status(results.every((r) => r.ok) ? 200 : 502).json({ resent: results });
}));

app.post("/incidents/:id/reject", requireOperator, wrap(async (req, res) => {
  const { operatorId, reason, isPrank } = RejectSchema.parse(req.body);
  const inc = await repo.getIncident(req.params.id);
  if (!inc) return res.status(404).json({ error: "unknown incident" });
  try {
    await repo.rejectIncident(inc.incidentId, { operatorId, reason });
  } catch (e) {
    if (e instanceof ConflictError) return res.status(409).json({ error: "incident is no longer pending approval" });
    throw e;
  }
  const last = await appendAudit(inc.incidentId, { actorType: "DISPATCHER", actorId: operatorId, action: "OPERATOR_REJECTED", reasoning: reason, payloadSummary: isPrank ? "flagged as PRANK" : "false alarm" });
  await anchor.put(inc.incidentId, { seq: last.seq, entryHash: last.entryHash }).catch((e) => console.error("anchor failed", e));
  const flaggedReporters = [];
  if (isPrank) {
    for (const rid of inc.reporters || []) {
      const rec = (await repo.getFlagged(rid)) || { reporterId: rid, prankCount: 0, incidents: [] };
      rec.prankCount += 1;
      rec.incidents.push(inc.incidentId);
      rec.legalReview = rec.prankCount >= 2; // a human + legal team decide; nothing happens automatically
      rec.lastFlaggedAt = new Date().toISOString();
      await repo.putFlagged(rec);
      flaggedReporters.push(rid);
    }
  }
  res.json({ status: "FALSE_ALARM", flaggedReporters });
}));

const NEXT = { EN_ROUTE: ["DISPATCHED"], RESOLVED: ["DISPATCHED", "EN_ROUTE"] };
app.patch("/incidents/:id/status", requireOperator, wrap(async (req, res) => {
  const { status, unitId } = z.object({ status: z.enum(["EN_ROUTE", "RESOLVED"]), unitId: z.string().optional() }).parse(req.body);
  const inc = await repo.getIncident(req.params.id);
  if (!inc) return res.status(404).json({ error: "unknown incident" });
  let updated;
  try {
    updated = await repo.transitionStatus(inc.incidentId, NEXT[status], status);
  } catch (e) {
    if (e instanceof ConflictError) return res.status(409).json({ error: `cannot move ${inc.status} -> ${status}` });
    throw e;
  }
  await appendAudit(inc.incidentId, { actorType: "SYSTEM", actorId: unitId || "responder", action: "STATUS_CHANGED", payloadSummary: `${inc.status} -> ${status}` });
  if (status === "RESOLVED" && inc.dispatchedUnits?.length) await repo.releaseResponders(inc.dispatchedUnits, inc.incidentId);
  res.json(updated);
}));

app.get("/incidents/:id/audit", requireOperator, wrap(async (req, res) => {
  if (!(await repo.getIncident(req.params.id))) return res.status(404).json({ error: "unknown incident" });
  res.json(await repo.listAudit(req.params.id));
}));
app.get("/incidents/:id/audit/verify", requireOperator, wrap(async (req, res) => {
  if (!(await repo.getIncident(req.params.id))) return res.status(404).json({ error: "unknown incident" });
  res.json(await verifyChain(req.params.id));
}));

app.get("/responders", requireOperator, wrap(async (req, res) => res.json(await repo.listResponders())));
app.get("/fog", requireOperator, wrap(async (req, res) => res.json(await repo.listFog())));
app.post("/fog", requireOperator, wrap(async (req, res) => {
  const { segmentId, visibilityMeters } = z.object({ segmentId: z.string(), visibilityMeters: z.number().positive().max(10000) }).parse(req.body);
  try { res.json(await repo.setFog(segmentId, visibilityMeters)); }
  catch (e) { if (e instanceof NotFoundError) return res.status(404).json({ error: e.message }); throw e; }
}));
app.get("/flagged", requireOperator, wrap(async (req, res) => res.json(await repo.listFlagged())));

app.use((req, res) => res.status(404).json({ error: "not found" }));
app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  if (err instanceof AuthError) return res.status(err.status).json({ error: err.message });
  if (err instanceof z.ZodError) return res.status(400).json({ error: "invalid input", details: err.issues });
  if (err.type === "entity.parse.failed") return res.status(400).json({ error: "invalid JSON" });
  if (err.type === "entity.too.large") return res.status(413).json({ error: "payload too large" });
  if (err instanceof ConflictError) return res.status(409).json({ error: err.message });
  console.error(err);
  res.status(500).json({ error: "internal error" });
});

module.exports = app;
