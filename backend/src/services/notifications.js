// Centralized Notification Service for NightWatch.
// Simulates local delivery to assigned Ambulance, Police, Toll Plaza, and eligible nearby Citizens
// without sending real SMS, FCM, or SNS messages. Structured so a real FCM/SNS adapter can be
// plugged in via _setDeliveryAdapter() in the future.
const crypto = require("crypto");
const cfg = require("../config");
const repo = require("../repo");
const { haversineKm } = require("../geo");
const { ConflictError } = require("../errors");

const defaultSimulatedAdapter = {
  async deliver(notification, topicResult) {
    if (topicResult && topicResult.ok === false) {
      return {
        status: "FAILED",
        deliveredAt: null,
        failureReason: topicResult.error || "simulated delivery failure",
      };
    }
    return {
      status: "DELIVERED",
      deliveredAt: new Date().toISOString(),
      failureReason: null,
    };
  },
};

let customDeliveryAdapter = null;

function getDeliveryAdapter() {
  return customDeliveryAdapter || defaultSimulatedAdapter;
}

function normalizeTollRecipientId(tollPlaza, responders) {
  const match = responders.find(
    (r) =>
      r.type === "TOLL" &&
      (r.name?.toLowerCase() === tollPlaza.toLowerCase() || r.unitId.toLowerCase() === tollPlaza.toLowerCase()),
  );
  if (match) return { recipientId: match.unitId, recipientLabel: match.name || match.unitId };
  const slug = tollPlaza.toUpperCase().replace(/[^A-Z0-9]+/g, "-").replace(/^-|-$/g, "");
  return { recipientId: `TOL-${slug || "PLAZA"}`, recipientLabel: tollPlaza };
}

function buildCitizenSafetyMessage(inc, distanceKm) {
  const kmText = inc.location?.kmMarker != null ? `near KM ${inc.location.kmMarker}` : "ahead on the highway";
  const dirText = inc.location?.direction ? ` (${inc.location.direction})` : "";
  const speedText = inc.safeSpeedKmph != null ? `Slow down to ${inc.safeSpeedKmph} km/h.` : "Reduce speed immediately.";
  const distText = `${distanceKm.toFixed(1)} km away`;
  return (
    `Hazard alert ${distText}: Fog crash reported ${kmText}${dirText}. ` +
    `${speedText} Turn on hazard lights, keep left shoulder clear for emergency vehicles, and follow traffic diversion.`
  );
}

async function createAndDeliverNotification({
  incidentId,
  recipientId,
  recipientLabel,
  recipientType,
  notificationType,
  title,
  message,
  channel,
  metadata,
  topicResult,
}) {
  const dedupKey = `${incidentId}#${recipientId}#${notificationType}`;
  const existing = await repo.findNotificationByDedupKey(dedupKey);
  if (existing) {
    return { skipped: true, notification: existing };
  }

  const now = new Date().toISOString();
  const notification = {
    notificationId: `NTF-${crypto.randomUUID().replace(/-/g, "").slice(0, 10).toUpperCase()}`,
    dedupKey,
    incidentId,
    recipientId,
    recipientLabel,
    recipientType,
    notificationType,
    title,
    message,
    channel,
    status: "PENDING",
    simulated: true,
    createdAt: now,
    deliveredAt: null,
    failureReason: null,
    metadata: metadata || {},
  };

  const delivery = await getDeliveryAdapter().deliver(notification, topicResult);
  notification.status = delivery.status === "FAILED" ? "FAILED" : "DELIVERED";
  notification.deliveredAt = notification.status === "DELIVERED" ? (delivery.deliveredAt || now) : null;
  notification.failureReason = delivery.failureReason || null;

  try {
    await repo.putNotification(notification);
  } catch (e) {
    if (e instanceof ConflictError) {
      return { skipped: true, notification: await repo.findNotificationByDedupKey(dedupKey) };
    }
    throw e;
  }
  return { skipped: false, notification };
}

