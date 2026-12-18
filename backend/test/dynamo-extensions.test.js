process.env.REPORTS_TABLE = "R";
process.env.INCIDENTS_TABLE = "I";
process.env.AUDIT_TABLE = "A";
process.env.COUNTERS_TABLE = "C";
process.env.SESSIONS_TABLE = "S";
process.env.RESPONDERS_TABLE = "RES";
process.env.RATE_LIMITS_TABLE = "RL";
process.env.STORAGE = "dynamo";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const dynamo = require("../src/repo/dynamo");

const condFail = () => Object.assign(new Error("cond"), { name: "ConditionalCheckFailedException" });

test("claimClientSession uses atomic conditional PutItem and falls back to ConsistentRead GetItem on duplicate", async () => {
  const cmds = [];
  dynamo._setClient({
    send: async (c) => {
      cmds.push({ name: c.constructor.name, input: c.input });
      if (cmds.length === 1) return {};
      if (cmds.length === 2) throw condFail();
      return { Item: { sessionKey: "sess-1", reportId: "RPT-FIRST", expiresAtMs: Date.now() + 60000 } };
    },
  });

  const first = await dynamo.claimClientSession("sess-1", "RPT-FIRST", 1000, 300000);
  assert.equal(first.acquired, true);
  assert.equal(cmds[0].input.TableName, "S");
  assert.match(cmds[0].input.ConditionExpression, /attribute_not_exists\(#pk\) OR expiresAtMs < :nowMs/);

  const dup = await dynamo.claimClientSession("sess-1", "RPT-SECOND", 2000, 300000);
  assert.equal(dup.acquired, false);
  assert.equal(dup.reportId, "RPT-FIRST");
  assert.equal(cmds[2].input.ConsistentRead, true);
});

test("releaseClientSession conditionally deletes only matching reportId", async () => {
  let cmd;
  dynamo._setClient({ send: async (c) => { cmd = c.input; return {}; } });
  await dynamo.releaseClientSession("sess-1", "RPT-FIRST");
  assert.equal(cmd.ConditionExpression, "reportId = :rid");
  assert.equal(cmd.ExpressionAttributeValues[":rid"], "RPT-FIRST");
});

test("reserveResponders enforces status = AVAILABLE condition and captures conflicts", async () => {
  let calls = 0;
  dynamo._setClient({
    send: async (c) => {
      calls += 1;
      assert.equal(c.input.ConditionExpression, "#s = :avail");
      if (c.input.Key.unitId === "AMB-BUSY") throw condFail();
      return {};
    },
  });
  const res = await dynamo.reserveResponders(["AMB-OK", "AMB-BUSY"], "INC-99");
  assert.equal(calls, 2);
  assert.deepEqual(res.reserved, ["AMB-OK"]);
  assert.deepEqual(res.conflicts, ["AMB-BUSY"]);
});

test("releaseResponders enforces assignedIncidentId ownership condition", async () => {
  let cmd;
  dynamo._setClient({ send: async (c) => { cmd = c.input; return {}; } });
  await dynamo.releaseResponders(["AMB-OK"], "INC-99");
  assert.equal(cmd.ConditionExpression, "attribute_not_exists(assignedIncidentId) OR assignedIncidentId = :incId");
  assert.match(cmd.UpdateExpression, /REMOVE assignedIncidentId/);
});

test("consumeRateLimit uses atomic PutItem + conditional UpdateItem + ConsistentRead GetItem on limit", async () => {
  const cmds = [];
  dynamo._setClient({
    send: async (c) => {
      cmds.push({ name: c.constructor.name, input: c.input });
      // Call 1: fresh window PutItem succeeds
      if (cmds.length === 1) return {};
      // Call 2: PutItem fails (active window), UpdateItem succeeds with count=2
      if (cmds.length === 2) throw condFail();
      if (cmds.length === 3) return { Attributes: { count: 2, resetAtMs: 50000 } };
      // Call 3: PutItem fails, UpdateItem fails (limit reached), GetItem returns current window
      if (cmds.length === 4 || cmds.length === 5) throw condFail();
      return { Item: { rateKey: "otp:1.2.3.4", count: 2, resetAtMs: 50000 } };
    },
  });

  const r1 = await dynamo.consumeRateLimit("otp:1.2.3.4", 10000, 2, 40000);
  assert.equal(r1.allowed, true);
  assert.equal(r1.count, 1);
  assert.equal(cmds[0].input.TableName, "RL");
  assert.match(cmds[0].input.ConditionExpression, /attribute_not_exists\(#pk\) OR resetAtMs <= :nowMs/);

  const r2 = await dynamo.consumeRateLimit("otp:1.2.3.4", 10000, 2, 41000);
  assert.equal(r2.allowed, true);
  assert.equal(r2.count, 2);
  assert.match(cmds[2].input.ConditionExpression, /resetAtMs > :nowMs AND #c < :max/);

  const r3 = await dynamo.consumeRateLimit("otp:1.2.3.4", 10000, 2, 42000);
  assert.equal(r3.allowed, false);
  assert.equal(r3.retryAfterSec, 8);
  assert.equal(cmds[5].input.ConsistentRead, true);
});
