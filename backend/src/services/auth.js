// Citizen Phone OTP authentication and HMAC-SHA256 JWT management.
// OTPs are cryptographically generated, salted, and stored only as hashes.
const crypto = require("crypto");
const cfg = require("../config");
const repo = require("../repo");
const otpProvider = require("./otpProvider");
const { ConflictError } = require("../errors");

class AuthError extends Error {
  constructor(status, message) {
    super(message);
    this.name = "AuthError";
    this.status = status;
  }
}

function normalizeIndianPhone(raw) {
  if (typeof raw !== "string") throw new AuthError(400, "invalid phoneNumber");
  const cleaned = raw.replace(/[\s()-]/g, "");
  let digits = cleaned;
  if (digits.startsWith("+91")) digits = digits.slice(3);
  else if (digits.startsWith("91") && digits.length === 12) digits = digits.slice(2);
  else if (digits.startsWith("0") && digits.length === 11) digits = digits.slice(1);
  if (!/^[6-9]\d{9}$/.test(digits)) {
    throw new AuthError(400, "phoneNumber must be a valid 10-digit Indian mobile number");
  }
  return `+91${digits}`;
}

function deriveUserId(phone) {
  return "USR-" + crypto.createHash("sha256").update(`nightwatch-user:${phone}`).digest("hex").slice(0, 16);
}

function hashOtp(phone, otp, salt) {
  return crypto.createHmac("sha256", salt).update(`${phone}:${otp}`).digest("hex");
}

function constantTimeHexEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  return crypto.timingSafeEqual(Buffer.from(a, "hex"), Buffer.from(b, "hex"));
}

const b64url = (buf) => Buffer.from(buf).toString("base64url");
const parseB64urlJson = (str) => JSON.parse(Buffer.from(str, "base64url").toString("utf8"));

const INSECURE_SECRETS = new Set([
  "secret",
  "changeme",
  "jwt-secret",
  "test-secret",
  "dev-insecure-jwt-secret-change-me",
  "local-dev-only-jwt-secret-minimum-32-chars",
]);

function getValidatedJwtSecret() {
  const s = cfg.jwtSecret;
  if (typeof s !== "string" || s.trim().length < 32) {
    throw new AuthError(503, "JWT_SECRET is missing or insecure (minimum 32 characters required)");
  }
  const isProdOrDynamo = process.env.NODE_ENV === "production" || cfg.storage === "dynamo";
  if (INSECURE_SECRETS.has(s.trim().toLowerCase()) && isProdOrDynamo) {
    throw new AuthError(503, "JWT_SECRET is using a disallowed placeholder secret in production");
  }
  return s;
}

function signJwt(payload) {
  const secret = getValidatedJwtSecret();
  const header = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const nowSec = Math.floor(Date.now() / 1000);
  const fullPayload = {
    ...payload,
    iat: nowSec,
    exp: nowSec + cfg.jwtTtlSec,
  };
  const body = b64url(JSON.stringify(fullPayload));
  const sig = crypto.createHmac("sha256", secret).update(`${header}.${body}`).digest("base64url");
  return `${header}.${body}.${sig}`;
}

function verifyJwt(token) {
  const secret = getValidatedJwtSecret();
  if (typeof token !== "string") throw new AuthError(401, "invalid token");
  const parts = token.split(".");
  if (parts.length !== 3) throw new AuthError(401, "malformed token");
  const [header, body, sig] = parts;
  const expectedSig = crypto.createHmac("sha256", secret).update(`${header}.${body}`).digest("base64url");
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    throw new AuthError(401, "invalid token signature");
  }
  let claims;
  try {
    const hdr = parseB64urlJson(header);
    if (hdr.alg !== "HS256") throw new Error("bad alg");
    claims = parseB64urlJson(body);
  } catch {
    throw new AuthError(401, "invalid token payload");
  }
  const nowSec = Math.floor(Date.now() / 1000);
  if (!claims.exp || nowSec >= claims.exp) throw new AuthError(401, "token expired");
  if (!claims.sub || !claims.jti || claims.role !== "citizen") throw new AuthError(401, "invalid token claims");
  return claims;
}

