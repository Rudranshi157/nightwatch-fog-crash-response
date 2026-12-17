// DynamoDB driver. Every guarantee that matters is a ConditionExpression,
// so it holds even when many Lambdas run in parallel.
const { DynamoDBClient } = require("@aws-sdk/client-dynamodb");
const { DynamoDBDocumentClient, PutCommand, GetCommand, QueryCommand, ScanCommand, UpdateCommand } = require("@aws-sdk/lib-dynamodb");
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
    const out = [];
    const end = Date.now();
    for (let t = Math.floor(sinceMs / 60000) * 60000; t <= end; t += 60000) {
      out.push(...(await queryAll({
        TableName: T.reports, IndexName: "byBucket",
        KeyConditionExpression: "timeBucket = :b AND receivedAt >= :s",
        ExpressionAttributeValues: { ":b": bucketOf(t), ":s": new Date(sinceMs).toISOString() },
      })));
    }
    return out;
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
};
