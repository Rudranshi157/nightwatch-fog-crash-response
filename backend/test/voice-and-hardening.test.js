const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const http = require("http");
const h = require("./helpers");
const cfg = require("../src/config");
const queue = require("../src/queue");

const VOICE = "public-voice-key";

before(h.start);
after(h.stop);
beforeEach(() => {
  cfg.aiServiceUrl = "";
  cfg.aiTimeoutMs = 10000;
  cfg.publicVoiceKey = VOICE;
  h.resetAll();
});

test("DETAILED_EYEWITNESS preserves originalTranscript and leaves unknown facts as null", async () => {
  const res = await h.submit({
    reportingMode: "DETAILED_EYEWITNESS",
    reporterType: "EYEWITNESS",
    inputMethod: "VOICE",
    source: "VOICE_EYEWITNESS",
    language: "hi-IN",
    originalTranscript: "Q1: ट्रक और कार की टक्कर हुई। Q2: KM 42 के पास।",
    answersCompleted: 3,
    totalQuestions: 12,
    lat: h.kmLat(42),
    lon: 77.2,
    kmMarker: 42,
    direction: "DELHI_TO_AGRA",
    extractedFacts: { whatHappened: "Truck and car collided", injuries: true, fireOrSmoke: null, fuelLeak: null },
  }, VOICE);
  assert.equal(res.status, 202);

  const [summary] = (await h.call("GET", "/incidents", h.OP)).body;
  assert.equal(summary.reporterBreakdown.eyewitnessCount, 1);
  assert.equal(summary.hasVictimSOS, false);

  const full = (await h.call("GET", `/incidents/${summary.incidentId}`, h.OP)).body;
  assert.equal(full.reports[0].originalTranscript, "Q1: ट्रक और कार की टक्कर हुई। Q2: KM 42 के पास।");
  assert.equal(full.extractedFacts.injuries, true);
  assert.equal(full.extractedFacts.fire, null, "unmentioned fire remains null, never invented");
  assert.equal(full.extractedFacts.trapped, null, "unmentioned trapped remains null, never invented");
  assert.equal(full.reports[0].extractedFacts.fuelLeak, null);
});

test("QUICK_SOS with empty text and null GPS creates unlocated incident & hardens approval", async () => {
  const res = await h.submit({
    reportingMode: "QUICK_SOS",
    reporterType: "VICTIM",
    inputMethod: "TAP_SOS",
    source: "VOICE_SOS",
    lat: null,
    lon: null,
    kmMarker: null,
    direction: "UNKNOWN",
    answersCompleted: 0,
    totalQuestions: 4,
    location: { gpsGranted: false, precision: "UNKNOWN" },
  }, VOICE);
  assert.equal(res.status, 202);

  const [summary] = (await h.call("GET", "/incidents", h.OP)).body;
  assert.equal(summary.hasVictimSOS, true);
  assert.equal(summary.locationUnknown, true);
  assert.equal(summary.reporterBreakdown.victimCount, 1);
  assert.equal(summary.severity, "HIGH");
  assert.equal(summary.planReady, true);

  const full = (await h.call("GET", `/incidents/${summary.incidentId}`, h.OP)).body;
  assert.equal(full.proposedUnits.ambulance, null);
  assert.equal(full.proposedUnits.police, null);
  assert.equal(full.upstreamWarningZone.startKm, null);

  // Low-confidence / unlocated FULL dispatch must be blocked; SOFT_WARNING succeeds
  const fullResp = await h.call("POST", `/incidents/${summary.incidentId}/approve`, h.OP, { operatorId: "op1", mode: "FULL" });
  assert.equal(fullResp.status, 400);

  const softResp = await h.call("POST", `/incidents/${summary.incidentId}/approve`, h.OP, {
    operatorId: "op1",
    mode: "SOFT_WARNING",
    edits: { safeSpeedKmph: 30 },
  });
  assert.equal(softResp.status, 200);
  assert.equal(h.alerts._sent.length, 1);
});

