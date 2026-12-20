const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const http = require("http");
const h = require("./helpers");
const cfg = require("../src/config");
const queue = require("../src/queue");
const otpProvider = require("../src/services/otpProvider");
const speechProvider = require("../src/services/speechProvider");
const authService = require("../src/services/auth");

let baseUrl;
let server;

async function req(method, pathUrl, { headers = {}, body } = {}) {
  const isForm = body instanceof FormData;
  const r = await fetch(baseUrl + pathUrl, {
    method,
    headers: {
      ...(!isForm && body !== undefined ? { "content-type": "application/json" } : {}),
      ...headers,
    },
    body: isForm ? body : body !== undefined ? JSON.stringify(body) : undefined,
  });
  return { status: r.status, body: await r.json().catch(() => ({})) };
}

async function loginCitizen(phoneNumber = "+919876543210") {
  let capturedOtp = null;
  otpProvider._setProvider({
    async sendOtp(_phone, otp) {
      capturedOtp = otp;
      return { ok: true, configured: true };
    },
  });
  const r1 = await req("POST", "/auth/request-otp", { body: { phoneNumber } });
  assert.equal(r1.status, 200);
  assert.equal(r1.body.otpSent, true);
  assert.ok(capturedOtp);
  const r2 = await req("POST", "/auth/verify-otp", { body: { phoneNumber, otp: capturedOtp } });
  assert.equal(r2.status, 200);
  assert.ok(r2.body.accessToken);
  return r2.body.accessToken;
}