async function dispatchIncidentNotifications(inc, { mode, editedTexts, alertResults = [] }) {
  if (!inc || (inc.status !== "DISPATCHED" && inc.status !== "PENDING_APPROVAL")) {
    return [];
  }

  const responders = await repo.listResponders();
  const results = [];
  const topicResultOf = (topic) => alertResults.find((r) => r.topic === topic) || null;
  const kmLabel = inc.location?.kmMarker != null ? `KM ${inc.location.kmMarker}` : "Location unconfirmed";

  if (mode === "FULL") {
    // 1. Assigned Ambulance
    const ambId = inc.proposedUnits?.ambulance?.unitId;
    if (ambId) {
      const ambResp = responders.find((r) => r.unitId === ambId);
      const res = await createAndDeliverNotification({
        incidentId: inc.incidentId,
        recipientId: ambId,
        recipientLabel: ambResp?.name || ambId,
        recipientType: "AMBULANCE",
        notificationType: "DISPATCH_ALERT",
        title: `Ambulance Dispatch • ${inc.incidentId} (${kmLabel})`,
        message: editedTexts?.ambulance || inc.alertTexts?.ambulance || `Dispatch to ${inc.incidentId} at ${kmLabel}.`,
        channel: "SIMULATED_DISPATCH",
        topicResult: topicResultOf("ambulance"),
        metadata: {
          kmMarker: inc.location?.kmMarker ?? null,
          direction: inc.location?.direction ?? null,
          etaMinutes: inc.proposedUnits?.ambulance?.etaMinutes ?? null,
          severity: inc.severity,
        },
      });
      if (!res.skipped) results.push(res.notification);
    }

    // 2. Assigned Police
    const polId = inc.proposedUnits?.police?.unitId;
    if (polId) {
      const polResp = responders.find((r) => r.unitId === polId);
      const res = await createAndDeliverNotification({
        incidentId: inc.incidentId,
        recipientId: polId,
        recipientLabel: polResp?.name || polId,
        recipientType: "POLICE",
        notificationType: "DISPATCH_ALERT",
        title: `Police Dispatch • ${inc.incidentId} (${kmLabel})`,
        message: editedTexts?.police || inc.alertTexts?.police || `Respond to ${inc.incidentId} at ${kmLabel}.`,
        channel: "SIMULATED_DISPATCH",
        topicResult: topicResultOf("police"),
        metadata: {
          kmMarker: inc.location?.kmMarker ?? null,
          direction: inc.location?.direction ?? null,
          etaMinutes: inc.proposedUnits?.police?.etaMinutes ?? null,
          severity: inc.severity,
        },
      });
      if (!res.skipped) results.push(res.notification);
    }
  }

  // 3. Relevant Toll Plaza (only when valid warning zone and tollPlaza exist; never fabricate)
  const wz = inc.upstreamWarningZone;
  if (wz && wz.startKm != null && wz.endKm != null && typeof wz.tollPlaza === "string" && wz.tollPlaza.trim()) {
    const tollTarget = normalizeTollRecipientId(wz.tollPlaza.trim(), responders);
    const tollMsg =
      mode === "SOFT_WARNING"
        ? (editedTexts?.softWarning || inc.alertTexts?.softWarning || editedTexts?.toll || inc.alertTexts?.toll)
        : (editedTexts?.toll || inc.alertTexts?.toll);
    const res = await createAndDeliverNotification({
      incidentId: inc.incidentId,
      recipientId: tollTarget.recipientId,
      recipientLabel: tollTarget.recipientLabel,
      recipientType: "TOLL",
      notificationType: mode === "SOFT_WARNING" ? "SOFT_WARNING" : "TOLL_CORRIDOR_ALERT",
      title: `Toll Corridor Alert • ${tollTarget.recipientLabel} (Zone KM ${wz.startKm}–${wz.endKm})`,
      message: tollMsg || `Slow traffic to ${inc.safeSpeedKmph ?? 30} km/h. Warning zone KM ${wz.startKm}–${wz.endKm}.`,
      channel: "SIMULATED_TOLL_DISPLAY",
      topicResult: topicResultOf("toll"),
      metadata: {
        kmMarker: inc.location?.kmMarker ?? null,
        direction: inc.location?.direction ?? null,
        safeSpeedKmph: inc.safeSpeedKmph ?? null,
        warningZone: { startKm: wz.startKm, endKm: wz.endKm, tollPlaza: wz.tollPlaza },
        severity: inc.severity,
      },
    });
    if (!res.skipped) results.push(res.notification);
  }

  // 4. Eligible Nearby Citizens (explicit consent === true, valid GPS, within configured radius)
  const hasIncidentGps =
    !inc.locationUnknown &&
    typeof inc.location?.lat === "number" &&
    Number.isFinite(inc.location.lat) &&
    typeof inc.location?.lon === "number" &&
    Number.isFinite(inc.location.lon);

  if (hasIncidentGps) {
    const devices = await repo.listAllDevices();
    const locations = await repo.listDeviceLocations();
    const locationByOwner = new Map(locations.map((l) => [l.ownerUserId, l]));
    const radiusKm = cfg.citizenIncidentRadiusKm;

    for (const dev of devices) {
      if (dev.pushAlertsEnabled === false) continue;
      const loc = locationByOwner.get(dev.ownerUserId);
      if (!loc || loc.consent !== true) continue;
      if (
        typeof loc.latitude !== "number" ||
        !Number.isFinite(loc.latitude) ||
        typeof loc.longitude !== "number" ||
        !Number.isFinite(loc.longitude)
      ) {
        continue;
      }
      const distKm = haversineKm(inc.location.lat, inc.location.lon, loc.latitude, loc.longitude);
      if (distKm > radiusKm) continue;

      const roundedDist = Math.round(distKm * 10) / 10;
      const res = await createAndDeliverNotification({
        incidentId: inc.incidentId,
        recipientId: dev.deviceId,
        recipientLabel: dev.label || `Citizen Device ${dev.deviceId}`,
        recipientType: "CITIZEN",
        notificationType: mode === "SOFT_WARNING" ? "SOFT_WARNING" : "CITIZEN_HAZARD_ALERT",
        title: `Nearby Highway Hazard (${roundedDist.toFixed(1)} km) • ${kmLabel}`,
        message: buildCitizenSafetyMessage(inc, roundedDist),
        channel: "SIMULATED_FCM",
        metadata: {
          kmMarker: inc.location?.kmMarker ?? null,
          direction: inc.location?.direction ?? null,
          distanceKm: roundedDist,
          safeSpeedKmph: inc.safeSpeedKmph ?? null,
          severity: inc.severity,
          safetyInstructions:
            "Turn on hazard lights, reduce speed, avoid sudden braking, and keep the shoulder lane clear for emergency responders.",
        },
      });
      if (!res.skipped) results.push(res.notification);
    }
  }

  return results;
}