async function requestOtp(rawPhone) {
  const phone = normalizeIndianPhone(rawPhone);
  const nowMs = Date.now();
  const existing = await repo.getOtp(phone);

  if (existing) {
    if (existing.lastSentAtMs && nowMs - existing.lastSentAtMs < cfg.otpCooldownMs) {
      throw new AuthError(429, "OTP resend cooldown active; please wait before requesting again");
    }
    const inSameWindow = existing.windowStartMs && nowMs - existing.windowStartMs < cfg.otpRateWindowMs;
    if (inSameWindow && (existing.requestCount || 0) >= cfg.otpMaxRequestsPerWindow) {
      throw new AuthError(429, "too many OTP requests; try again later");
    }
  }

  const otp = crypto.randomInt(100000, 1000000).toString();
  const salt = crypto.randomBytes(16).toString("hex");
  const otpHash = hashOtp(phone, otp, salt);

  const delivery = await otpProvider.sendOtp(phone, otp);
  if (!delivery.configured) {
    throw new AuthError(503, delivery.error || "SMS OTP provider is not configured");
  }
  if (!delivery.ok) {
    throw new AuthError(502, `OTP delivery failed: ${delivery.error || "provider error"}`);
  }

  const inWindow = existing?.windowStartMs && nowMs - existing.windowStartMs < cfg.otpRateWindowMs;
  await repo.putOtp({
    phoneNumber: phone,
    otpHash,
    salt,
    attempts: 0,
    lastSentAtMs: nowMs,
    expiresAtMs: nowMs + cfg.otpTtlMs,
    windowStartMs: inWindow ? existing.windowStartMs : nowMs,
    requestCount: inWindow ? (existing.requestCount || 0) + 1 : 1,
  });

  return { otpSent: true, message: "OTP sent to registered mobile number" };
}

async function verifyOtp(rawPhone, otp) {
  const phone = normalizeIndianPhone(rawPhone);
  if (typeof otp !== "string" || !/^\d{6}$/.test(otp.trim())) {
    throw new AuthError(400, "otp must be a 6-digit code");
  }
  const nowMs = Date.now();
  const rec = await repo.getOtp(phone);
  if (!rec || !rec.otpHash || rec.expiresAtMs <= nowMs) {
    throw new AuthError(401, "OTP expired or not requested");
  }
  if ((rec.attempts || 0) >= cfg.otpMaxAttempts) {
    throw new AuthError(429, "maximum OTP verification attempts exceeded");
  }

  const candidateHash = hashOtp(phone, otp.trim(), rec.salt);
  if (!constantTimeHexEqual(candidateHash, rec.otpHash)) {
    try {
      await repo.incrementOtpAttempts(phone, cfg.otpMaxAttempts);
    } catch (e) {
      if (e instanceof ConflictError) throw new AuthError(429, "maximum OTP verification attempts exceeded");
      throw e;
    }
    throw new AuthError(401, "invalid OTP");
  }

  await repo.deleteOtp(phone);

  const userId = deriveUserId(phone);
  const jti = crypto.randomUUID();
  const expiresAtMs = nowMs + cfg.jwtTtlSec * 1000;
  await repo.putAuthSession({ jti, userId, role: "citizen", createdAtMs: nowMs, expiresAtMs });

  const accessToken = signJwt({ sub: userId, jti, role: "citizen" });
  return { accessToken };
}

async function logoutSession(jti) {
  if (!jti) return;
  await repo.revokeAuthSession(jti);
}

module.exports = {
  AuthError,
  normalizeIndianPhone,
  deriveUserId,
  signJwt,
  verifyJwt,
  requestOtp,
  verifyOtp,
  logoutSession,
};
