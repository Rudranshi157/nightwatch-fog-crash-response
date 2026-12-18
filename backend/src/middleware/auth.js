// Reusable authentication and role-based authorization middleware.
// Supports API keys (operator, simulator, voice) and Citizen JWT Bearer tokens.
const cfg = require("../config");
const repo = require("../repo");
const { verifyJwt, AuthError } = require("../services/auth");

function roleOfApiKey(key) {
  if (!key) return null;
  if (key === cfg.operatorKey) return "operator";
  if (key === cfg.simulatorKey) return "simulator";
  if (cfg.publicVoiceKey && key === cfg.publicVoiceKey) return "voice";
  return null;
}

async function authenticateRequest(req) {
  const authHeader = req.get("authorization");
  if (authHeader && authHeader.toLowerCase().startsWith("bearer ")) {
    const token = authHeader.slice(7).trim();
    if (!token) throw new AuthError(401, "missing bearer token");
    const claims = verifyJwt(token);
    const session = await repo.getAuthSession(claims.jti);
    if (!session || session.revoked || session.expiresAtMs <= Date.now()) {
      throw new AuthError(401, "session expired or logged out");
    }
    req.role = "citizen";
    req.citizen = { userId: claims.sub, jti: claims.jti };
    return "citizen";
  }

  const apiKey = req.get("x-api-key");
  const apiRole = roleOfApiKey(apiKey);
  if (!apiRole) throw new AuthError(401, "missing or invalid credentials");
  req.role = apiRole;
  return apiRole;
}

const requireRole = (...roles) => async (req, res, next) => {
  try {
    const role = await authenticateRequest(req);
    if (!roles.includes(role)) {
      return res.status(403).json({ error: `role ${role} is not allowed here` });
    }
    next();
  } catch (e) {
    if (e instanceof AuthError) return res.status(e.status).json({ error: e.message });
    next(e);
  }
};

module.exports = {
  roleOfApiKey,
  requireRole,
  requireOperator: requireRole("operator"),
  requireCitizen: requireRole("citizen"),
  requireOperatorOrCitizen: requireRole("operator", "citizen"),
  requireReportSubmitter: requireRole("operator", "simulator", "voice", "citizen"),
};
