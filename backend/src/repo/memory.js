// In-memory driver. Same interface and same conflict rules as dynamo.js.
const { ConflictError, NotFoundError } = require("../errors");
const seedData = require("../seed-data");

const clone = (o) => (o == null ? o : structuredClone(o));
const OPEN = ["PENDING_APPROVAL", "DISPATCHED", "EN_ROUTE"];
let S;

function reset() {
  S = { reports: new Map(), incidents: new Map(), responders: new Map(), fog: new Map(), audit: new Map(), flagged: new Map(), counter: 100 };
  seedData.responders.forEach((r) => S.responders.set(r.unitId, { ...r }));
  seedData.fog.forEach((f) => S.fog.set(f.segmentId, { ...f, updatedAt: new Date().toISOString() }));
}
reset();

const mutate = (id, fn) => {
  const cur = S.incidents.get(id);
  if (!cur) throw new NotFoundError("unknown incident");
  const next = fn(clone(cur));
  next.version = cur.version + 1;
  next.updatedAt = new Date().toISOString();
  S.incidents.set(id, next);
  return clone(next);
};

module.exports = {
  reset,
  // reports
  async putReport(r) { S.reports.set(r.reportId, clone(r)); },
  async getReport(id) { return clone(S.reports.get(id)); },
  async setReportIncident(id, incidentId) { const r = S.reports.get(id); if (r) r.incidentId = incidentId; },
  async recentReports(sinceMs) {
    return [...S.reports.values()].filter((r) => new Date(r.receivedAt).getTime() >= sinceMs).map(clone);
  },
  // incidents
  async getIncident(id) { return clone(S.incidents.get(id)); },
  async saveIncident(inc, expectedVersion) {
    const cur = S.incidents.get(inc.incidentId);
    if (expectedVersion == null) { if (cur) throw new ConflictError("incident exists"); }
    else if (!cur || cur.version !== expectedVersion) throw new ConflictError("version conflict");
    const next = { ...clone(inc), version: (expectedVersion ?? 0) + 1 };
    S.incidents.set(next.incidentId, next);
    return clone(next);
  },
  async listIncidents(status) {
    return [...S.incidents.values()].filter((i) => !status || i.status === status).map(clone);
  },
  async openIncidents() { return [...S.incidents.values()].filter((i) => OPEN.includes(i.status)).map(clone); },
  async approveIncident(id, { operatorId, mode }) {
    const cur = S.incidents.get(id);
    if (!cur || cur.status !== "PENDING_APPROVAL") throw new ConflictError("not pending");
    return mutate(id, (i) => Object.assign(i, { status: "DISPATCHED", approvedBy: operatorId, approvedAt: new Date().toISOString(), approvalMode: mode }));
  },
  async rejectIncident(id, { operatorId, reason }) {
    const cur = S.incidents.get(id);
    if (!cur || cur.status !== "PENDING_APPROVAL") throw new ConflictError("not pending");
    return mutate(id, (i) => Object.assign(i, { status: "FALSE_ALARM", rejectedBy: operatorId, rejectReason: reason }));
  },
  async transitionStatus(id, fromList, to) {
    const cur = S.incidents.get(id);
    if (!cur || !fromList.includes(cur.status)) throw new ConflictError("bad transition");
    return mutate(id, (i) => Object.assign(i, { status: to }));
  },
  async recordDispatch(id, { alertResults, dispatchedUnits }) {
    return mutate(id, (i) => Object.assign(i, { alertResults, dispatchedUnits }));
  },
  async nextIncidentNumber() { return ++S.counter; },
  // audit ledger (SK = zero-padded seq, so a duplicate seq always collides)
  async lastAudit(id) { const c = S.audit.get(id) || []; return clone(c[c.length - 1]); },
  async putAudit(e) {
    const c = S.audit.get(e.incidentId) || [];
    if (c.some((x) => x.seq === e.seq)) throw new ConflictError("audit seq exists");
    c.push(clone(e)); S.audit.set(e.incidentId, c);
  },
  async listAudit(id) { return clone((S.audit.get(id) || []).sort((a, b) => a.seq - b.seq)) || []; },
  // responders + fog
  async listResponders() { return [...S.responders.values()].map(clone); },
  async putResponder(r) { S.responders.set(r.unitId, clone(r)); },
  async setResponderStatus(unitIds, status) { unitIds.forEach((u) => { const r = S.responders.get(u); if (r) r.status = status; }); },
  async listFog() { return [...S.fog.values()].map(clone); },
  async putFog(f) { S.fog.set(f.segmentId, clone(f)); },
  async setFog(segmentId, visibilityMeters) {
    const f = S.fog.get(segmentId);
    if (!f) throw new NotFoundError("unknown segment");
    Object.assign(f, { visibilityMeters, updatedAt: new Date().toISOString() });
    return clone(f);
  },
  // prank flags
  async getFlagged(id) { return clone(S.flagged.get(id)); },
  async putFlagged(rec) { S.flagged.set(rec.reporterId, clone(rec)); },
  async listFlagged() { return [...S.flagged.values()].map(clone); },
  // test-only
  _debug: {
    tamperAudit(id, seq, payloadSummary) { const e = (S.audit.get(id) || []).find((x) => x.seq === seq); if (e) e.payloadSummary = payloadSummary; return !!e; },
    truncateAudit(id) { (S.audit.get(id) || []).pop(); },
  },
};