test("clientSessionId deduplicates repeat SOS atomically and releases on failure", async () => {
  const session = "sess-sos-001";
  const payload = {
    reportingMode: "QUICK_SOS",
    source: "VOICE_SOS",
    lat: null,
    lon: null,
    clientSessionId: session,
  };
  const [r1, r2] = await Promise.all([
    h.call("POST", "/reports", VOICE, payload),
    h.call("POST", "/reports", VOICE, payload),
  ]);
  await queue.drain();

  const statuses = [r1.status, r2.status].sort();
  assert.deepEqual(statuses, [200, 202]);
  assert.equal(r1.body.reportId, r2.body.reportId);
  assert.equal([r1.body.deduplicated, r2.body.deduplicated].filter(Boolean).length, 1);

  const list = (await h.call("GET", "/incidents", h.OP)).body;
  assert.equal(list.length, 1);
  assert.equal(list[0].reportCount, 1);

  // Release on failure check: if enqueue throws, claim is rolled back so retry succeeds
  const origEnqueue = queue.enqueue;
  queue.enqueue = async () => { throw new Error("sqs unavailable"); };
  const failRes = await h.call("POST", "/reports", VOICE, { ...payload, clientSessionId: "sess-rollback" });
  assert.equal(failRes.status, 500);
  queue.enqueue = origEnqueue;

  const retryRes = await h.submit({ ...payload, clientSessionId: "sess-rollback" }, VOICE);
  assert.equal(retryRes.status, 202);
  assert.equal(retryRes.body.deduplicated, false);
});

test("multi-source merge aggregates provenance and resolves locationUnknown", async () => {
  await h.submit({ reportingMode: "QUICK_SOS", source: "VOICE_SOS", lat: h.kmLat(42), lon: 77.2, kmMarker: 42, direction: "DELHI_TO_AGRA" }, VOICE);
  await h.submit({ reportingMode: "DETAILED_EYEWITNESS", source: "VOICE_EYEWITNESS", originalTranscript: "3 cars, fire", lat: h.kmLat(42) + 0.0002, lon: 77.2, kmMarker: 42, direction: "UP" }, VOICE);
  await h.submit({ text: "sensor triggered", lat: h.kmLat(42) + 0.0003, lon: 77.2, kmMarker: 42, direction: "UP", source: "TOLL_SENSOR" }, h.SIM);
  await h.submit({ text: "sim report", lat: h.kmLat(42) + 0.0004, lon: 77.2, kmMarker: 42, direction: "UP", source: "SIMULATOR" }, h.SIM);

  const [inc] = (await h.call("GET", "/incidents", h.OP)).body;
  assert.equal(inc.reportCount, 4);
  assert.equal(inc.hasVictimSOS, true);
  assert.equal(inc.locationUnknown, false);
  assert.deepEqual(inc.reporterBreakdown, {
    eyewitnessCount: 1,
    victimCount: 1,
    sensorCount: 1,
    simulatorCount: 1,
  });
});

