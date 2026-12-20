const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("http");

const h = require("./helpers");
const app = require("../src/app");
const queue = require("../src/queue");
const notificationService = require("../src/services/notifications");
const otpProvider = require("../src/services/otpProvider");

let server, baseUrl;
test.before(async () => {
  server = http.createServer(app);
  await new Promise((r) => server.listen(0, r));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});
test.after(async () => {
  await new Promise((r) => server.close(r));
});
test.beforeEach(() => {
  h.resetAll();
  notificationService._setDeliveryAdapter(null);
  otpProvider._setProvider(null);
});

async function req(method, path, { key = h.OP, headers = {}, body } = {}) {
  const r = await fetch(baseUrl + path, {
    method,
    headers: {
      "content-type": "application/json",
      ...(key ? { "x-api-key": key } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: r.status, body: await r.json().catch(() => ({})) };
}

async function createPendingKm42Incident({ reporterPhone = "+919876543210" } = {}) {
  const r1 = await req("POST", "/reports", {
    key: h.SIM,
    body: {
      text: "3 cars collided in dense fog near KM 42, injuries and trapped people, fire visible",
      lat: 28.636,
      lon: 77.2,
      kmMarker: 42,
      direction: "UP",
      source: "CALLER",
      reporterId: reporterPhone,
    },
  });
  assert.equal(r1.status, 202);
  const r2 = await req("POST", "/reports", {
    key: h.SIM,
    body: {
      text: "Dense fog pileup at KM 42, traffic stopped, ambulance needed",
      lat: 28.6362,
      lon: 77.2,
      kmMarker: 42,
      direction: "UP",
      source: "TOLL_SENSOR",
      reporterId: "SENSOR-KM42",
    },
  });
  assert.equal(r2.status, 202);
  await queue.drain();
  const list = await req("GET", "/incidents");
  assert.equal(list.status, 200);
  assert.ok(list.body.length >= 1);
  return list.body[0];
}

test("Approval dispatches Ambulance, Police, Toll, and consenting nearby Citizens with privacy & filtering", async () => {
  const incSummary = await createPendingKm42Incident({ reporterPhone: "+919811122233" });
  const detail = await req("GET", `/incidents/${incSummary.incidentId}`);
  const expectedAmb = detail.body.proposedUnits?.ambulance?.unitId;
  const expectedPol = detail.body.proposedUnits?.police?.unitId;
  const expectedToll = detail.body.upstreamWarningZone?.tollPlaza;
  assert.ok(expectedAmb, "incident should have proposed ambulance");
  assert.ok(expectedPol, "incident should have proposed police");
  assert.ok(expectedToll, "incident should have upstream warning zone toll plaza");

  const approveRes = await req("POST", `/incidents/${incSummary.incidentId}/approve`, {
    body: { operatorId: "op1", mode: "FULL" },
  });
  assert.equal(approveRes.status, 200);

  const ntfRes = await req("GET", `/notifications?incidentId=${incSummary.incidentId}`);
  assert.equal(ntfRes.status, 200);
  const { notifications, summary } = ntfRes.body;

  assert.equal(summary.total, 5); // 1 AMB + 1 POL + 1 TOL + 2 consenting nearby citizens (KM41, KM44)
  assert.equal(summary.delivered, 5);
  assert.equal(summary.failed, 0);
  assert.deepEqual(summary.byRecipientType, { AMBULANCE: 1, POLICE: 1, CITIZEN: 2, TOLL: 1 });

  // Correct Ambulance & Police selection
  const ambNtf = notifications.find((n) => n.recipientType === "AMBULANCE");
  const polNtf = notifications.find((n) => n.recipientType === "POLICE");
  const tollNtf = notifications.find((n) => n.recipientType === "TOLL");
  assert.equal(ambNtf.recipientId, expectedAmb);
  assert.equal(polNtf.recipientId, expectedPol);
  assert.equal(tollNtf.recipientLabel, expectedToll);

  // Nearby radius filtering & consent enforcement
  const citizenIds = notifications.filter((n) => n.recipientType === "CITIZEN").map((n) => n.recipientId).sort();
  assert.deepEqual(citizenIds, ["DEV-SIM-KM41", "DEV-SIM-KM44"]);
  assert.ok(!citizenIds.includes("DEV-SIM-KM60"), "citizen outside 10 km radius must be excluded");
  assert.ok(!citizenIds.includes("DEV-SIM-NOCONSENT"), "citizen without consent must be excluded");

  // Citizen privacy: never expose victim identity, phone number, or reporter ID
  for (const cNtf of notifications.filter((n) => n.recipientType === "CITIZEN")) {
    assert.ok(!cNtf.message.includes("+919811122233"));
    assert.ok(!cNtf.message.includes("9811122233"));
    assert.equal(cNtf.simulated, true);
    assert.ok(cNtf.metadata.distanceKm != null);
    assert.ok(cNtf.metadata.safeSpeedKmph != null);
    assert.ok(cNtf.metadata.safetyInstructions);
  }

  // Recipient inbox isolation
  const ambInbox = await req("GET", `/notifications/inbox/${expectedAmb}`);
  assert.equal(ambInbox.status, 200);
  assert.equal(ambInbox.body.notifications.length, 1);
  assert.equal(ambInbox.body.notifications[0].recipientId, expectedAmb);

  const km41Inbox = await req("GET", "/notifications/inbox/DEV-SIM-KM41");
  assert.equal(km41Inbox.status, 200);
  assert.equal(km41Inbox.body.notifications.length, 1);
  assert.equal(km41Inbox.body.notifications[0].recipientType, "CITIZEN");

  // Single notification detail endpoint
  const single = await req("GET", `/notifications/${ambNtf.notificationId}`);
  assert.equal(single.status, 200);
  assert.equal(single.body.notificationId, ambNtf.notificationId);

  // Recipients list endpoint
  const recRes = await req("GET", "/notifications/recipients");
  assert.equal(recRes.status, 200);
  assert.ok(recRes.body.recipients.some((r) => r.recipientId === "DEV-SIM-KM41" && r.consent === true));
  assert.ok(recRes.body.recipients.some((r) => r.recipientId === "DEV-SIM-NOCONSENT" && r.consent === false));
});

test("Rejection does not trigger dispatch notifications and resolved incidents do not duplicate dispatches", async () => {
  const inc1 = await createPendingKm42Incident();
  const rej = await req("POST", `/incidents/${inc1.incidentId}/reject`, {
    body: { operatorId: "op1", reason: "false alarm", isPrank: false },
  });
  assert.equal(rej.status, 200);

  const afterReject = await req("GET", `/notifications?incidentId=${inc1.incidentId}`);
  assert.equal(afterReject.body.summary.total, 0);

  // Second incident: approve -> resolve -> re-approve blocked (409) & no duplicate notifications
  h.resetAll();
  const inc2 = await createPendingKm42Incident();
  assert.equal((await req("POST", `/incidents/${inc2.incidentId}/approve`, { body: { operatorId: "op1", mode: "FULL" } })).status, 200);
  const countAfterApprove = (await req("GET", `/notifications?incidentId=${inc2.incidentId}`)).body.summary.total;
  assert.equal(countAfterApprove, 5);

  assert.equal((await req("PATCH", `/incidents/${inc2.incidentId}/status`, { body: { status: "RESOLVED" } })).status, 200);
  assert.equal((await req("POST", `/incidents/${inc2.incidentId}/approve`, { body: { operatorId: "op1", mode: "FULL" } })).status, 409);

  // Direct duplicate prevention check
  const incObj = await h.repo.getIncident(inc2.incidentId);
  const dupAttempt = await notificationService.dispatchIncidentNotifications(incObj, { mode: "FULL" });
  assert.equal(dupAttempt.length, 0);
  const countAfterResolve = (await req("GET", `/notifications?incidentId=${inc2.incidentId}`)).body.summary.total;
  assert.equal(countAfterResolve, countAfterApprove);
});

test("Toll recipient is omitted when no valid warning zone or toll plaza exists, and failed delivery is recorded", async () => {
  // Unlocated Quick SOS has no upstreamWarningZone.startKm/endKm or tollPlaza -> no fake toll recipient
  const sos = await req("POST", "/reports", {
    key: h.SIM,
    body: {
      source: "VOICE_SOS",
      reportingMode: "QUICK_SOS",
      reporterType: "VICTIM",
      text: "car flipped help",
      lat: null,
      lon: null,
    },
  });
  assert.equal(sos.status, 202);
  await queue.drain();
  const inc = (await req("GET", "/incidents")).body[0];

  notificationService._setDeliveryAdapter({
    async deliver(n) {
      if (n.recipientType === "AMBULANCE") {
        return { status: "FAILED", deliveredAt: null, failureReason: "simulated channel timeout" };
      }
      return { status: "DELIVERED", deliveredAt: new Date().toISOString(), failureReason: null };
    },
  });

  // Soft warning on unlocated SOS
  const appRes = await req("POST", `/incidents/${inc.incidentId}/approve`, {
    body: { operatorId: "op1", mode: "SOFT_WARNING" },
  });
  assert.equal(appRes.status, 200);

  const ntfRes = await req("GET", `/notifications?incidentId=${inc.incidentId}`);
  assert.equal(ntfRes.body.summary.byRecipientType.TOLL, 0, "must not fabricate toll recipient");

  // Also test failed delivery status filter on a located incident
  h.resetAll();
  notificationService._setDeliveryAdapter({
    async deliver(n) {
      if (n.recipientType === "AMBULANCE") {
        return { status: "FAILED", deliveredAt: null, failureReason: "simulated channel timeout" };
      }
      return { status: "DELIVERED", deliveredAt: new Date().toISOString(), failureReason: null };
    },
  });
  const inc2 = await createPendingKm42Incident();
  assert.equal((await req("POST", `/incidents/${inc2.incidentId}/approve`, { body: { operatorId: "op1", mode: "FULL" } })).status, 200);

  const failedList = await req("GET", `/notifications?incidentId=${inc2.incidentId}&status=FAILED`);
  assert.equal(failedList.status, 200);
  assert.equal(failedList.body.summary.total, 1);
  assert.equal(failedList.body.notifications[0].recipientType, "AMBULANCE");
  assert.equal(failedList.body.notifications[0].deliveredAt, null);
  assert.equal(failedList.body.notifications[0].failureReason, "simulated channel timeout");
});

test("Citizen inbox endpoint isolates citizen auth from responder inboxes", async () => {
  let lastOtp = null;
  otpProvider._setProvider({ async sendOtp(_p, otp) { lastOtp = otp; return { ok: true, configured: true }; } });
  await req("POST", "/auth/request-otp", { key: null, body: { phoneNumber: "+919877777777" } });
  const ver = await req("POST", "/auth/verify-otp", { key: null, body: { phoneNumber: "+919877777777", otp: lastOtp } });
  const token = ver.body.accessToken;

  const inc = await createPendingKm42Incident();
  await req("POST", `/incidents/${inc.incidentId}/approve`, { body: { operatorId: "op1", mode: "FULL" } });

  // Citizen can read simulated citizen inbox
  const okRes = await req("GET", "/notifications/inbox/DEV-SIM-KM41", {
    key: null,
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(okRes.status, 200);
  assert.equal(okRes.body.notifications.length, 1);

  // Citizen cannot read ambulance inbox or operator /notifications list
  const forbiddenInbox = await req("GET", "/notifications/inbox/AMB-KM35-02", {
    key: null,
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(forbiddenInbox.status, 403);

  const forbiddenList = await req("GET", "/notifications", {
    key: null,
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(forbiddenList.status, 403);
});
