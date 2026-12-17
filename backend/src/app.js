const express = require("express");
const crypto = require("crypto");
const { z } = require("zod");
const cfg = require("./config");
const repo = require("./repo");
const queue = require("./queue");
const alerts = require("./services/alerts");
const anchor = require("./services/anchor");
const { appendAudit, verifyChain } = require("./services/audit");
const { ConflictError, NotFoundError } = require("./errors");

const app = express();
app.use(express.json({ limit: "100kb" }));

// ---------- CORS (for the Amplify dashboard) ----------
app.use((req, res, next) => {
  res.set({
    "Access-Control-Allow-Origin": cfg.corsOrigin,
    "Access-Control-Allow-Headers": "Content-Type,x-api-key",
    "Access-Control-Allow-Methods": "GET,POST,PATCH,OPTIONS",
  });
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

// ---------- auth: API Gateway enforces keys + throttling; this decides the role ----------
const roleOf = (key) => (key === cfg.operatorKey ? "operator" : key === cfg.simulatorKey ? "simulator" : null);
const requireRole = (...roles) => (req, res, next) => {
  const role = roleOf(req.get("x-api-key"));
  if (!role) return res.status(401).json({ error: "missing or invalid API key" });
  if (!roles.includes(role)) return res.status(403).json({ error: `role ${role} is not allowed here` });
  req.role = role;
  next();
};
const operator = requireRole("operator");
const anyKey = requireRole("operator", "simulator");
const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);

// ---------- schemas ----------
const ReportSchema = z.object({
  text: z.string().trim().min(1).max(1000),
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
  kmMarker: z.number().min(0).max(5000).optional(),
  direction: z.enum(["UP", "DOWN"]).optional(),
  source: z.enum(["CALLER", "APP", "TOLL_SENSOR", "SIMULATOR", "VOICE"]),
  reporterId: z.string().max(100).optional(),
  timestamp: z.string().datetime().optional(),
});
const ApproveSchema = z.object({
  operatorId: z.string().min(1).max(60),
  mode: z.enum(["FULL", "SOFT_WARNING"]).default("FULL"),
  edits: z.object({ warningText: z.string().max(300).optional(), safeSpeedKmph: z.number().min(5).max(120).optional() }).optional(),
});
const RejectSchema = z.object({ operatorId: z.string().min(1).max(60), reason: z.string().min(1).max(300), isPrank: z.boolean().default(false) });

// ---------- routes ----------
app.get("/health", (req, res) => res.json({ status: "ok", version: "1.0.0", storage: cfg.storage, ai: cfg.aiServiceUrl ? "remote+fallback" : "fallback-only" }));

// Intake: validate, save, enqueue, answer fast. Clustering happens in the worker.
app.post("/reports", anyKey, wrap(async (req, res) => {
  const body = ReportSchema.parse(req.body);
  const now = new Date();
  const reportId = `RPT-${now.getTime().toString(36)}-${crypto.randomBytes(3).toString("hex")}`;
  let reporterFlagged = false;
  if (body.reporterId) {
    const f = await repo.getFlagged(body.reporterId);
    reporterFlagged = !!(f && f.legalReview);
  }
  const { timestamp, ...rest } = body;
  await repo.putReport({ reportId, ...rest, createdAt: timestamp || now.toISOString(), receivedAt: now.toISOString(), incidentId: null, reporterFlagged });
  await queue.enqueue(reportId);
  res.status(202).json({ reportId });
}));

app.get("/incidents", operator, wrap(async (req, res) => {
  const list = await repo.listIncidents(req.query.status);
  list.sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""));
  res.json(list.map((i) => ({
    incidentId: i.incidentId, status: i.status, severity: i.severity, reportCount: i.reportCount,
    confidenceLevel: i.confidenceLevel, location: i.location, safeSpeedKmph: i.safeSpeedKmph,
    upstreamWarningZone: i.upstreamWarningZone, flaggedReporterPresent: !!i.flaggedReporterPresent,
    planReady: !!i.alertTexts, updatedAt: i.updatedAt,
  })));
}));

app.get("/incidents/:id", operator, wrap(async (req, res) => {
  const inc = await repo.getIncident(req.params.id);
  if (!inc) return res.status(404).json({ error: "unknown incident" });
  const reports = await Promise.all(inc.mergedReportIds.map((id) => repo.getReport(id)));
  res.json({ ...inc, reports: reports.filter(Boolean) });
}));

