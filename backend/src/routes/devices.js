const express = require("express");
const crypto = require("crypto");
const { z } = require("zod");
const repo = require("../repo");
const { requireCitizen } = require("../middleware/auth");
const { ConflictError, NotFoundError } = require("../errors");

const router = express.Router();
const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);

const RegisterDeviceSchema = z.object({
  fcmToken: z.string().trim().min(10).max(4096),
  platform: z.literal("android"),
  appVersion: z.string().trim().min(1).max(50),
  deviceId: z.string().trim().min(1).max(80).optional(),
});

const PreferencesSchema = z.object({
  pushAlertsEnabled: z.boolean(),
  smsAlertsEnabled: z.boolean(),
});

const LocationSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  accuracyMeters: z.number().min(0).max(100000).optional(),
  capturedAtIso: z.string().datetime(),
  consent: z.literal(true),
});

const hashToken = (tok) => crypto.createHash("sha256").update(tok).digest("hex");

router.post("/register", requireCitizen, wrap(async (req, res) => {
  const { fcmToken, platform, appVersion, deviceId } = RegisterDeviceSchema.parse(req.body);
  const ownerUserId = req.citizen.userId;
  const tokenHash = hashToken(fcmToken);
  const now = new Date().toISOString();

  // Token rotation on explicit deviceId owned by this user
  if (deviceId) {
    const existingById = await repo.getDevice(deviceId);
    if (existingById) {
      if (existingById.ownerUserId !== ownerUserId) {
        return res.status(403).json({ error: "cannot modify another user's device" });
      }
      const updated = await repo.updateDeviceToken(deviceId, ownerUserId, { fcmToken, tokenHash, appVersion, platform });
      return res.status(200).json({ deviceId: updated.deviceId });
    }
  }

  // Deduplicate by tokenHash; never silently delete or transfer another user's device.
  const byToken = await repo.findDeviceByTokenHash(tokenHash);
  if (byToken) {
    if (byToken.ownerUserId === ownerUserId) {
      const updated = await repo.updateDeviceToken(byToken.deviceId, ownerUserId, { fcmToken, tokenHash, appVersion, platform });
      return res.status(200).json({ deviceId: updated.deviceId });
    }
    return res.status(409).json({ error: "device token is already registered to another account" });
  }

  // If this user already has an Android device without explicit deviceId, rotate its token instead of duplicating
  const owned = await repo.listDevicesByOwner(ownerUserId);
  if (owned.length > 0 && !deviceId) {
    const primary = owned[0];
    const rotated = await repo.updateDeviceToken(primary.deviceId, ownerUserId, { fcmToken, tokenHash, appVersion, platform });
    return res.status(200).json({ deviceId: rotated.deviceId });
  }

  const newDeviceId = `DEV-${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
  await repo.putDevice({
    deviceId: newDeviceId,
    ownerUserId,
    fcmToken,
    tokenHash,
    platform,
    appVersion,
    pushAlertsEnabled: true,
    smsAlertsEnabled: false,
    createdAt: now,
    updatedAt: now,
  });
  res.status(201).json({ deviceId: newDeviceId });
}));

router.delete("/:deviceId", requireCitizen, wrap(async (req, res) => {
  const existing = await repo.getDevice(req.params.deviceId);
  if (!existing) return res.status(404).json({ error: "unknown device" });
  if (existing.ownerUserId !== req.citizen.userId) {
    return res.status(403).json({ error: "cannot delete another user's device" });
  }
  try {
    await repo.deleteDevice(existing.deviceId, req.citizen.userId);
  } catch (e) {
    if (e instanceof NotFoundError) return res.status(404).json({ error: e.message });
    if (e instanceof ConflictError) return res.status(403).json({ error: "forbidden" });
    throw e;
  }
  res.status(200).json({ deleted: true, deviceId: existing.deviceId });
}));

router.patch("/:deviceId/preferences", requireCitizen, wrap(async (req, res) => {
  const { pushAlertsEnabled, smsAlertsEnabled } = PreferencesSchema.parse(req.body);
  const existing = await repo.getDevice(req.params.deviceId);
  if (!existing) return res.status(404).json({ error: "unknown device" });
  if (existing.ownerUserId !== req.citizen.userId) {
    return res.status(403).json({ error: "cannot update another user's device preferences" });
  }
  const updated = await repo.updateDevicePreferences(existing.deviceId, req.citizen.userId, { pushAlertsEnabled, smsAlertsEnabled });
  res.status(200).json({
    deviceId: updated.deviceId,
    pushAlertsEnabled: updated.pushAlertsEnabled,
    smsAlertsEnabled: updated.smsAlertsEnabled,
    updatedAt: updated.updatedAt,
  });
}));

router.post("/location", requireCitizen, wrap(async (req, res) => {
  const body = LocationSchema.parse(req.body);
  await repo.putDeviceLocation({
    ownerUserId: req.citizen.userId,
    latitude: body.latitude,
    longitude: body.longitude,
    accuracyMeters: body.accuracyMeters ?? null,
    capturedAtIso: body.capturedAtIso,
    consentGiven: true,
    updatedAt: new Date().toISOString(),
  });
  res.status(200).json({ saved: true, capturedAtIso: body.capturedAtIso });
}));

module.exports = router;
