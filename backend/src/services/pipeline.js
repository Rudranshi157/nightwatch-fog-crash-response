// The orchestration: report -> cluster -> incident -> plan -> PENDING_APPROVAL.
// Runs inside the SQS worker (one FIFO message group), so reports are handled one at a time,
// and every incident write is also protected by a version check.
const repo = require("../repo");
const cfg = require("../config");
const ai = require("./ai");
const { appendAudit } = require("./audit");
const { ConflictError } = require("../errors");

const AI = { actorType: "AI_AGENT" };
const SYS = { actorType: "SYSTEM", actorId: "worker" };
const uniq = (a) => [...new Set(a)];

const publicReport = (r) => ({
  reportId: r.reportId, text: r.text, lat: r.lat, lon: r.lon, kmMarker: r.kmMarker, direction: r.direction,
  source: r.source, createdAt: r.createdAt,
});
const incidentSummary = (i) => ({
  incidentId: i.incidentId, location: i.location, reportCount: i.reportCount, extractedFacts: i.extractedFacts,
  sources: i.sources, updatedAt: i.lastReportAt, summary: i.summary,
});

function fogAt(fog, km) {
  const seg = fog.find((s) => km >= s.kmStart && km <= s.kmEnd);
  return seg ? seg.visibilityMeters : 200;
}

async function createIncident(report, c, fallback) {
  const incidentId = `INC-2026-${await repo.nextIncidentNumber()}`;
  const now = new Date().toISOString();
  const inc = {
    incidentId, status: "PENDING_APPROVAL", location: c.center,
    reportCount: 1, mergedReportIds: [report.reportId], sources: [report.source],
    reporters: report.reporterId ? [report.reporterId] : [],
    flaggedReporterPresent: !!report.reporterFlagged,
    extractedFacts: c.extractedFacts, confidenceScore: c.confidence, confidenceLevel: c.confidenceLevel,
    severity: c.severityHint, summary: c.summary, aiReasoning: c.reasoning,
    usedLLM: c.usedLLM, aiFallback: fallback,
    dispatchedUnits: [], createdAt: now, updatedAt: now, lastReportAt: now,
  };
  await repo.saveIncident(inc, null);
  await appendAudit(incidentId, { ...SYS, action: "REPORT_RECEIVED", payloadSummary: `${report.reportId} ${report.source}: ${report.text.slice(0, 80)}` });
  await appendAudit(incidentId, {
    ...AI, actorId: c.usedLLM ? "cluster-llm" : "cluster-rules",
    action: c.decision === "NOISE" ? "NOISE_ISOLATED" : "CLUSTER_CREATED",
    reasoning: c.reasoning, payloadSummary: `${report.reportId} started ${incidentId}`,
  });
  return incidentId;
}

async function mergeInto(incidentId, report, c, fallback) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const inc = await repo.getIncident(incidentId);
    if (inc.mergedReportIds.includes(report.reportId)) return incidentId; // redelivered message
    const now = new Date().toISOString();
    const next = {
      ...inc,
      mergedReportIds: [...inc.mergedReportIds, report.reportId],
      reportCount: inc.mergedReportIds.length + 1,
      sources: [...inc.sources, report.source],
      reporters: uniq([...(inc.reporters || []), ...(report.reporterId ? [report.reporterId] : [])]),
      flaggedReporterPresent: inc.flaggedReporterPresent || !!report.reporterFlagged,
      extractedFacts: c.extractedFacts, confidenceScore: c.confidence, confidenceLevel: c.confidenceLevel,
      summary: c.summary, aiReasoning: c.reasoning,
      usedLLM: inc.usedLLM || c.usedLLM, aiFallback: inc.aiFallback || fallback,
      updatedAt: now, lastReportAt: now,
    };
    if (inc.status === "PENDING_APPROVAL") next.severity = c.severityHint;
    try {
      // TODO(INTEGRATE): run the 8-reports-to-1-incident scenario end to end once B and C are deployed.
      await repo.saveIncident(next, inc.version);
      await appendAudit(incidentId, { ...SYS, action: "REPORT_RECEIVED", payloadSummary: `${report.reportId} ${report.source}: ${report.text.slice(0, 80)}` });
      await appendAudit(incidentId, {
        ...AI, actorId: c.usedLLM ? "cluster-llm" : "cluster-rules", action: "CLUSTER_MERGED",
        reasoning: c.reasoning, payloadSummary: `${report.reportId} merged, count=${next.reportCount}`,
      });
      return incidentId;
    } catch (e) {
      if (!(e instanceof ConflictError)) throw e; // someone else changed it (e.g. approve): reload and retry
    }
  }
  throw new Error(`could not merge into ${incidentId}: too many conflicts`);
}