// Approve = the human-in-the-loop gate. The DB condition makes it idempotent.
app.post("/incidents/:id/approve", operator, wrap(async (req, res) => {
  const { operatorId, mode, edits } = ApproveSchema.parse(req.body);
  const inc = await repo.getIncident(req.params.id);
  if (!inc) return res.status(404).json({ error: "unknown incident" });
  if (!inc.alertTexts) return res.status(409).json({ error: "plan not ready yet, try again in a few seconds" });
  if (inc.confidenceLevel === "LOW" && mode === "FULL") {
    return res.status(400).json({ error: "LOW CONFIDENCE: only SOFT_WARNING is allowed" });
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

  // apply operator edits to the texts
  const t = { ...inc.alertTexts };
  if (edits?.safeSpeedKmph && edits.safeSpeedKmph !== inc.safeSpeedKmph) {
    for (const k of Object.keys(t)) t[k] = t[k].replace(`${inc.safeSpeedKmph} km/h`, `${edits.safeSpeedKmph} km/h`);
  }
  if (edits?.warningText) { t.toll = edits.warningText; t.softWarning = edits.warningText; }

  const subject = `NightWatch ${inc.incidentId}`;
  const messages = mode === "SOFT_WARNING"
    ? [{ topic: "toll", message: t.softWarning, subject }]
    : [{ topic: "toll", message: t.toll, subject }, { topic: "ambulance", message: t.ambulance, subject }, { topic: "police", message: t.police, subject }];
  const alertResults = await alerts.sendAll(messages);
  const failed = alertResults.filter((r) => !r.ok);

  const dispatchedUnits = mode === "FULL" ? [inc.proposedUnits?.ambulance?.unitId, inc.proposedUnits?.police?.unitId].filter(Boolean) : [];
  await repo.recordDispatch(inc.incidentId, { alertResults, dispatchedUnits });
  if (dispatchedUnits.length) await repo.setResponderStatus(dispatchedUnits, "EN_ROUTE");

  const last = await appendAudit(inc.incidentId, {
    actorType: "SYSTEM", actorId: "sns-publisher",
    action: failed.length ? "ALERT_FAILED" : "ALERT_SENT",
    payloadSummary: `${alertResults.length - failed.length}/${alertResults.length} sent: ${alertResults.map((r) => `${r.topic}:${r.ok ? "ok" : "FAIL"}`).join(",")}`,
  });
  await anchor.put(inc.incidentId, { seq: last.seq, entryHash: last.entryHash }).catch((e) => console.error("anchor failed", e));

  res.status(failed.length ? 502 : 200).json({ status: "DISPATCHED", mode, alertResults, ...(failed.length ? { error: "some alerts failed; use POST /incidents/:id/resend-alerts" } : {}) });
}));

// Re-send only the topics that failed. Safe to call repeatedly.
app.post("/incidents/:id/resend-alerts", operator, wrap(async (req, res) => {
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
  await appendAudit(inc.incidentId, { actorType: "DISPATCHER", actorId: operatorId, action: results.every((r) => r.ok) ? "ALERT_SENT" : "ALERT_FAILED", payloadSummary: `resend: ${results.map((r) => `${r.topic}:${r.ok ? "ok" : "FAIL"}`).join(",")}` });
  res.json({ resent: results });
}));

app.post("/incidents/:id/reject", operator, wrap(async (req, res) => {
  const { operatorId, reason, isPrank } = RejectSchema.parse(req.body);
  const inc = await repo.getIncident(req.params.id);
  if (!inc) return res.status(404).json({ error: "unknown incident" });
  try {
    await repo.rejectIncident(inc.incidentId, { operatorId, reason });
  } catch (e) {
    if (e instanceof ConflictError) return res.status(409).json({ error: "incident is no longer pending approval" });
    throw e;
  }
  await appendAudit(inc.incidentId, { actorType: "DISPATCHER", actorId: operatorId, action: "OPERATOR_REJECTED", reasoning: reason, payloadSummary: isPrank ? "flagged as PRANK" : "false alarm" });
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
app.patch("/incidents/:id/status", operator, wrap(async (req, res) => {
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
  if (status === "RESOLVED" && inc.dispatchedUnits?.length) await repo.setResponderStatus(inc.dispatchedUnits, "AVAILABLE");
  res.json(updated);
}));

app.get("/incidents/:id/audit", operator, wrap(async (req, res) => {
  if (!(await repo.getIncident(req.params.id))) return res.status(404).json({ error: "unknown incident" });
  res.json(await repo.listAudit(req.params.id));
}));
app.get("/incidents/:id/audit/verify", operator, wrap(async (req, res) => {
  if (!(await repo.getIncident(req.params.id))) return res.status(404).json({ error: "unknown incident" });
  res.json(await verifyChain(req.params.id));
}));

app.get("/responders", operator, wrap(async (req, res) => res.json(await repo.listResponders())));
app.get("/fog", operator, wrap(async (req, res) => res.json(await repo.listFog())));
app.post("/fog", operator, wrap(async (req, res) => {
  const { segmentId, visibilityMeters } = z.object({ segmentId: z.string(), visibilityMeters: z.number().positive().max(10000) }).parse(req.body);
  try { res.json(await repo.setFog(segmentId, visibilityMeters)); }
  catch (e) { if (e instanceof NotFoundError) return res.status(404).json({ error: e.message }); throw e; }
}));
app.get("/flagged", operator, wrap(async (req, res) => res.json(await repo.listFlagged())));

app.use((req, res) => res.status(404).json({ error: "not found" }));
app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  if (err instanceof z.ZodError) return res.status(400).json({ error: "invalid input", details: err.issues });
  if (err.type === "entity.parse.failed") return res.status(400).json({ error: "invalid JSON" });
  if (err instanceof ConflictError) return res.status(409).json({ error: err.message });
  console.error(err);
  res.status(500).json({ error: "internal error" });
});

module.exports = app;