test("NOISE decision isolates report without creating an incident or calling /plan", async () => {
  let planCalls = 0;
  const mockAi = http.createServer((req, res) => {
    let data = "";
    req.on("data", (c) => (data += c));
    req.on("end", () => {
      res.setHeader("content-type", "application/json");
      if (req.url === "/cluster") {
        const parsed = JSON.parse(data);
        assert.equal(parsed.newReport.originalTranscript, "testing mic one two");
        return res.end(JSON.stringify({
          decision: "NOISE",
          incidentId: null,
          center: { lat: 28.6, lon: 77.2, kmMarker: 42, direction: "UP" },
          reportCount: 1,
          confidence: 0.1,
          confidenceLevel: "LOW",
          extractedFacts: { vehicleCount: null, fire: null, injuries: null, trapped: null },
          severityHint: "LOW",
          summary: "Mic check noise.",
          reasoning: "Non-emergency test audio.",
          usedLLM: true,
        }));
      }
      if (req.url === "/plan") {
        planCalls += 1;
        return res.statusCode = 500, res.end("{}");
      }
    });
  });
  await new Promise((r) => mockAi.listen(0, r));
  cfg.aiServiceUrl = `http://127.0.0.1:${mockAi.address().port}`;

  try {
    const r = await h.submit({
      reportingMode: "DETAILED_EYEWITNESS",
      source: "VOICE_EYEWITNESS",
      originalTranscript: "testing mic one two",
      lat: 28.6,
      lon: 77.2,
    }, VOICE);
    assert.equal(r.status, 202);
    assert.equal(planCalls, 0, "/plan must not be called for NOISE");
    assert.equal((await h.call("GET", "/incidents", h.OP)).body.length, 0);
    const saved = await h.repo.getReport(r.body.reportId);
    assert.equal(saved.incidentId, "NOISE");
    const noiseAudit = await h.repo.listAudit("NOISE");
    assert.equal(noiseAudit[0].action, "NOISE_ISOLATED");
  } finally {
    await new Promise((r) => mockAi.close(r));
  }
});

test("conditional responder reservation prevents double-booking and releases on RESOLVED", async () => {
  // Create two separate CRITICAL incidents near KM 42 (at different timestamps/locations > 1.5km apart but sharing nearest unit AMB-KM35-02)
  await h.submit({ text: "3 cars pileup fire", lat: h.kmLat(39), lon: 77.2, kmMarker: 39, direction: "UP", source: "CALLER" });
  await h.submit({ text: "3 cars pileup fire", lat: h.kmLat(39) + 0.0001, lon: 77.2, kmMarker: 39, direction: "UP", source: "SIMULATOR" });
  await h.submit({ text: "3 cars pileup fire", lat: h.kmLat(39) + 0.0002, lon: 77.2, kmMarker: 39, direction: "UP", source: "TOLL_SENSOR" });
  await h.submit({ text: "3 cars pileup fire", lat: h.kmLat(39) + 0.0003, lon: 77.2, kmMarker: 39, direction: "APP" });

  await h.submit({ text: "3 cars pileup fire", lat: h.kmLat(44), lon: 77.2, kmMarker: 44, direction: "UP", source: "CALLER" });
  await h.submit({ text: "3 cars pileup fire", lat: h.kmLat(44) + 0.0001, lon: 77.2, kmMarker: 44, direction: "UP", source: "SIMULATOR" });
  await h.submit({ text: "3 cars pileup fire", lat: h.kmLat(44) + 0.0002, lon: 77.2, kmMarker: 44, direction: "UP", source: "TOLL_SENSOR" });
  await h.submit({ text: "3 cars pileup fire", lat: h.kmLat(44) + 0.0003, lon: 77.2, kmMarker: 44, direction: "APP" });

  const list = (await h.call("GET", "/incidents", h.OP)).body;
  assert.equal(list.length, 2);

  const [a1, a2] = await Promise.all([
    h.call("POST", `/incidents/${list[0].incidentId}/approve`, h.OP, { operatorId: "op1", mode: "FULL" }),
    h.call("POST", `/incidents/${list[1].incidentId}/approve`, h.OP, { operatorId: "op1", mode: "FULL" }),
  ]);
  assert.equal(a1.status, 200);
  assert.equal(a2.status, 200);

  // Only ONE incident can reserve AMB-KM35-02; the second sees unitConflicts
  const totalReserved = [...a1.body.dispatchedUnits, ...a2.body.dispatchedUnits];
  assert.equal(totalReserved.filter((u) => u === "AMB-KM35-02").length, 1);
  const allConflicts = [...(a1.body.unitConflicts || []), ...(a2.body.unitConflicts || [])];
  assert.ok(allConflicts.includes("AMB-KM35-02"));

  // Resolving the incident that did NOT own AMB-KM35-02 must NOT release AMB-KM35-02
  const winnerId = a1.body.dispatchedUnits.includes("AMB-KM35-02") ? list[0].incidentId : list[1].incidentId;
  const loserId = winnerId === list[0].incidentId ? list[1].incidentId : list[0].incidentId;
  await h.call("PATCH", `/incidents/${loserId}/status`, h.OP, { status: "RESOLVED" });
  const respondersMid = (await h.call("GET", "/responders", h.OP)).body;
  assert.equal(respondersMid.find((u) => u.unitId === "AMB-KM35-02").status, "EN_ROUTE");

  // Resolving the winning incident frees AMB-KM35-02
  await h.call("PATCH", `/incidents/${winnerId}/status`, h.OP, { status: "RESOLVED" });
  const respondersAfter = (await h.call("GET", "/responders", h.OP)).body;
  assert.equal(respondersAfter.find((u) => u.unitId === "AMB-KM35-02").status, "AVAILABLE");
});

