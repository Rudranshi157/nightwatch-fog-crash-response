const express = require("express");
const { z } = require("zod");
const cfg = require("../config");
const authService = require("../services/auth");
const { requireCitizen } = require("../middleware/auth");
const { createRateLimiter } = require("../middleware/rateLimit");

const router = express.Router();
const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);

const requestOtpLimiter = createRateLimiter({
  name: "otp-req-ip",
  windowMs: () => cfg.otpIpWindowMs,
  maxRequests: () => cfg.otpIpMaxRequests,
});

const verifyOtpLimiter = createRateLimiter({
  name: "otp-verify-ip",
  windowMs: () => cfg.otpIpWindowMs,
  maxRequests: () => cfg.otpVerifyIpMaxRequests,
});

const RequestOtpSchema = z.object({
  phoneNumber: z.string().min(1).max(30),
});

const VerifyOtpSchema = z.object({
  phoneNumber: z.string().min(1).max(30),
  otp: z.string().min(1).max(12),
});

router.post("/request-otp", requestOtpLimiter, wrap(async (req, res) => {
  const { phoneNumber } = RequestOtpSchema.parse(req.body);
  const result = await authService.requestOtp(phoneNumber);
  res.status(200).json(result);
}));

router.post("/verify-otp", verifyOtpLimiter, wrap(async (req, res) => {
  const { phoneNumber, otp } = VerifyOtpSchema.parse(req.body);
  const result = await authService.verifyOtp(phoneNumber, otp);
  res.status(200).json(result);
}));

router.post("/logout", requireCitizen, wrap(async (req, res) => {
  await authService.logoutSession(req.citizen.jti);
  res.status(200).json({ loggedOut: true });
}));

module.exports = router;
