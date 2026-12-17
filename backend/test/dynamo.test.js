// Checks that the DynamoDB driver sends the CONDITIONS the guarantees depend on,
// and maps ConditionalCheckFailedException to ConflictError. (Uses a fake client, not real AWS.)
process.env.REPORTS_TABLE = "R"; process.env.INCIDENTS_TABLE = "I"; process.env.AUDIT_TABLE = "A"; process.env.COUNTERS_TABLE = "C";
process.env.STORAGE = "dynamo";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const dynamo = require("../src/repo/dynamo");
const { ConflictError } = require("../src/errors");

const condFail = () => Object.assign(new Error("x"), { name: "ConditionalCheckFailedException" });

test("approve sends status = PENDING_APPROVAL condition and bumps version", async () => {
  let cmd;
  dynamo._setClient({ send: async (c) => { cmd = c.input; return { Attributes: { status: "DISPATCHED" } }; } });
  await dynamo.approveIncident("INC-1", { operatorId: "op", mode: "FULL" });
  assert.equal(cmd.TableName, "I");
  assert.match(cmd.ConditionExpression, /#s = :p/);
  assert.equal(cmd.ExpressionAttributeValues[":p"], "PENDING_APPROVAL");
  assert.match(cmd.UpdateExpression, /#v = #v \+ :one/);
});

test("approve on a failed condition throws ConflictError", async () => {
  dynamo._setClient({ send: async () => { throw condFail(); } });
  await assert.rejects(() => dynamo.approveIncident("INC-1", { operatorId: "op", mode: "FULL" }), ConflictError);
});

test("audit write uses attribute_not_exists on the zero-padded seq key", async () => {
  let cmd;
  dynamo._setClient({ send: async (c) => { cmd = c.input; return {}; } });
  await dynamo.putAudit({ incidentId: "INC-1", seq: 4 });
  assert.equal(cmd.ConditionExpression, "attribute_not_exists(seqKey)");
  assert.equal(cmd.Item.seqKey, "000004");
  dynamo._setClient({ send: async () => { throw condFail(); } });
  await assert.rejects(() => dynamo.putAudit({ incidentId: "INC-1", seq: 4 }), ConflictError);
});

test("saveIncident: new item requires not-exists, update requires matching version", async () => {
  const seen = [];
  dynamo._setClient({ send: async (c) => { seen.push(c.input); return {}; } });
  await dynamo.saveIncident({ incidentId: "INC-1" }, null);
  await dynamo.saveIncident({ incidentId: "INC-1" }, 3);
  assert.equal(seen[0].ConditionExpression, "attribute_not_exists(incidentId)");
  assert.equal(seen[1].ConditionExpression, "#v = :v");
  assert.equal(seen[1].ExpressionAttributeValues[":v"], 3);
  assert.equal(seen[1].Item.version, 4);
});

test("last audit query is strongly consistent and newest-first", async () => {
  let cmd;
  dynamo._setClient({ send: async (c) => { cmd = c.input; return { Items: [] }; } });
  await dynamo.lastAudit("INC-1");
  assert.equal(cmd.ScanIndexForward, false);
  assert.equal(cmd.ConsistentRead, true);
  assert.equal(cmd.Limit, 1);
});
