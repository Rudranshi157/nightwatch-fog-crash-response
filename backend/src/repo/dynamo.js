// DynamoDB driver. Every guarantee that matters is a ConditionExpression,
// so it holds even when many Lambdas run in parallel.
const { DynamoDBClient } = require("@aws-sdk/client-dynamodb");
const { DynamoDBDocumentClient, PutCommand, GetCommand, QueryCommand, ScanCommand, UpdateCommand, DeleteCommand } = require("@aws-sdk/lib-dynamodb");
const cfg = require("../config");
const { ConflictError, NotFoundError } = require("../errors");

let ddb = DynamoDBDocumentClient.from(new DynamoDBClient({ region: cfg.region }), {
  marshallOptions: { removeUndefinedValues: true },
});
const T = cfg.tables;
const OPEN = ["PENDING_APPROVAL", "DISPATCHED", "EN_ROUTE"];
const isCond = (e) => e && e.name === "ConditionalCheckFailedException";
const nowIso = () => new Date().toISOString();
const bucketOf = (ms) => new Date(ms).toISOString().slice(0, 16); // minute bucket

async function queryAll(params) {
  const out = [];
  let key;
  do {
    const r = await ddb.send(new QueryCommand({ ...params, ExclusiveStartKey: key }));
    out.push(...(r.Items || []));
    key = r.LastEvaluatedKey;
  } while (key);
  return out;
}
async function scanAll(TableName) {
  const out = [];
  let key;
  do {
    const r = await ddb.send(new ScanCommand({ TableName, ExclusiveStartKey: key }));
    out.push(...(r.Items || []));
    key = r.LastEvaluatedKey;
  } while (key);
  return out;
}

// Update an incident, always bumping version so stale full-item writes are rejected.
async function updateIncident(id, setExpr, names, values, condition) {
  try {
    const r = await ddb.send(new UpdateCommand({
      TableName: T.incidents,
      Key: { incidentId: id },
      ConditionExpression: condition || "attribute_exists(incidentId)",
      UpdateExpression: `SET ${setExpr}, updatedAt = :now, #v = #v + :one`,
      ExpressionAttributeNames: { ...names, "#v": "version" },
      ExpressionAttributeValues: { ...values, ":now": nowIso(), ":one": 1 },
      ReturnValues: "ALL_NEW",
    }));
    return r.Attributes;
  } catch (e) {
    if (isCond(e)) throw new ConflictError("condition failed");
    throw e;
  }
}