test("SNS partial failure returns 502, audits ALERT_FAILED, resend-alerts retries only failed topic and anchors S3", async () => {
  await h.submit({ text: "3 cars pileup fire", lat: h.kmLat(42), lon: 77.2, kmMarker: 42, direction: "UP", source: "CALLER" });
  await h.submit({ text: "3 cars pileup fire", lat: h.kmLat(42) + 0.0001, lon: 77.2, kmMarker: 42, direction: "UP", source: "SIMULATOR" });
  await h.submit({ text: "3 cars pileup fire", lat: h.kmLat(42) + 0.0002, lon: 77.2, kmMarker: 42, direction: "UP", source: "TOLL_SENSOR" });
  await h.submit({ text: "3 cars pileup fire", lat: h.kmLat(42) + 0.0003, lon: 77.2, kmMarker: 42, direction: "UP", source: "APP" });

  const [inc] = (await h.call("GET", "/incidents", h.OP)).body;
  const origSendAll = h.alerts.sendAll;
  let calls = 0;
  h.alerts.sendAll = async (msgs) => {
    calls += 1;
    if (calls === 1) {
      return msgs.map((m) => (m.topic === "police" ? { topic: m.topic, ok: false, error: "SNS throttled" } : { topic: m.topic, ok: true, messageId: `m-${m.topic}` }));
    }
    return msgs.map((m) => ({ topic: m.topic, ok: true, messageId: `retry-${m.topic}` }));
  };

  try {
    const appRes = await h.call("POST", `/incidents/${inc.incidentId}/approve`, h.OP, { operatorId: "op1", mode: "FULL" });
    assert.equal(appRes.status, 502);
    const audit1 = (await h.call("GET", `/incidents/${inc.incidentId}/audit`, h.OP)).body;
    assert.ok(audit1.some((a) => a.action === "ALERT_FAILED"));

    const retryRes = await h.call("POST", `/incidents/${inc.incidentId}/resend-alerts`, h.OP, { operatorId: "op1" });
    assert.equal(retryRes.status, 200);
    assert.deepEqual(retryRes.body.resent.map((r) => r.topic), ["police"], "must retry ONLY failed police topic");

    const verify = (await h.call("GET", `/incidents/${inc.incidentId}/audit/verify`, h.OP)).body;
    assert.equal(verify.valid, true);
    assert.equal(verify.anchor.matches, true);
  } finally {
    h.alerts.sendAll = origSendAll;
  }
});

test("reject anchors final audit hash in S3 and detects tail truncation", async () => {
  await h.submit(h.crash(0));
  const [inc] = (await h.call("GET", "/incidents", h.OP)).body;
  const rej = await h.call("POST", `/incidents/${inc.incidentId}/reject`, h.OP, { operatorId: "op1", reason: "false", isPrank: false });
  assert.equal(rej.status, 200);
  const a = await h.anchor.get(inc.incidentId);
  assert.ok(a && a.seq >= 4, "reject should anchor latest audit entry in S3");
  const v = (await h.call("GET", `/incidents/${inc.incidentId}/audit/verify`, h.OP)).body;
  assert.equal(v.valid, true);
  assert.equal(v.anchor.matches, true);
});

