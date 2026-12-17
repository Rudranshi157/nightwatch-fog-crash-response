const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const h = require("./helpers");
const cfg = require("../src/config");
const { ConflictError } = require("../src/errors");

before(h.start);
after(h.stop);
beforeEach(() => { cfg.aiServiceUrl = ""; h.resetAll(); });

async function burst() {
  const texts = ["gaadi mein aag lag gayi", "3 cars pileup, fog dense", "truck and car collided, someone trapped", "gadi phans gayi, injured", "big crash, fire visible", "multiple vehicles crashed", "accident ho gaya, ghayal log", "pileup cannot see"];
  for (let i = 0; i < texts.length; i++) await h.submit(h.crash(i, { text: texts[i] }));
  const far = await h.submit({ text: "small accident", lat: h.kmLat(56), lon: 77.2, kmMarker: 56, direction: "UP", source: "CALLER" });
  const list = (await h.call("GET", "/incidents", h.OP)).body;
  return { list, main: list.find((i) => i.reportCount === 8), far };
}

test("8 noisy reports become 1 incident with a plan; far report stays separate", async () => {
  const { list, main } = await burst();
  assert.equal(list.length, 2);
  assert.ok(main, "merged incident with 8 reports exists");
  assert.equal(main.status, "PENDING_APPROVAL");
  assert.equal(main.severity, "CRITICAL");
  assert.deepEqual([main.upstreamWarningZone.startKm, main.upstreamWarningZone.endKm], [38, 42]);
  assert.equal(main.planReady, true);
});

test("approve is idempotent: parallel double click sends alerts exactly once", async () => {
  const { main } = await burst();
  const rs = await Promise.all([1, 2, 3, 4, 5].map(() => h.call("POST", `/incidents/${main.incidentId}/approve`, h.OP, { operatorId: "op1" })));
  assert.deepEqual(rs.map((r) => r.status).sort(), [200, 409, 409, 409, 409]);
  assert.equal(h.alerts._sent.length, 3, "toll + ambulance + police, once");
  const inc = (await h.call("GET", `/incidents/${main.incidentId}`, h.OP)).body;
  assert.equal(inc.status, "DISPATCHED");
  assert.equal(inc.approvedBy, "op1");
});

test("audit chain verifies, detects an edited row, and detects a truncated tail via the anchor", async () => {
  const { main } = await burst();
  await h.call("POST", `/incidents/${main.incidentId}/approve`, h.OP, { operatorId: "op1" });
  let v = (await h.call("GET", `/incidents/${main.incidentId}/audit/verify`, h.OP)).body;
  assert.equal(v.valid, true);
  assert.equal(v.anchor.matches, true);

  h.repo._debug.truncateAudit(main.incidentId); // remove the newest entry (re-hashing would not help an attacker here)
  v = (await h.call("GET", `/incidents/${main.incidentId}/audit/verify`, h.OP)).body;
  assert.equal(v.valid, false);
  assert.equal(v.anchorMismatch, true);

  h.resetAll();
  const b2 = await burst();
  h.repo._debug.tamperAudit(b2.main.incidentId, 2, "EDITED");
  v = (await h.call("GET", `/incidents/${b2.main.incidentId}/audit/verify`, h.OP)).body;
  assert.equal(v.valid, false);
  assert.equal(v.firstBrokenSeq, 2);
});

test("LOW confidence: full dispatch blocked, soft warning sends one alert", async () => {
  await h.submit({ text: "something happened", lat: h.kmLat(90), lon: 77.2, kmMarker: 90, direction: "DOWN", source: "VOICE" });
  const [inc] = (await h.call("GET", "/incidents", h.OP)).body;
  assert.equal(inc.confidenceLevel, "LOW");
  const full = await h.call("POST", `/incidents/${inc.incidentId}/approve`, h.OP, { operatorId: "op1", mode: "FULL" });
  assert.equal(full.status, 400);
  assert.equal(h.alerts._sent.length, 0);
  const soft = await h.call("POST", `/incidents/${inc.incidentId}/approve`, h.OP, { operatorId: "op1", mode: "SOFT_WARNING" });
  assert.equal(soft.status, 200);
  assert.deepEqual(h.alerts._sent.map((s) => s.topic), ["toll"]);
});