before(async () => {
  const app = require("../src/app");
  server = http.createServer(app);
  await new Promise((r) => server.listen(0, r));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(() => new Promise((r) => server.close(r)));

beforeEach(() => {
  cfg.aiServiceUrl = "";
  cfg.storage = "memory";
  cfg.jwtSecret = "local-dev-only-jwt-secret-minimum-32-chars";
  cfg.citizenIncidentRadiusKm = 10;
  cfg.otpCooldownMs = 30000;
  cfg.otpTtlMs = 300000;
  cfg.otpMaxAttempts = 5;
  cfg.otpIpMaxRequests = 15;
  cfg.otpVerifyIpMaxRequests = 25;
  cfg.otpIpWindowMs = 15 * 60 * 1000;
  cfg.speechProvider = "none";
  cfg.speechMaxBytes = 10 * 1024 * 1024;
  otpProvider._setProvider(null);
  speechProvider._setProvider(null);
  h.resetAll();
});

// ==================== 1. REPORT IDEMPOTENCY ====================
test("POST /reports supports Idempotency-Key header, body idempotencyKey, mismatch 400, and returns incidentId", async () => {
  const token = await loginCitizen("+919811111111");

  // Header Idempotency-Key
  const p1 = {
    reportingMode: "QUICK_SOS",
    source: "VOICE_SOS",
    lat: 28.636,
    lon: 77.2,
    reporterId: "spoofed-client-id", // must be overridden by JWT sub
  };
  const first = await req("POST", "/reports", {
    headers: { Authorization: `Bearer ${token}`, "Idempotency-Key": "android-key-1" },
    body: p1,
  });
  await queue.drain();
  assert.equal(first.status, 202);
  assert.equal(first.body.deduplicated, false);

  const dup = await req("POST", "/reports", {
    headers: { Authorization: `Bearer ${token}`, "Idempotency-Key": "android-key-1" },
    body: p1,
  });
  assert.equal(dup.status, 200);
  assert.equal(dup.body.deduplicated, true);
  assert.equal(dup.body.reportId, first.body.reportId);
  assert.ok(dup.body.incidentId && dup.body.incidentId.startsWith("INC-2026-"));

  // Reporter ID came from JWT, never client-supplied
  const saved = await h.repo.getReport(first.body.reportId);
  assert.notEqual(saved.reporterId, "spoofed-client-id");
  assert.ok(saved.reporterId.startsWith("USR-"));

  // Body idempotencyKey
  const b1 = await req("POST", "/reports", {
    headers: { Authorization: `Bearer ${token}` },
    body: { ...p1, idempotencyKey: "body-key-2" },
  });
  await queue.drain();
  assert.equal(b1.status, 202);
  const b2 = await req("POST", "/reports", {
    headers: { Authorization: `Bearer ${token}` },
    body: { ...p1, idempotencyKey: "body-key-2" },
  });
  assert.equal(b2.status, 200);
  assert.equal(b2.body.reportId, b1.body.reportId);

  // Mismatched header & body keys -> 400
  const mismatch = await req("POST", "/reports", {
    headers: { Authorization: `Bearer ${token}`, "Idempotency-Key": "key-a" },
    body: { ...p1, idempotencyKey: "key-b" },
  });
  assert.equal(mismatch.status, 400);
});

// ==================== 2. CITIZEN NEARBY INCIDENTS ====================
test("GET /incidents citizen nearby filtering, radius, verified flag, public field filtering, and /incidents/:id", async () => {
  const token = await loginCitizen("+919822222222");

  // Create incident near KM 42 (lat ~ 28.636, lon 77.2) with PII/transcripts
  const near = await req("POST", "/reports", {
    headers: { "x-api-key": h.SIM },
    body: {
      reportingMode: "DETAILED_EYEWITNESS",
      source: "VOICE_EYEWITNESS",
      originalTranscript: "My phone is 9999999999 and 3 cars crashed with fire",
      lat: 28.636,
      lon: 77.2,
      kmMarker: 42,
      direction: "UP",
      reporterId: "private-reporter-id",
    },
  });
  await queue.drain();
  assert.equal(near.status, 202);

  // Create incident far away (~50 km north, outside 10 km radius)
  await req("POST", "/reports", {
    headers: { "x-api-key": h.SIM },
    body: {
      text: "far crash",
      lat: 29.1,
      lon: 77.2,
      kmMarker: 93,
      direction: "UP",
      source: "SIMULATOR",
    },
  });
  await queue.drain();

  // Missing location -> 400 (never exposes all incidents)
  const missingLoc = await req("GET", "/incidents", { headers: { Authorization: `Bearer ${token}` } });
  assert.equal(missingLoc.status, 400);

  // Missing locationConsent -> 400 (even when lat & lng are supplied)
  const missingConsent = await req("GET", "/incidents?lat=28.636&lng=77.2", {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(missingConsent.status, 400);

  // Explicit consent=false -> 400
  const noConsent = await req("GET", "/incidents?lat=28.636&lng=77.2&locationConsent=false", {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(noConsent.status, 400);

  // Invalid coordinates -> 400
  const badLat = await req("GET", "/incidents?lat=95&lng=77.2&locationConsent=true", { headers: { Authorization: `Bearer ${token}` } });
  assert.equal(badLat.status, 400);

  // Valid citizen query within 10 km with locationConsent=true
  const listRes = await req("GET", "/incidents?lat=28.64&lng=77.2&locationConsent=true", { headers: { Authorization: `Bearer ${token}` } });
  assert.equal(listRes.status, 200);
  assert.equal(listRes.body.length, 1);
  const item = listRes.body[0];
  assert.equal(item.verified, false, "unapproved incident must have verified=false");
  assert.ok(item.distanceKm <= 10);

  // Ensure NO private / operator-only fields leaked
  for (const forbidden of [
    "reports",
    "originalTranscript",
    "reporters",
    "flaggedReporterPresent",
    "aiReasoning",
    "planReasoning",
    "proposedUnits",
    "dispatchedUnits",
    "alertTexts",
    "approvedBy",
    "usedLLM",
    "aiFallback",
  ]) {
    assert.equal(item[forbidden], undefined, `citizen payload must not include ${forbidden}`);
  }

  // Operator approves (SOFT_WARNING since 1 report = LOW confidence) -> verified becomes true
  const appRes = await req("POST", `/incidents/${item.incidentId}/approve`, {
    headers: { "x-api-key": h.OP },
    body: { operatorId: "op1", mode: "SOFT_WARNING" },
  });
  assert.equal(appRes.status, 200);

  const detailRes = await req("GET", `/incidents/${item.incidentId}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(detailRes.status, 200);
  assert.equal(detailRes.body.verified, true);
  assert.equal(detailRes.body.reports, undefined);
  assert.equal(detailRes.body.approvedBy, undefined);

  // Operator permissions preserved
  const opList = await req("GET", "/incidents", { headers: { "x-api-key": h.OP } });
  assert.equal(opList.status, 200);
  assert.equal(opList.body.length, 2);

  // FALSE_ALARM incident returns 404 to citizen
  const farId = opList.body.find((x) => x.incidentId !== item.incidentId).incidentId;
  await req("POST", `/incidents/${farId}/reject`, {
    headers: { "x-api-key": h.OP },
    body: { operatorId: "op1", reason: "false", isPrank: false },
  });
  const falseAlarmForCitizen = await req("GET", `/incidents/${farId}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(falseAlarmForCitizen.status, 404);
});

// ==================== 3. AUTHENTICATION (OTP + JWT + ROLES) ====================
test("OTP auth: unconfigured 503, cooldown, wrong OTP, max attempts, expiry, JWT, logout, and role isolation", async () => {
  // Unconfigured provider returns 503, never pretends OTP was sent
  const origOtpProvider = cfg.otpProvider;
  cfg.otpProvider = "none";
  const unconf = await req("POST", "/auth/request-otp", { body: { phoneNumber: "+919833333333" } });
  cfg.otpProvider = origOtpProvider;
  assert.equal(unconf.status, 503);

  let lastOtp = null;
  otpProvider._setProvider({
    async sendOtp(_p, otp) { lastOtp = otp; return { ok: true, configured: true }; },
  });

  // Request OTP
  const r1 = await req("POST", "/auth/request-otp", { body: { phoneNumber: "9833333333" } });
  assert.equal(r1.status, 200);
  assert.equal(r1.body.otpSent, true);
  assert.equal(r1.body.otp, undefined, "OTP must never be returned in response");

  // Stored OTP must be hashed, never plaintext
  const storedOtp = await h.repo.getOtp("+919833333333");
  assert.ok(storedOtp.otpHash && storedOtp.otpHash !== lastOtp);

  // Resend cooldown -> 429
  const cool = await req("POST", "/auth/request-otp", { body: { phoneNumber: "+919833333333" } });
  assert.equal(cool.status, 429);

  // Wrong OTP increments attempts -> 401; hitting maxAttempts -> 429
  cfg.otpMaxAttempts = 2;
  const w1 = await req("POST", "/auth/verify-otp", { body: { phoneNumber: "+919833333333", otp: "000000" } });
  assert.equal(w1.status, 401);
  const w2 = await req("POST", "/auth/verify-otp", { body: { phoneNumber: "+919833333333", otp: "000000" } });
  assert.equal(w2.status, 401);
  const w3 = await req("POST", "/auth/verify-otp", { body: { phoneNumber: "+919833333333", otp: lastOtp } });
  assert.equal(w3.status, 429);

  // Expired OTP -> 401
  cfg.otpCooldownMs = 0;
  cfg.otpMaxAttempts = 5;
  await req("POST", "/auth/request-otp", { body: { phoneNumber: "+919844444444" } });
  const expRec = await h.repo.getOtp("+919844444444");
  expRec.expiresAtMs = Date.now() - 1000;
  await h.repo.putOtp(expRec);
  const expVerify = await req("POST", "/auth/verify-otp", { body: { phoneNumber: "+919844444444", otp: lastOtp } });
  assert.equal(expVerify.status, 401);

  // Fresh login + role isolation across ALL operator routes + logout invalidation
  const token = await loginCitizen("+919855555555");
  for (const [m, p, b] of [
    ["GET", "/responders"],
    ["GET", "/fog"],
    ["POST", "/fog", { segmentId: "SEG-30-50", visibilityMeters: 50 }],
    ["GET", "/flagged"],
    ["GET", "/incidents/INC-1/audit"],
    ["GET", "/incidents/INC-1/audit/verify"],
    ["POST", "/incidents/INC-1/approve", { operatorId: "citizen", mode: "FULL" }],
    ["POST", "/incidents/INC-1/reject", { operatorId: "citizen", reason: "x", isPrank: false }],
    ["POST", "/incidents/INC-1/resend-alerts", { operatorId: "citizen" }],
    ["PATCH", "/incidents/INC-1/status", { status: "RESOLVED" }],
  ]) {
    const r = await req(m, p, { headers: { Authorization: `Bearer ${token}` }, body: b });
    assert.equal(r.status, 403, `citizen must get 403 on ${m} ${p}`);
  }

  // Expired JWT -> 401
  const origTtl = cfg.jwtTtlSec;
  cfg.jwtTtlSec = -10;
  const expiredToken = authService.signJwt({ sub: "USR-1", jti: "jti-exp", role: "citizen" });
  cfg.jwtTtlSec = origTtl;
  const expJwtRes = await req("GET", "/incidents?lat=28.6&lng=77.2&locationConsent=true", {
    headers: { Authorization: `Bearer ${expiredToken}` },
  });
  assert.equal(expJwtRes.status, 401);

  // Logout invalidates session immediately
  const out = await req("POST", "/auth/logout", { headers: { Authorization: `Bearer ${token}` } });
  assert.equal(out.status, 200);
  const afterLogout = await req("GET", "/incidents?lat=28.6&lng=77.2&locationConsent=true", {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(afterLogout.status, 401);
});

test("Application-level OTP rate limiting and strict JWT_SECRET validation", async () => {
  otpProvider._setProvider({ async sendOtp() { return { ok: true, configured: true }; } });

  // IP-based rate limit on request-otp across distinct phone numbers + Retry-After header
  cfg.otpIpMaxRequests = 2;
  assert.equal((await req("POST", "/auth/request-otp", { body: { phoneNumber: "+919800000001" } })).status, 200);
  assert.equal((await req("POST", "/auth/request-otp", { body: { phoneNumber: "+919800000002" } })).status, 200);
  const rateLimitedReqRaw = await fetch(baseUrl + "/auth/request-otp", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ phoneNumber: "+919800000003" }),
  });
  assert.equal(rateLimitedReqRaw.status, 429);
  assert.ok(Number(rateLimitedReqRaw.headers.get("retry-after")) >= 1, "429 must include Retry-After header");

  // Concurrent requests enforce exact limit without race conditions
  h.resetAll();
  cfg.otpIpMaxRequests = 3;
  const concurrent = await Promise.all(
    [1, 2, 3, 4, 5, 6].map((n) => req("POST", "/auth/request-otp", { body: { phoneNumber: `+91980000010${n}` } }))
  );
  assert.equal(concurrent.filter((r) => r.status === 200).length, 3);
  assert.equal(concurrent.filter((r) => r.status === 429).length, 3);

  // Rate-limit window expiry resets counter cleanly
  h.resetAll();
  cfg.otpIpMaxRequests = 1;
  cfg.otpIpWindowMs = 60;
  assert.equal((await req("POST", "/auth/request-otp", { body: { phoneNumber: "+919800000201" } })).status, 200);
  assert.equal((await req("POST", "/auth/request-otp", { body: { phoneNumber: "+919800000202" } })).status, 429);
  await new Promise((r) => setTimeout(r, 90));
  assert.equal((await req("POST", "/auth/request-otp", { body: { phoneNumber: "+919800000203" } })).status, 200);
  cfg.otpIpWindowMs = 15 * 60 * 1000;

  // IP-based rate limit on verify-otp
  h.resetAll();
  cfg.otpVerifyIpMaxRequests = 2;
  assert.equal((await req("POST", "/auth/verify-otp", { body: { phoneNumber: "+919800000001", otp: "111111" } })).status, 401);
  assert.equal((await req("POST", "/auth/verify-otp", { body: { phoneNumber: "+919800000002", otp: "111111" } })).status, 401);
  const rateLimitedVerify = await req("POST", "/auth/verify-otp", { body: { phoneNumber: "+919800000001", otp: "111111" } });
  assert.equal(rateLimitedVerify.status, 429);

  // Missing or short JWT_SECRET is refused
  const validTok = authService.signJwt({ sub: "USR-1", jti: "j-1", role: "citizen" });
  cfg.jwtSecret = "";
  assert.throws(() => authService.signJwt({ sub: "USR-1", jti: "j-1", role: "citizen" }), /JWT_SECRET/);
  assert.throws(() => authService.verifyJwt(validTok), /JWT_SECRET/);

  cfg.jwtSecret = "too-short";
  assert.throws(() => authService.signJwt({ sub: "USR-1", jti: "j-1", role: "citizen" }), /JWT_SECRET/);

  // Placeholder dev secret is refused in dynamo / production mode
  cfg.jwtSecret = "local-dev-only-jwt-secret-minimum-32-chars";
  cfg.storage = "dynamo";
  assert.throws(() => authService.signJwt({ sub: "USR-1", jti: "j-1", role: "citizen" }), /placeholder/);
  cfg.storage = "memory";
});

// ==================== 4. DEVICES, PREFERENCES & LOCATION ====================
test("Device registration, duplicate/rotation, ownership isolation, preferences, and location consent", async () => {
  const tokenA = await loginCitizen("+919866666666");
  const tokenB = await loginCitizen("+919877777777");

  const reg1 = await req("POST", "/devices/register", {
    headers: { Authorization: `Bearer ${tokenA}` },
    body: { fcmToken: "fcm-token-userA-001", platform: "android", appVersion: "1.0.0" },
  });
  assert.equal(reg1.status, 201);
  assert.ok(reg1.body.deviceId);
  assert.equal(reg1.body.fcmToken, undefined);

  // Duplicate token returns same deviceId
  const regDup = await req("POST", "/devices/register", {
    headers: { Authorization: `Bearer ${tokenA}` },
    body: { fcmToken: "fcm-token-userA-001", platform: "android", appVersion: "1.0.1" },
  });
  assert.equal(regDup.status, 200);
  assert.equal(regDup.body.deviceId, reg1.body.deviceId);

  // Token rotation
  const regRot = await req("POST", "/devices/register", {
    headers: { Authorization: `Bearer ${tokenA}` },
    body: { deviceId: reg1.body.deviceId, fcmToken: "fcm-token-userA-002", platform: "android", appVersion: "1.0.2" },
  });
  assert.equal(regRot.status, 200);
  assert.equal(regRot.body.deviceId, reg1.body.deviceId);

  // Token-hash collision across different owners must return 409 and NOT delete/transfer user A's device
  const collision = await req("POST", "/devices/register", {
    headers: { Authorization: `Bearer ${tokenB}` },
    body: { fcmToken: "fcm-token-userA-002", platform: "android", appVersion: "1.0.0" },
  });
  assert.equal(collision.status, 409);

  // Preference update (own device) — confirms user A's device is still intact after collision attempt
  const prefOk = await req("PATCH", `/devices/${reg1.body.deviceId}/preferences`, {
    headers: { Authorization: `Bearer ${tokenA}` },
    body: { pushAlertsEnabled: false, smsAlertsEnabled: true },
  });
  assert.equal(prefOk.status, 200);
  assert.equal(prefOk.body.pushAlertsEnabled, false);
  assert.equal(prefOk.body.smsAlertsEnabled, true);
  assert.equal(prefOk.body.fcmToken, undefined);

  // Unauthorized preference update & deletion by user B -> 403
  const prefOther = await req("PATCH", `/devices/${reg1.body.deviceId}/preferences`, {
    headers: { Authorization: `Bearer ${tokenB}` },
    body: { pushAlertsEnabled: true, smsAlertsEnabled: false },
  });
  assert.equal(prefOther.status, 403);

  const delOther = await req("DELETE", `/devices/${reg1.body.deviceId}`, {
    headers: { Authorization: `Bearer ${tokenB}` },
  });
  assert.equal(delOther.status, 403);

  // Location consent (missing -> 400, false -> 400, true -> 200) & coordinate validation
  const badLoc = await req("POST", "/devices/location", {
    headers: { Authorization: `Bearer ${tokenA}` },
    body: { latitude: 120, longitude: 77.2, capturedAtIso: new Date().toISOString(), consent: true },
  });
  assert.equal(badLoc.status, 400);

  const missingLocConsent = await req("POST", "/devices/location", {
    headers: { Authorization: `Bearer ${tokenA}` },
    body: { latitude: 28.63, longitude: 77.2, accuracyMeters: 12, capturedAtIso: new Date().toISOString() },
  });
  assert.equal(missingLocConsent.status, 400);

  const deniedLoc = await req("POST", "/devices/location", {
    headers: { Authorization: `Bearer ${tokenA}` },
    body: { latitude: 28.63, longitude: 77.2, capturedAtIso: new Date().toISOString(), consent: false },
  });
  assert.equal(deniedLoc.status, 400);

  const okLoc = await req("POST", "/devices/location", {
    headers: { Authorization: `Bearer ${tokenA}` },
    body: { latitude: 28.63, longitude: 77.2, accuracyMeters: 12, capturedAtIso: new Date().toISOString(), consent: true },
  });
  assert.equal(okLoc.status, 200);
  assert.equal(okLoc.body.saved, true);

  // Own device deletion on logout
  const delOwn = await req("DELETE", `/devices/${reg1.body.deviceId}`, {
    headers: { Authorization: `Bearer ${tokenA}` },
  });
  assert.equal(delOwn.status, 200);
});

// ==================== 5. SPEECH TRANSCRIPTION ====================
test("POST /speech/transcribe validates audio/language, cleans temp files, and handles provider errors", async () => {
  const token = await loginCitizen("+919888888888");
  const countTmpDirs = () => fs.readdirSync(os.tmpdir()).filter((n) => n.startsWith("nw-speech-")).length;
  const baseTmpCount = countTmpDirs();

  // Provider unconfigured -> 503 (never fabricates)
  const formUnconf = new FormData();
  formUnconf.append("language", "en");
  formUnconf.append("file", new Blob([Buffer.from("fake-audio")], { type: "audio/mp4" }), "clip.m4a");
  const resUnconf = await req("POST", "/speech/transcribe", {
    headers: { Authorization: `Bearer ${token}` },
    body: formUnconf,
  });
  assert.equal(resUnconf.status, 503);
  assert.equal(countTmpDirs(), baseTmpCount);

  // Valid English & Hindi transcription
  speechProvider._setProvider({
    async transcribe({ filePath, language }) {
      assert.ok(fs.existsSync(filePath), "temp file should exist during transcription");
      return { transcript: language === "hi" ? "KM 42 के पास दुर्घटना" : "3 cars collided near KM 42" };
    },
  });

  const formEn = new FormData();
  formEn.append("language", "en");
  formEn.append("file", new Blob([Buffer.from("audio-en")], { type: "audio/mpeg" }), "en.mp3");
  const resEn = await req("POST", "/speech/transcribe", { headers: { Authorization: `Bearer ${token}` }, body: formEn });
  assert.equal(resEn.status, 200);
  assert.equal(resEn.body.transcript, "3 cars collided near KM 42");
  assert.equal(countTmpDirs(), baseTmpCount, "temp dir must be cleaned up after English upload");

  const formHi = new FormData();
  formHi.append("language", "hi");
  formHi.append("file", new Blob([Buffer.from("audio-hi")], { type: "audio/wav" }), "hi.wav");
  const resHi = await req("POST", "/speech/transcribe", { headers: { Authorization: `Bearer ${token}` }, body: formHi });
  assert.equal(resHi.status, 200);
  assert.equal(resHi.body.transcript, "KM 42 के पास दुर्घटना");
  assert.equal(countTmpDirs(), baseTmpCount, "temp dir must be cleaned up after Hindi upload");

  // Missing file -> 400
  const formNoFile = new FormData();
  formNoFile.append("language", "en");
  assert.equal((await req("POST", "/speech/transcribe", { headers: { Authorization: `Bearer ${token}` }, body: formNoFile })).status, 400);

  // Invalid MIME type -> 400
  const formBadMime = new FormData();
  formBadMime.append("language", "en");
  formBadMime.append("file", new Blob([Buffer.from("png")], { type: "image/png" }), "bad.png");
  assert.equal((await req("POST", "/speech/transcribe", { headers: { Authorization: `Bearer ${token}` }, body: formBadMime })).status, 400);

  // Oversized upload -> 413
  cfg.speechMaxBytes = 10;
  const formBig = new FormData();
  formBig.append("language", "en");
  formBig.append("file", new Blob([Buffer.alloc(32, 1)], { type: "audio/mpeg" }), "big.mp3");
  assert.equal((await req("POST", "/speech/transcribe", { headers: { Authorization: `Bearer ${token}` }, body: formBig })).status, 413);
  cfg.speechMaxBytes = 10 * 1024 * 1024;

  // Provider failure cleans up temp directory and returns 502
  speechProvider._setProvider({
    async transcribe() {
      throw new speechProvider.SpeechError(502, "upstream STT failed");
    },
  });
  const formFail = new FormData();
  formFail.append("language", "en");
  formFail.append("file", new Blob([Buffer.from("audio-fail")], { type: "audio/mpeg" }), "fail.mp3");
  const resFail = await req("POST", "/speech/transcribe", { headers: { Authorization: `Bearer ${token}` }, body: formFail });
  assert.equal(resFail.status, 502);
  assert.equal(countTmpDirs(), baseTmpCount, "temp dir must be cleaned up even on provider error");
});

test("OTP dev simulator: logs OTP in local dev, blocked in production/dynamo, and preserves SNS provider", async () => {
  otpProvider._setProvider(null);
  const origOtpProvider = cfg.otpProvider;
  const origStorage = cfg.storage;
  const origNodeEnv = process.env.NODE_ENV;
  const origEnvStorage = process.env.STORAGE;
  const origConsoleLog = console.log;

  try {
    cfg.otpProvider = "dev";
    cfg.storage = "memory";
    process.env.NODE_ENV = "development";
    delete process.env.STORAGE;

    const logs = [];
    console.log = (...args) => { logs.push(args.join(" ")); };

    const reqRes = await req("POST", "/auth/request-otp", { body: { phoneNumber: "+919866666666" } });
    assert.equal(reqRes.status, 200);
    assert.equal(reqRes.body.otpSent, true);
    assert.equal(reqRes.body.otp, undefined);

    const simLine = logs.find((l) => l.startsWith("[OTP-SIMULATOR] Phone: +919866666666 | OTP: "));
    assert.ok(simLine, "dev simulator must log [OTP-SIMULATOR] Phone: +91XXXXXXXXXX | OTP: XXXXXX");
    const match = simLine.match(/OTP:\s*(\d{6})$/);
    assert.ok(match, "logged OTP must be a 6-digit code");
    const otp = match[1];

    const verifyRes = await req("POST", "/auth/verify-otp", {
      body: { phoneNumber: "+919866666666", otp },
    });
    assert.equal(verifyRes.status, 200);
    assert.ok(verifyRes.body.accessToken);

    const outRes = await req("POST", "/auth/logout", {
      headers: { Authorization: `Bearer ${verifyRes.body.accessToken}` },
    });
    assert.equal(outRes.status, 200);

    // Blocked when NODE_ENV=production
    process.env.NODE_ENV = "production";
    const prodRes = await req("POST", "/auth/request-otp", { body: { phoneNumber: "+919866666667" } });
    assert.equal(prodRes.status, 503);

    // Blocked when STORAGE=dynamo
    process.env.NODE_ENV = "development";
    process.env.STORAGE = "dynamo";
    const dynEnvRes = await req("POST", "/auth/request-otp", { body: { phoneNumber: "+919866666668" } });
    assert.equal(dynEnvRes.status, 503);

    delete process.env.STORAGE;
    cfg.storage = "dynamo";
    const dynCfgRes = await req("POST", "/auth/request-otp", { body: { phoneNumber: "+919866666669" } });
    assert.equal(dynCfgRes.status, 503);

    // SNS provider remains functional: unconfigured DLT -> 503; configured DLT -> calls SNS PublishCommand
    cfg.storage = "memory";
    cfg.otpProvider = "sns";
    const snsUnconf = await req("POST", "/auth/request-otp", { body: { phoneNumber: "+919866666670" } });
    assert.equal(snsUnconf.status, 503);

    const { SNSClient } = require("@aws-sdk/client-sns");
    const origSnsSend = SNSClient.prototype.send;
    const origEntity = process.env.SNS_DLT_ENTITY_ID;
    const origTemplate = process.env.SNS_DLT_TEMPLATE_ID;
    const origSender = process.env.SNS_SENDER_ID;
    try {
      process.env.SNS_DLT_ENTITY_ID = "entity-1";
      process.env.SNS_DLT_TEMPLATE_ID = "tpl-1";
      process.env.SNS_SENDER_ID = "NGTWCH";
      let snsCalled = false;
      SNSClient.prototype.send = async () => {
        snsCalled = true;
        return { MessageId: "sns-msg-1" };
      };
      const snsOk = await req("POST", "/auth/request-otp", { body: { phoneNumber: "+919866666671" } });
      assert.equal(snsOk.status, 200);
      assert.equal(snsOk.body.otpSent, true);
      assert.equal(snsCalled, true);
    } finally {
      SNSClient.prototype.send = origSnsSend;
      if (origEntity === undefined) delete process.env.SNS_DLT_ENTITY_ID; else process.env.SNS_DLT_ENTITY_ID = origEntity;
      if (origTemplate === undefined) delete process.env.SNS_DLT_TEMPLATE_ID; else process.env.SNS_DLT_TEMPLATE_ID = origTemplate;
      if (origSender === undefined) delete process.env.SNS_SENDER_ID; else process.env.SNS_SENDER_ID = origSender;
    }
  } finally {
    console.log = origConsoleLog;
    cfg.otpProvider = origOtpProvider;
    cfg.storage = origStorage;
    if (origNodeEnv === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = origNodeEnv;
    if (origEnvStorage === undefined) delete process.env.STORAGE; else process.env.STORAGE = origEnvStorage;
  }
});