// Returns the incidentId the report ended up in.
async function processReport(reportId) {
  const report = await repo.getReport(reportId);
  if (!report) return null;
  if (report.incidentId) return report.incidentId; // already processed (SQS redelivery)

  const since = Date.now() - cfg.windowMs;
  const [recent, open, responders] = await Promise.all([repo.recentReports(since), repo.openIncidents(), repo.listResponders()]);
  const inWindow = open.filter((i) => new Date(i.lastReportAt || i.updatedAt).getTime() >= since);

  const { result: c, fallback } = await ai.cluster({
    newReport: publicReport(report),
    candidateReports: recent.filter((r) => r.reportId !== reportId).map(publicReport),
    existingIncidents: inWindow.map(incidentSummary),
  }, responders);

  const target = c.decision === "MERGE" && inWindow.find((i) => i.incidentId === c.incidentId); // ignore invented ids
  const incidentId = target ? await mergeInto(target.incidentId, report, c, fallback) : await createIncident(report, c, fallback);
  await repo.setReportIncident(reportId, incidentId);
  return incidentId;
}

async function planIncident(incidentId) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const inc = await repo.getIncident(incidentId);
    if (!inc || inc.status !== "PENDING_APPROVAL") return; // never rewrite a plan that is already dispatched
    const [responders, fog] = await Promise.all([repo.listResponders(), repo.listFog()]);
    const vis = fogAt(fog, inc.location.kmMarker);
    const { result: p, fallback } = await ai.plan({
      incident: {
        incidentId: inc.incidentId, location: inc.location, reportCount: inc.reportCount,
        extractedFacts: inc.extractedFacts, severity: inc.severity,
      },
      fogVisibilityMeters: vis,
      direction: inc.location.direction || "UP",
      responders,
    });
    const soft = p.alertTexts.softWarning || `Fog accident reported ahead near KM ${inc.location.kmMarker}. Slow down to ${p.safeSpeedKmph} km/h.`;
    const next = {
      ...inc,
      fogVisibilityMeters: vis, safeSpeedKmph: p.safeSpeedKmph, upstreamWarningZone: p.upstreamWarningZone,
      severity: p.severity, proposedUnits: { ambulance: p.ambulance || null, police: p.police || null },
      alertTexts: { ...p.alertTexts, softWarning: soft }, planReasoning: p.reasoning,
      aiFallback: inc.aiFallback || fallback, updatedAt: new Date().toISOString(),
    };
    try {
      // TODO(INTEGRATE): run the 8-reports-to-1-incident scenario end to end once B and C are deployed.
      await repo.saveIncident(next, inc.version);
      await appendAudit(incidentId, {
        ...AI, actorId: fallback ? "plan-rules" : "plan-service", action: "PLAN_GENERATED",
        reasoning: p.reasoning, payloadSummary: `severity=${p.severity} speed=${p.safeSpeedKmph} zone=${p.upstreamWarningZone.startKm}-${p.upstreamWarningZone.endKm}`,
      });
      return;
    } catch (e) {
      if (!(e instanceof ConflictError)) throw e;
    }
  }
}

// Process a batch in order. Plans each touched incident ONCE at the end (this is the debounce:
// 10 reports in a burst cause 1 /plan call per incident, not 10).
async function processBatch(reportIds) {
  const touched = new Set();
  let failedFrom = null;
  for (let i = 0; i < reportIds.length; i++) {
    try {
      const id = await processReport(reportIds[i]);
      if (id) touched.add(id);
    } catch (e) {
      console.error("processReport failed", reportIds[i], e);
      failedFrom = i;
      break; // FIFO: stop here so later reports are retried after this one
    }
  }
  for (const id of touched) {
    try { await planIncident(id); } catch (e) { console.error("planIncident failed", id, e); }
  }
  return { failedFrom, touched: [...touched] };
}

module.exports = { processReport, planIncident, processBatch };