test("reject marks FALSE_ALARM, audits it, flags prank reporters, second prank => legalReview", async () => {
  for (let n = 0; n < 2; n++) {
    await h.submit({ text: "fake crash", lat: h.kmLat(100 + n * 20), lon: 77.2, kmMarker: 100 + n * 20, direction: "UP", source: "CALLER", reporterId: "prankster" });
  }
  const list = (await h.call("GET", "/incidents", h.OP)).body;
  for (const i of list) {
    const r = await h.call("POST", `/incidents/${i.incidentId}/reject`, h.OP, { operatorId: "op1", reason: "caller lied", isPrank: true });
    assert.equal(r.body.status, "FALSE_ALARM");
    const audit = (await h.call("GET", `/incidents/${i.incidentId}/audit`, h.OP)).body;
    assert.ok(audit.some((a) => a.action === "OPERATOR_REJECTED"));
  }
  const flagged = (await h.call("GET", "/flagged", h.OP)).body;
  assert.equal(flagged[0].prankCount, 2);
  assert.equal(flagged[0].legalReview, true);
  const again = await h.call("POST", `/incidents/${list[0].incidentId}/reject`, h.OP, { operatorId: "op1", reason: "x" });
  assert.equal(again.status, 409);
  // a later report from that reporter is marked so the operator sees it
  await h.submit({ text: "crash", lat: h.kmLat(130), lon: 77.2, kmMarker: 130, direction: "UP", source: "CALLER", reporterId: "prankster" });
  const latest = (await h.call("GET", "/incidents?status=PENDING_APPROVAL", h.OP)).body;
  assert.equal(latest[0].flaggedReporterPresent, true);
});

test("auth: no key 401, simulator key cannot approve (403) but can post reports", async () => {
  assert.equal((await h.call("GET", "/incidents", null)).status, 401);
  assert.equal((await h.call("POST", "/incidents/INC-X/approve", h.SIM, { operatorId: "a" })).status, 403);
  assert.equal((await h.call("POST", "/reports", h.SIM, h.crash(0))).status, 202);
  assert.equal((await h.call("POST", "/reports", h.SIM, { text: "" })).status, 400);
  assert.equal((await h.call("GET", "/health", null)).status, 200);
});

test("AI service down: falls back to rules and flags aiFallback", async () => {
  cfg.aiServiceUrl = "http://127.0.0.1:1"; // nothing listens here
  cfg.aiTimeoutMs = 500;
  await h.submit(h.crash(0));
  const [i] = (await h.call("GET", "/incidents", h.OP)).body;
  assert.equal(i.planReady, true);
  const full = (await h.call("GET", `/incidents/${i.incidentId}`, h.OP)).body;
  assert.equal(full.aiFallback, true);
});

test("optimistic locking: stale version write is rejected", async () => {
  await h.submit(h.crash(0));
  const [s] = (await h.call("GET", "/incidents", h.OP)).body;
  const inc = await h.repo.getIncident(s.incidentId);
  await h.repo.saveIncident({ ...inc }, inc.version);
  await assert.rejects(() => h.repo.saveIncident({ ...inc }, inc.version), ConflictError);
});

test("fog change updates the plan: 120 m visibility gives a 3 km zone and 70 km/h", async () => {
  await h.call("POST", "/fog", h.OP, { segmentId: "SEG-30-50", visibilityMeters: 120 });
  await h.submit(h.crash(0));
  const [s] = (await h.call("GET", "/incidents", h.OP)).body;
  assert.equal(s.upstreamWarningZone.endKm - s.upstreamWarningZone.startKm, 2);
  assert.ok(s.safeSpeedKmph >= 70);
});

test("status flow: DISPATCHED -> EN_ROUTE -> RESOLVED, invalid jump rejected", async () => {
  const { main } = await burst();
  const early = await h.call("PATCH", `/incidents/${main.incidentId}/status`, h.OP, { status: "EN_ROUTE" });
  assert.equal(early.status, 409);
  await h.call("POST", `/incidents/${main.incidentId}/approve`, h.OP, { operatorId: "op1" });
  assert.equal((await h.call("PATCH", `/incidents/${main.incidentId}/status`, h.OP, { status: "EN_ROUTE" })).status, 200);
  assert.equal((await h.call("PATCH", `/incidents/${main.incidentId}/status`, h.OP, { status: "RESOLVED" })).status, 200);
  const units = (await h.call("GET", "/responders", h.OP)).body;
  assert.ok(units.every((u) => u.status === "AVAILABLE"));
});
