// In-memory driver. Same interface and same conflict rules as dynamo.js.
const { ConflictError, NotFoundError } = require("../errors");
const seedData = require("../seed-data");

const clone = (o) => (o == null ? o : structuredClone(o));
const OPEN = ["PENDING_APPROVAL", "DISPATCHED", "EN_ROUTE"];
let S;

function reset() {
  S = {
    reports: new Map(),
    incidents: new Map(),
    responders: new Map(),
    fog: new Map(),
    audit: new Map(),
    flagged: new Map(),
    sessions: new Map(),
    otps: new Map(),
    authSessions: new Map(),
    devices: new Map(),
    deviceLocations: new Map(),
    notifications: new Map(),
    rateLimits: new Map(),
    counter: 100,
  };
  seedData.responders.forEach((r) => S.responders.set(r.unitId, { ...r }));
  seedData.fog.forEach((f) => S.fog.set(f.segmentId, { ...f, updatedAt: new Date().toISOString() }));
  const now = new Date().toISOString();
  (seedData.simulatedCitizens || []).forEach((c) => {
    S.devices.set(c.deviceId, {
      deviceId: c.deviceId,
      ownerUserId: c.ownerUserId,
      label: c.label,
      fcmToken: `sim-fcm-${c.deviceId.toLowerCase()}`,
      tokenHash: `sim-hash-${c.deviceId.toLowerCase()}`,
      platform: c.platform,
      appVersion: c.appVersion,
      pushAlertsEnabled: c.pushAlertsEnabled,
      smsAlertsEnabled: c.smsAlertsEnabled,
      simulated: true,
      createdAt: now,
      updatedAt: now,
    });
    S.deviceLocations.set(c.ownerUserId, {
      ownerUserId: c.ownerUserId,
      latitude: c.location.latitude,
      longitude: c.location.longitude,
      accuracyMeters: c.location.accuracyMeters,
      consent: c.location.consent,
      simulated: true,
      capturedAtIso: now,
    });
  });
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
  async claimClientSession(clientSessionId, reportId, nowMs = Date.now(), ttlMs = 5 * 60 * 1000) {
    const existing = S.sessions.get(clientSessionId);
    if (existing && existing.expiresAtMs > nowMs) {
      return { acquired: false, reportId: existing.reportId };
    }
    S.sessions.set(clientSessionId, { reportId, expiresAtMs: nowMs + ttlMs });
    return { acquired: true, reportId };
  },
  async releaseClientSession(clientSessionId, reportId) {
    const existing = S.sessions.get(clientSessionId);
    if (existing && existing.reportId === reportId) S.sessions.delete(clientSessionId);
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
  async reserveResponders(unitIds, incidentId) {
    const reserved = [], conflicts = [];
    for (const u of [...new Set(unitIds)]) {
      const r = S.responders.get(u);
      if (r && r.status === "AVAILABLE") {
        r.status = "EN_ROUTE";
        r.assignedIncidentId = incidentId;
        reserved.push(u);
      } else {
        conflicts.push(u);
      }
    }
    return { reserved, conflicts };
  },
  async releaseResponders(unitIds, incidentId) {
    for (const u of [...new Set(unitIds)]) {
      const r = S.responders.get(u);
      if (r && (!r.assignedIncidentId || r.assignedIncidentId === incidentId)) {
        r.status = "AVAILABLE";
        delete r.assignedIncidentId;
      }
    }
  },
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

  // citizen OTPs
  async getOtp(phoneNumber) { return clone(S.otps.get(phoneNumber) || null); },
  async putOtp(rec) { S.otps.set(rec.phoneNumber, clone(rec)); },
  async incrementOtpAttempts(phoneNumber, maxAttempts) {
    const cur = S.otps.get(phoneNumber);
    if (!cur || (cur.attempts || 0) >= maxAttempts) throw new ConflictError("max otp attempts");
    cur.attempts = (cur.attempts || 0) + 1;
    return cur.attempts;
  },
  async deleteOtp(phoneNumber) { S.otps.delete(phoneNumber); },

  // citizen auth sessions (JWT jti)
  async putAuthSession(rec) { S.authSessions.set(rec.jti, clone(rec)); },
  async getAuthSession(jti) { return clone(S.authSessions.get(jti) || null); },
  async revokeAuthSession(jti) {
    const s = S.authSessions.get(jti);
    if (s) s.revoked = true;
  },

  // registered devices & preferences
  async findDeviceByTokenHash(tokenHash) {
    for (const d of S.devices.values()) {
      if (d.tokenHash === tokenHash) return clone(d);
    }
    return null;
  },
  async getDevice(deviceId) { return clone(S.devices.get(deviceId) || null); },
  async listDevicesByOwner(ownerUserId) {
    return [...S.devices.values()].filter((d) => d.ownerUserId === ownerUserId).map(clone);
  },
  async putDevice(dev) {
    if (S.devices.has(dev.deviceId)) throw new ConflictError("device exists");
    S.devices.set(dev.deviceId, clone(dev));
    return clone(dev);
  },
  async updateDeviceToken(deviceId, ownerUserId, { fcmToken, tokenHash, appVersion, platform }) {
    const cur = S.devices.get(deviceId);
    if (!cur) throw new NotFoundError("unknown device");
    if (cur.ownerUserId !== ownerUserId) throw new ConflictError("device ownership mismatch");
    Object.assign(cur, { fcmToken, tokenHash, appVersion, platform, updatedAt: new Date().toISOString() });
    return clone(cur);
  },
  async updateDevicePreferences(deviceId, ownerUserId, { pushAlertsEnabled, smsAlertsEnabled }) {
    const cur = S.devices.get(deviceId);
    if (!cur) throw new NotFoundError("unknown device");
    if (cur.ownerUserId !== ownerUserId) throw new ConflictError("device ownership mismatch");
    Object.assign(cur, { pushAlertsEnabled, smsAlertsEnabled, updatedAt: new Date().toISOString() });
    return clone(cur);
  },
  async deleteDevice(deviceId, ownerUserId) {
    const cur = S.devices.get(deviceId);
    if (!cur) throw new NotFoundError("unknown device");
    if (cur.ownerUserId !== ownerUserId) throw new ConflictError("device ownership mismatch");
    S.devices.delete(deviceId);
  },

  async listAllDevices() { return [...S.devices.values()].map(clone); },

  // consent-based device location
  async putDeviceLocation(loc) {
    S.deviceLocations.set(loc.ownerUserId, clone(loc));
    return clone(loc);
  },
  async getDeviceLocation(ownerUserId) { return clone(S.deviceLocations.get(ownerUserId) || null); },
  async listDeviceLocations() { return [...S.deviceLocations.values()].map(clone); },

  // simulated & dispatch notifications
  async findNotificationByDedupKey(dedupKey) {
    for (const n of S.notifications.values()) {
      if (n.dedupKey === dedupKey) return clone(n);
    }
    return null;
  },
  async putNotification(rec) {
    if (rec.dedupKey) {
      for (const n of S.notifications.values()) {
        if (n.dedupKey === rec.dedupKey) throw new ConflictError("duplicate notification");
      }
    }
    S.notifications.set(rec.notificationId, clone(rec));
    return clone(rec);
  },
  async getNotification(notificationId) {
    return clone(S.notifications.get(notificationId) || null);
  },
  async listNotifications(filters = {}) {
    return [...S.notifications.values()]
      .filter((n) => {
        if (filters.incidentId && n.incidentId !== filters.incidentId) return false;
        if (filters.recipientType && n.recipientType !== filters.recipientType) return false;
        if (filters.status && n.status !== filters.status) return false;
        if (filters.recipientId && n.recipientId !== filters.recipientId) return false;
        return true;
      })
      .sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""))
      .map(clone);
  },

  // shared rate limiter (matches DynamoDB atomic fixed-window semantics)
  async consumeRateLimit(rateKey, windowMs, maxRequests, nowMs = Date.now()) {
    const cur = S.rateLimits.get(rateKey);
    if (!cur || cur.resetAtMs <= nowMs) {
      const resetAtMs = nowMs + windowMs;
      S.rateLimits.set(rateKey, { rateKey, count: 1, resetAtMs });
      return { allowed: true, count: 1, resetAtMs, retryAfterSec: 0 };
    }
    if (cur.count >= maxRequests) {
      return {
        allowed: false,
        count: cur.count,
        resetAtMs: cur.resetAtMs,
        retryAfterSec: Math.max(1, Math.ceil((cur.resetAtMs - nowMs) / 1000)),
      };
    }
    cur.count += 1;
    return { allowed: true, count: cur.count, resetAtMs: cur.resetAtMs, retryAfterSec: 0 };
  },
  // test-only
  _debug: {
    tamperAudit(id, seq, payloadSummary) { const e = (S.audit.get(id) || []).find((x) => x.seq === seq); if (e) e.payloadSummary = payloadSummary; return !!e; },
    truncateAudit(id) { (S.audit.get(id) || []).pop(); },
  },
};
