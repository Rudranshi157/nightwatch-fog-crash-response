// Shared persistent rate limiter backed by the active repository driver
// (DynamoDB atomic conditional writes in AWS Lambda; memory.js in local dev/tests).
const repo = require("../repo");

function getClientIp(req) {
  const fwd = req.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim();
  return req.ip || req.socket?.remoteAddress || "unknown";
}

function createRateLimiter({ name, windowMs, maxRequests, keyFn = getClientIp }) {
  return async (req, res, next) => {
    try {
      const win = typeof windowMs === "function" ? windowMs() : windowMs;
      const max = typeof maxRequests === "function" ? maxRequests() : maxRequests;
      const rateKey = `${name}:${keyFn(req)}`;
      const result = await repo.consumeRateLimit(rateKey, win, max, Date.now());
      if (!result.allowed) {
        res.set("Retry-After", String(result.retryAfterSec));
        return res.status(429).json({ error: "too many requests; please try again later" });
      }
      next();
    } catch (e) {
      next(e);
    }
  };
}

module.exports = { createRateLimiter, getClientIp };
