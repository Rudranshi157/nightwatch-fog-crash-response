// Citizen-safe incident serializer.
// Never exposes reporter phone numbers, raw transcripts, audit hashes, responder PII,
// AI internal reasoning, or operator-only fields.

const VERIFIED_STATUSES = new Set(["DISPATCHED", "EN_ROUTE", "RESOLVED"]);

function isIncidentVerified(inc) {
  return Boolean(inc && VERIFIED_STATUSES.has(inc.status) && inc.approvedBy);
}

function isCitizenVisibleIncident(inc) {
  return Boolean(inc && inc.status !== "FALSE_ALARM" && inc.status !== "NOISE");
}

function serializeCitizenIncident(inc, distanceKm = null) {
  const locationUnknown = Boolean(inc.locationUnknown || inc.location?.lat == null || inc.location?.lon == null);
  return {
    incidentId: inc.incidentId,
    status: inc.status,
    severity: inc.severity,
    verified: isIncidentVerified(inc),
    confidenceLevel: inc.confidenceLevel,
    reportCount: inc.reportCount,
    hasVictimSOS: Boolean(inc.hasVictimSOS),
    locationUnknown,
    location: locationUnknown
      ? null
      : {
          lat: inc.location.lat,
          lon: inc.location.lon,
          kmMarker: inc.location.kmMarker ?? null,
          direction: inc.location.direction ?? null,
        },
    ...(distanceKm != null ? { distanceKm: +distanceKm.toFixed(2) } : {}),
    summary: inc.summary || "Highway incident reported",
    safeSpeedKmph: inc.safeSpeedKmph ?? null,
    upstreamWarningZone: inc.upstreamWarningZone
      ? {
          startKm: inc.upstreamWarningZone.startKm ?? null,
          endKm: inc.upstreamWarningZone.endKm ?? null,
          tollPlaza: inc.upstreamWarningZone.tollPlaza ?? null,
        }
      : null,
    createdAt: inc.createdAt,
    updatedAt: inc.updatedAt,
  };
}

module.exports = { isIncidentVerified, isCitizenVisibleIncident, serializeCitizenIncident };