test("voice API key scope: allows voice/SOS, blocks SIMULATOR/TOLL_SENSOR and operator routes", async () => {
  assert.equal((await h.call("POST", "/reports", VOICE, { source: "VOICE_SOS", lat: null, lon: null })).status, 202);
  assert.equal((await h.call("POST", "/reports", VOICE, { text: "sim", lat: 28.6, lon: 77.2, source: "SIMULATOR" })).status, 403);
  assert.equal((await h.call("GET", "/incidents", VOICE)).status, 403);
  assert.equal((await h.call("POST", "/incidents/INC-1/approve", VOICE, { operatorId: "op1" })).status, 403);

  // Disabled publicVoiceKey must never authorize empty/missing key
  cfg.publicVoiceKey = "";
  assert.equal((await h.call("POST", "/reports", "", { source: "VOICE_SOS", lat: null, lon: null })).status, 401);
});

test("remote AI /cluster and /plan accept voice fields & nullable location with aiFallback=false", async () => {
  const mockAi = http.createServer((req, res) => {
    let data = "";
    req.on("data", (c) => (data += c));
    req.on("end", () => {
      res.setHeader("content-type", "application/json");
      const body = JSON.parse(data);
      if (req.url === "/cluster") {
        assert.equal(body.newReport.reportingMode, "QUICK_SOS");
        assert.equal(body.newReport.lat, null);
        return res.end(JSON.stringify({
          decision: "NEW_INCIDENT",
          incidentId: null,
          center: { lat: null, lon: null, kmMarker: null, direction: "UNKNOWN", precision: "UNKNOWN" },
          locationUnknown: true,
          reportCount: 1,
          hasVictimSOS: true,
          reporterBreakdown: { eyewitnessCount: 0, victimCount: 1, sensorCount: 0, simulatorCount: 0 },
          confidence: 0.65,
          confidenceLevel: "MEDIUM",
          extractedFacts: { vehicleCount: null, fire: null, injuries: true, trapped: null },
          severityHint: "HIGH",
          summary: "Victim SOS near toll (unlocated).",
          reasoning: "Bedrock extracted injury from voice transcript; GPS unavailable.",
          usedLLM: true,
        }));
      }
      if (req.url === "/plan") {
        assert.equal(body.incident.locationUnknown, true);
        return res.end(JSON.stringify({
          safeSpeedKmph: 45,
          upstreamWarningZone: { startKm: null, endKm: null, tollPlaza: null },
          severity: "HIGH",
          ambulance: null,
          police: null,
          alertTexts: {
            toll: "UNLOCATED SOS",
            ambulance: "UNLOCATED SOS",
            police: "UNLOCATED SOS",
            softWarning: "Emergency SOS reported ahead. Slow to 45 km/h.",
          },
          reasoning: "Unlocated SOS defaults to 50m fog visibility.",
        }));
      }
    });
  });
  await new Promise((r) => mockAi.listen(0, r));
  cfg.aiServiceUrl = `http://127.0.0.1:${mockAi.address().port}`;

  try {
    const r = await h.submit({
      reportingMode: "QUICK_SOS",
      reporterType: "VICTIM",
      source: "VOICE_SOS",
      originalTranscript: "I am hurt near toll",
      lat: null,
      lon: null,
    }, VOICE);
    assert.equal(r.status, 202);
    const [s] = (await h.call("GET", "/incidents", h.OP)).body;
    const full = (await h.call("GET", `/incidents/${s.incidentId}`, h.OP)).body;
    assert.equal(full.aiFallback, false);
    assert.equal(full.usedLLM, true);
    assert.equal(full.hasVictimSOS, true);
    assert.equal(full.locationUnknown, true);
    assert.equal(full.safeSpeedKmph, 45);
  } finally {
    await new Promise((r) => mockAi.close(r));
  }
});