module.exports = {
  _setClient(fake) { ddb = fake; }, // for tests

  // ---- reports (GSI byBucket: timeBucket + receivedAt) ----
  async putReport(r) {
    await ddb.send(new PutCommand({ TableName: T.reports, Item: { ...r, timeBucket: bucketOf(new Date(r.receivedAt).getTime()) } }));
  },
  async getReport(id) {
    return (await ddb.send(new GetCommand({ TableName: T.reports, Key: { reportId: id }, ConsistentRead: true }))).Item;
  },
  async setReportIncident(id, incidentId) {
    await ddb.send(new UpdateCommand({ TableName: T.reports, Key: { reportId: id }, UpdateExpression: "SET incidentId = :i", ExpressionAttributeValues: { ":i": incidentId } }));
  },
  async recentReports(sinceMs) {
    const end = Date.now();
    const buckets = [];
    for (let t = Math.floor(sinceMs / 60000) * 60000; t <= end; t += 60000) {
      buckets.push(bucketOf(t));
    }
    const sinceIso = new Date(sinceMs).toISOString();
    const pages = await Promise.all([...new Set(buckets)].map((b) => queryAll({
      TableName: T.reports,
      IndexName: "byBucket",
      KeyConditionExpression: "timeBucket = :b AND receivedAt >= :s",
      ExpressionAttributeValues: { ":b": b, ":s": sinceIso },
    })));
    return pages.flat();
  },
  // Atomic 5-minute deduplication using conditional PutItem + ConsistentRead fallback (never relies on an eventually consistent GSI).
  async claimClientSession(clientSessionId, reportId, nowMs = Date.now(), ttlMs = 5 * 60 * 1000) {
    const useSessions = !!T.sessions;
    const TableName = useSessions ? T.sessions : T.counters;
    const pkName = useSessions ? "sessionKey" : "name";
    const pkVal = useSessions ? clientSessionId : `SESSION#${clientSessionId}`;
    const expiresAtMs = nowMs + ttlMs;

    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        await ddb.send(new PutCommand({
          TableName,
          Item: {
            [pkName]: pkVal,
            reportId,
            createdAtMs: nowMs,
            expiresAtMs,
            ttl: Math.floor(expiresAtMs / 1000),
          },
          ConditionExpression: "attribute_not_exists(#pk) OR expiresAtMs < :nowMs",
          ExpressionAttributeNames: { "#pk": pkName },
          ExpressionAttributeValues: { ":nowMs": nowMs },
        }));
        return { acquired: true, reportId };
      } catch (e) {
        if (!isCond(e)) throw e;
        const cur = await ddb.send(new GetCommand({
          TableName,
          Key: { [pkName]: pkVal },
          ConsistentRead: true,
        }));
        if (cur.Item && cur.Item.expiresAtMs > nowMs) {
          return { acquired: false, reportId: cur.Item.reportId };
        }
      }
    }
    throw new ConflictError("session deduplication contention");
  },
  async releaseClientSession(clientSessionId, reportId) {
    const useSessions = !!T.sessions;
    const TableName = useSessions ? T.sessions : T.counters;
    const pkName = useSessions ? "sessionKey" : "name";
    const pkVal = useSessions ? clientSessionId : `SESSION#${clientSessionId}`;
    try {
      await ddb.send(new DeleteCommand({
        TableName,
        Key: { [pkName]: pkVal },
        ConditionExpression: "reportId = :rid",
        ExpressionAttributeValues: { ":rid": reportId },
      }));
    } catch (e) {
      if (!isCond(e)) throw e;
    }
  },

  // ---- incidents (GSI byStatus: status + updatedAt) ----
  async getIncident(id) {
    return (await ddb.send(new GetCommand({ TableName: T.incidents, Key: { incidentId: id }, ConsistentRead: true }))).Item;
  },
  // Optimistic locking: new item must not exist; existing item must still have the version we read.
  async saveIncident(inc, expectedVersion) {
    const item = { ...inc, version: (expectedVersion ?? 0) + 1 };
    try {
      await ddb.send(new PutCommand({
        TableName: T.incidents, Item: item,
        ...(expectedVersion == null
          ? { ConditionExpression: "attribute_not_exists(incidentId)" }
          : { ConditionExpression: "#v = :v", ExpressionAttributeNames: { "#v": "version" }, ExpressionAttributeValues: { ":v": expectedVersion } }),
      }));
      return item;
    } catch (e) {
      if (isCond(e)) throw new ConflictError("version conflict");
      throw e;
    }
  },
  async listIncidents(status) {
    if (!status) return scanAll(T.incidents);
    return queryAll({ TableName: T.incidents, IndexName: "byStatus", KeyConditionExpression: "#s = :s", ExpressionAttributeNames: { "#s": "status" }, ExpressionAttributeValues: { ":s": status } });
  },
  async openIncidents() {
    return (await Promise.all(OPEN.map((s) => this.listIncidents(s)))).flat();
  },
  // THE idempotency guarantee: only one caller can flip PENDING_APPROVAL -> DISPATCHED.
  async approveIncident(id, { operatorId, mode }) {
    return updateIncident(
      id,
      "#s = :d, approvedBy = :op, approvedAt = :now, approvalMode = :m",
      { "#s": "status" },
      { ":d": "DISPATCHED", ":p": "PENDING_APPROVAL", ":op": operatorId, ":m": mode },
      "#s = :p"
    ).then((r) => r);
  },
  async rejectIncident(id, { operatorId, reason }) {
    return updateIncident(id, "#s = :f, rejectedBy = :op, rejectReason = :r", { "#s": "status" },
      { ":f": "FALSE_ALARM", ":p": "PENDING_APPROVAL", ":op": operatorId, ":r": reason }, "#s = :p");
  },
  async transitionStatus(id, fromList, to) {
    const vals = { ":to": to };
    fromList.forEach((f, i) => (vals[`:f${i}`] = f));
    return updateIncident(id, "#s = :to", { "#s": "status" }, vals, `#s IN (${fromList.map((_, i) => `:f${i}`).join(",")})`);
  },
  async recordDispatch(id, { alertResults, dispatchedUnits }) {
    return updateIncident(id, "alertResults = :ar, dispatchedUnits = :du", {}, { ":ar": alertResults, ":du": dispatchedUnits });
  },
  async nextIncidentNumber() {
    const r = await ddb.send(new UpdateCommand({
      TableName: T.counters, Key: { name: "incident" },
      UpdateExpression: "ADD n :one", ExpressionAttributeValues: { ":one": 1 }, ReturnValues: "UPDATED_NEW",
    }));
    return 100 + r.Attributes.n;
  },

  // ---- audit ledger: SK = zero-padded seq. attribute_not_exists makes a duplicate seq impossible ----
  async lastAudit(id) {
    const r = await ddb.send(new QueryCommand({
      TableName: T.audit, KeyConditionExpression: "incidentId = :i", ExpressionAttributeValues: { ":i": id },
      ScanIndexForward: false, Limit: 1, ConsistentRead: true,
    }));
    return (r.Items || [])[0];
  },
  async putAudit(e) {
    try {
      await ddb.send(new PutCommand({
        TableName: T.audit,
        Item: { ...e, seqKey: String(e.seq).padStart(6, "0") },
        ConditionExpression: "attribute_not_exists(seqKey)",
      }));
    } catch (err) {
      if (isCond(err)) throw new ConflictError("audit seq exists");
      throw err;
    }
  },
  async listAudit(id) {
    return queryAll({ TableName: T.audit, KeyConditionExpression: "incidentId = :i", ExpressionAttributeValues: { ":i": id }, ScanIndexForward: true, ConsistentRead: true });
  },

  // ---- responders + fog ----
  async listResponders() { return scanAll(T.responders); },
  async putResponder(r) { await ddb.send(new PutCommand({ TableName: T.responders, Item: r })); },
  async setResponderStatus(unitIds, status) {
    await Promise.all(unitIds.map((u) => ddb.send(new UpdateCommand({
      TableName: T.responders, Key: { unitId: u }, UpdateExpression: "SET #s = :s",
      ExpressionAttributeNames: { "#s": "status" }, ExpressionAttributeValues: { ":s": status },
    }))));
  },
  async reserveResponders(unitIds, incidentId) {
    const reserved = [], conflicts = [];
    await Promise.all([...new Set(unitIds)].map(async (u) => {
      try {
        await ddb.send(new UpdateCommand({
          TableName: T.responders,
          Key: { unitId: u },
          ConditionExpression: "#s = :avail",
          UpdateExpression: "SET #s = :busy, assignedIncidentId = :incId",
          ExpressionAttributeNames: { "#s": "status" },
          ExpressionAttributeValues: { ":avail": "AVAILABLE", ":busy": "EN_ROUTE", ":incId": incidentId },
        }));
        reserved.push(u);
      } catch (e) {
        if (isCond(e)) { conflicts.push(u); return; }
        throw e;
      }
    }));
    return { reserved, conflicts };
  },
  async releaseResponders(unitIds, incidentId) {
    await Promise.all([...new Set(unitIds)].map(async (u) => {
      try {
        await ddb.send(new UpdateCommand({
          TableName: T.responders,
          Key: { unitId: u },
          ConditionExpression: "attribute_not_exists(assignedIncidentId) OR assignedIncidentId = :incId",
          UpdateExpression: "SET #s = :avail REMOVE assignedIncidentId",
          ExpressionAttributeNames: { "#s": "status" },
          ExpressionAttributeValues: { ":avail": "AVAILABLE", ":incId": incidentId },
        }));
      } catch (e) {
        if (!isCond(e)) throw e;
      }
    }));
  },
  async listFog() { return scanAll(T.fog); },
  async putFog(f) { await ddb.send(new PutCommand({ TableName: T.fog, Item: { ...f, updatedAt: nowIso() } })); },
  async setFog(segmentId, visibilityMeters) {
    try {
      const r = await ddb.send(new UpdateCommand({
        TableName: T.fog, Key: { segmentId }, ConditionExpression: "attribute_exists(segmentId)",
        UpdateExpression: "SET visibilityMeters = :v, updatedAt = :t", ExpressionAttributeValues: { ":v": visibilityMeters, ":t": nowIso() }, ReturnValues: "ALL_NEW",
      }));
      return r.Attributes;
    } catch (e) {
      if (isCond(e)) throw new NotFoundError("unknown segment");
      throw e;
    }
  },

  // ---- prank flags ----
  async getFlagged(id) { return (await ddb.send(new GetCommand({ TableName: T.flagged, Key: { reporterId: id } }))).Item; },
  async putFlagged(rec) { await ddb.send(new PutCommand({ TableName: T.flagged, Item: rec })); },
  async listFlagged() { return scanAll(T.flagged); },

  // ---- citizen OTPs (PK: phoneNumber, TTL: ttl) ----
  async getOtp(phoneNumber) {
    return (await ddb.send(new GetCommand({ TableName: T.otps, Key: { phoneNumber }, ConsistentRead: true }))).Item || null;
  },
  async putOtp(rec) {
    await ddb.send(new PutCommand({
      TableName: T.otps,
      Item: { ...rec, ttl: Math.floor(rec.expiresAtMs / 1000) },
    }));
  },
  async incrementOtpAttempts(phoneNumber, maxAttempts) {
    try {
      const r = await ddb.send(new UpdateCommand({
        TableName: T.otps,
        Key: { phoneNumber },
        ConditionExpression: "attribute_exists(phoneNumber) AND attempts < :max",
        UpdateExpression: "SET attempts = attempts + :one",
        ExpressionAttributeValues: { ":max": maxAttempts, ":one": 1 },
        ReturnValues: "ALL_NEW",
      }));
      return r.Attributes.attempts;
    } catch (e) {
      if (isCond(e)) throw new ConflictError("max otp attempts");
      throw e;
    }
  },
  async deleteOtp(phoneNumber) {
    await ddb.send(new DeleteCommand({ TableName: T.otps, Key: { phoneNumber } }));
  },

  // ---- citizen auth sessions (PK: jti, TTL: ttl) ----
  async putAuthSession(rec) {
    await ddb.send(new PutCommand({
      TableName: T.authSessions,
      Item: { ...rec, ttl: Math.floor(rec.expiresAtMs / 1000) },
    }));
  },
  async getAuthSession(jti) {
    return (await ddb.send(new GetCommand({ TableName: T.authSessions, Key: { jti }, ConsistentRead: true }))).Item || null;
  },
  async revokeAuthSession(jti) {
    try {
      await ddb.send(new UpdateCommand({
        TableName: T.authSessions,
        Key: { jti },
        ConditionExpression: "attribute_exists(jti)",
        UpdateExpression: "SET revoked = :t",
        ExpressionAttributeValues: { ":t": true },
      }));
    } catch (e) {
      if (!isCond(e)) throw e;
    }
  },

  // ---- registered devices & preferences (PK: deviceId, GSIs: byOwner, byTokenHash) ----
  async findDeviceByTokenHash(tokenHash) {
    const r = await queryAll({
      TableName: T.devices,
      IndexName: "byTokenHash",
      KeyConditionExpression: "tokenHash = :th",
      ExpressionAttributeValues: { ":th": tokenHash },
    });
    return r[0] || null;
  },
  async getDevice(deviceId) {
    return (await ddb.send(new GetCommand({ TableName: T.devices, Key: { deviceId }, ConsistentRead: true }))).Item || null;
  },
  async listDevicesByOwner(ownerUserId) {
    return queryAll({
      TableName: T.devices,
      IndexName: "byOwner",
      KeyConditionExpression: "ownerUserId = :o",
      ExpressionAttributeValues: { ":o": ownerUserId },
    });
  },
  async putDevice(dev) {
    try {
      await ddb.send(new PutCommand({
        TableName: T.devices,
        Item: dev,
        ConditionExpression: "attribute_not_exists(deviceId)",
      }));
      return dev;
    } catch (e) {
      if (isCond(e)) throw new ConflictError("device exists");
      throw e;
    }
  },
  async updateDeviceToken(deviceId, ownerUserId, { fcmToken, tokenHash, appVersion, platform }) {
    try {
      const r = await ddb.send(new UpdateCommand({
        TableName: T.devices,
        Key: { deviceId },
        ConditionExpression: "attribute_exists(deviceId) AND ownerUserId = :o",
        UpdateExpression: "SET fcmToken = :tok, tokenHash = :th, appVersion = :av, platform = :p, updatedAt = :now",
        ExpressionAttributeValues: { ":o": ownerUserId, ":tok": fcmToken, ":th": tokenHash, ":av": appVersion, ":p": platform, ":now": nowIso() },
        ReturnValues: "ALL_NEW",
      }));
      return r.Attributes;
    } catch (e) {
      if (isCond(e)) throw new ConflictError("device ownership mismatch");
      throw e;
    }
  },
  async updateDevicePreferences(deviceId, ownerUserId, { pushAlertsEnabled, smsAlertsEnabled }) {
    try {
      const r = await ddb.send(new UpdateCommand({
        TableName: T.devices,
        Key: { deviceId },
        ConditionExpression: "attribute_exists(deviceId) AND ownerUserId = :o",
        UpdateExpression: "SET pushAlertsEnabled = :push, smsAlertsEnabled = :sms, updatedAt = :now",
        ExpressionAttributeValues: { ":o": ownerUserId, ":push": pushAlertsEnabled, ":sms": smsAlertsEnabled, ":now": nowIso() },
        ReturnValues: "ALL_NEW",
      }));
      return r.Attributes;
    } catch (e) {
      if (isCond(e)) throw new ConflictError("device ownership mismatch");
      throw e;
    }
  },
  async deleteDevice(deviceId, ownerUserId) {
    try {
      await ddb.send(new DeleteCommand({
        TableName: T.devices,
        Key: { deviceId },
        ConditionExpression: "attribute_exists(deviceId) AND ownerUserId = :o",
        ExpressionAttributeValues: { ":o": ownerUserId },
      }));
    } catch (e) {
      if (isCond(e)) throw new ConflictError("device ownership mismatch");
      throw e;
    }
  },

  // ---- consent-based device location (PK: ownerUserId, TTL: ttl) ----
  async putDeviceLocation(loc) {
    const ttl = Math.floor((Date.now() + 24 * 60 * 60 * 1000) / 1000);
    const item = { ...loc, ttl };
    await ddb.send(new PutCommand({ TableName: T.deviceLocations, Item: item }));
    return item;
  },
  async getDeviceLocation(ownerUserId) {
    return (await ddb.send(new GetCommand({ TableName: T.deviceLocations, Key: { ownerUserId }, ConsistentRead: true }))).Item || null;
  },
  async listAllDevices() {
    if (!T.devices) return [];
    return scanAll({ TableName: T.devices });
  },
  async listDeviceLocations() {
    if (!T.deviceLocations) return [];
    return scanAll({ TableName: T.deviceLocations });
  },

  // ---- notifications (stored in dedicated table if configured, or sessions/audit fallback) ----
  async findNotificationByDedupKey(dedupKey) {
    const items = await this.listNotifications();
    return items.find((n) => n.dedupKey === dedupKey) || null;
  },
  async putNotification(rec) {
    const TableName = T.sessions || T.counters;
    if (!TableName) return rec;
    const pkName = T.sessions ? "sessionKey" : "name";
    await ddb.send(new PutCommand({
      TableName,
      Item: { ...rec, [pkName]: `NTF#${rec.notificationId}` },
    }));
    return rec;
  },
  async getNotification(notificationId) {
    const TableName = T.sessions || T.counters;
    if (!TableName) return null;
    const pkName = T.sessions ? "sessionKey" : "name";
    return (await ddb.send(new GetCommand({ TableName, Key: { [pkName]: `NTF#${notificationId}` }, ConsistentRead: true }))).Item || null;
  },
  async listNotifications(filters = {}) {
    const TableName = T.sessions || T.counters;
    if (!TableName) return [];
    const pkName = T.sessions ? "sessionKey" : "name";
    const items = await scanAll({
      TableName,
      FilterExpression: "begins_with(#pk, :pref)",
      ExpressionAttributeNames: { "#pk": pkName },
      ExpressionAttributeValues: { ":pref": "NTF#" },
    });
    return items
      .filter((n) => {
        if (filters.incidentId && n.incidentId !== filters.incidentId) return false;
        if (filters.recipientType && n.recipientType !== filters.recipientType) return false;
        if (filters.status && n.status !== filters.status) return false;
        if (filters.recipientId && n.recipientId !== filters.recipientId) return false;
        return true;
      })
      .sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
  },

  // ---- shared atomic rate limiter (PK: rateKey, TTL: ttl) ----
  async consumeRateLimit(rateKey, windowMs, maxRequests, nowMs = Date.now()) {
    const useDedicated = !!T.rateLimits;
    const TableName = useDedicated ? T.rateLimits : (T.sessions || T.counters);
    const pkName = useDedicated ? "rateKey" : (T.sessions ? "sessionKey" : "name");
    const pkVal = useDedicated ? rateKey : `RL#${rateKey}`;

    for (let attempt = 0; attempt < 3; attempt++) {
      // 1. Try starting a fresh window if absent or expired
      const newResetAtMs = nowMs + windowMs;
      try {
        await ddb.send(new PutCommand({
          TableName,
          Item: {
            [pkName]: pkVal,
            count: 1,
            resetAtMs: newResetAtMs,
            ttl: Math.floor(newResetAtMs / 1000),
          },
          ConditionExpression: "attribute_not_exists(#pk) OR resetAtMs <= :nowMs",
          ExpressionAttributeNames: { "#pk": pkName },
          ExpressionAttributeValues: { ":nowMs": nowMs },
        }));
        return { allowed: true, count: 1, resetAtMs: newResetAtMs, retryAfterSec: 0 };
      } catch (e) {
        if (!isCond(e)) throw e;
      }

      // 2. Window is active: atomically increment only if count < maxRequests
      try {
        const r = await ddb.send(new UpdateCommand({
          TableName,
          Key: { [pkName]: pkVal },
          ConditionExpression: "resetAtMs > :nowMs AND #c < :max",
          UpdateExpression: "SET #c = #c + :one",
          ExpressionAttributeNames: { "#c": "count" },
          ExpressionAttributeValues: { ":nowMs": nowMs, ":max": maxRequests, ":one": 1 },
          ReturnValues: "ALL_NEW",
        }));
        return { allowed: true, count: r.Attributes.count, resetAtMs: r.Attributes.resetAtMs, retryAfterSec: 0 };
      } catch (e) {
        if (!isCond(e)) throw e;
      }

      // 3. Check whether limit was reached or window just expired between steps 1 and 2
      const cur = (await ddb.send(new GetCommand({
        TableName,
        Key: { [pkName]: pkVal },
        ConsistentRead: true,
      }))).Item;
      if (cur && cur.resetAtMs > nowMs && cur.count >= maxRequests) {
        return {
          allowed: false,
          count: cur.count,
          resetAtMs: cur.resetAtMs,
          retryAfterSec: Math.max(1, Math.ceil((cur.resetAtMs - nowMs) / 1000)),
        };
      }
    }
    throw new ConflictError("rate limit contention");
  },
};
