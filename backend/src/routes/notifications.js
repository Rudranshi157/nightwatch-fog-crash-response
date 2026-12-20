const express = require("express");
const repo = require("../repo");
const { requireOperator, requireOperatorOrCitizen } = require("../middleware/auth");
const notificationService = require("../services/notifications");

const router = express.Router();
const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);

router.get("/", requireOperator, wrap(async (req, res) => {
  const { incidentId, recipientType, status, recipientId } = req.query;
  const notifications = await repo.listNotifications({
    incidentId: typeof incidentId === "string" && incidentId ? incidentId : undefined,
    recipientType: typeof recipientType === "string" && recipientType ? recipientType.toUpperCase() : undefined,
    status: typeof status === "string" && status ? status.toUpperCase() : undefined,
    recipientId: typeof recipientId === "string" && recipientId ? recipientId : undefined,
  });
  res.json({
    notifications,
    summary: notificationService.summarizeNotifications(notifications),
  });
}));

router.get("/recipients", requireOperator, wrap(async (_req, res) => {
  const recipients = await notificationService.listRecipients();
  res.json({ recipients });
}));

router.get("/inbox/:recipientId", requireOperatorOrCitizen, wrap(async (req, res) => {
  const recipientId = req.params.recipientId;
  if (req.role === "citizen") {
    const dev = await repo.getDevice(recipientId);
    if (!dev || (!dev.simulated && dev.ownerUserId !== req.citizen.userId)) {
      return res.status(403).json({ error: "forbidden" });
    }
  }
  const notifications = await repo.listNotifications({ recipientId });
  res.json({
    recipientId,
    notifications,
    summary: notificationService.summarizeNotifications(notifications),
  });
}));

router.get("/:notificationId", requireOperator, wrap(async (req, res) => {
  const notification = await repo.getNotification(req.params.notificationId);
  if (!notification) return res.status(404).json({ error: "unknown notification" });
  res.json(notification);
}));

module.exports = router;