async function listRecipients() {
  const responders = await repo.listResponders();
  const devices = await repo.listAllDevices();
  const locations = await repo.listDeviceLocations();
  const locByOwner = new Map(locations.map((l) => [l.ownerUserId, l]));

  const recipients = [];
  for (const r of responders) {
    recipients.push({
      recipientId: r.unitId,
      recipientLabel: r.name || r.unitId,
      recipientType: r.type,
      kmMarker: r.kmMarker,
      direction: r.direction,
      status: r.status,
      simulated: true,
    });
  }
  for (const d of devices) {
    const loc = locByOwner.get(d.ownerUserId);
    recipients.push({
      recipientId: d.deviceId,
      recipientLabel: d.label || `Citizen Device ${d.deviceId}`,
      recipientType: "CITIZEN",
      consent: Boolean(loc && loc.consent === true),
      pushAlertsEnabled: d.pushAlertsEnabled !== false,
      latitude: loc?.latitude ?? null,
      longitude: loc?.longitude ?? null,
      simulated: Boolean(d.simulated),
    });
  }
  return recipients;
}

function summarizeNotifications(list) {
  const byRecipientType = { AMBULANCE: 0, POLICE: 0, CITIZEN: 0, TOLL: 0 };
  let delivered = 0;
  let failed = 0;
  for (const n of list) {
    if (n.status === "DELIVERED") delivered += 1;
    else if (n.status === "FAILED") failed += 1;
    if (byRecipientType[n.recipientType] !== undefined) {
      byRecipientType[n.recipientType] += 1;
    }
  }
  return {
    total: list.length,
    delivered,
    failed,
    byRecipientType,
  };
}

module.exports = {
  dispatchIncidentNotifications,
  listRecipients,
  summarizeNotifications,
  _setDeliveryAdapter(adapter) {
    customDeliveryAdapter = adapter;
  },
};
