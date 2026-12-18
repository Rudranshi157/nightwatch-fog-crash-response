// Rule-based versions of /cluster and /plan. Used when the FastAPI service is down, slow or
// returns something that fails validation, so the system never stops working because of the AI.
// Supports both legacy reports and Dual-Mode Voice reports (including nullable GPS & unknown preservation).
const { haversineKm } = require("../geo");

const WINDOW_MS = 5 * 60 * 1000;

function normalizeDirection(dir) {
  if (!dir || dir === "UNKNOWN") return null;
  if (dir === "UP" || dir === "DELHI_TO_AGRA" || dir === "NORTHBOUND") return "UP";
  if (dir === "DOWN" || dir === "AGRA_TO_DELHI" || dir === "SOUTHBOUND") return "DOWN";
  return dir;
}

function isVictimReport(r) {
  return r?.reporterType === "VICTIM" || r?.reportingMode === "QUICK_SOS" || r?.source === "VOICE_SOS";
}

function reporterBucket(r) {
  if (isVictimReport(r)) return "victimCount";
  if (
    r?.reporterType === "EYEWITNESS" ||
    r?.reportingMode === "DETAILED_EYEWITNESS" ||
    ["VOICE_EYEWITNESS", "VOICE", "CALLER", "APP", "WEB_FORM"].includes(r?.source)
  ) {
    return "eyewitnessCount";
  }
  if (r?.reporterType === "SENSOR" || r?.source === "TOLL_SENSOR") return "sensorCount";
  return "simulatorCount";
}

function emptyBreakdown() {
  return { eyewitnessCount: 0, victimCount: 0, sensorCount: 0, simulatorCount: 0 };
}

function extractFacts(input) {
  const rawText = typeof input === "string"
    ? input
    : [input?.originalTranscript, input?.text, input?.extractedFacts?.whatHappened, input?.extractedFacts?.additionalInfo]
      .filter(Boolean)
      .join(" ");
  const cf = typeof input === "object" && input?.extractedFacts ? input.extractedFacts : {};
  const t = rawText.toLowerCase();

  const textFire = /fire|aag|burning|flames|dhuan|smoke/.test(t);
  const textInjuries = /injur|hurt|ghayal|blood|khoon|chot/.test(t);
  const textTrapped = /trapped|stuck inside|phans|phasa|fas gaye/.test(t);
  const textFuel = /fuel leak|petrol|diesel leak|oil leak/.test(t);
  const textBlocked = /road block|blocked|band hai|jam/.test(t);

  const words = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, do: 2, teen: 3, char: 4 };
  let vehicleCount = cf.vehicleCount ?? null;
  if (vehicleCount == null) {
    const m = t.match(/(\d+|one|two|three|four|five|six|do|teen|char)\s*(vehicles?|cars?|trucks?|gaadi|gadi|gaadiyan)/);
    if (m) vehicleCount = /\d/.test(m[1]) ? parseInt(m[1], 10) : words[m[1]];
    else if (/pileup|pile-up|pile up/.test(t)) vehicleCount = 3;
    else if (/crash|accident|collision|takkar|collided/.test(t)) vehicleCount = 1;
  }

  const pickBool = (explicit, fromText) => (explicit === true || fromText ? true : explicit === false ? false : null);

  const fire = pickBool(cf.fireOrSmoke ?? cf.fire, textFire);
  const injuries = pickBool(cf.injuries, textInjuries);
  const trapped = pickBool(cf.trapped, textTrapped);
  const fuelLeak = pickBool(cf.fuelLeak, textFuel);
  const trafficBlocked = pickBool(cf.trafficBlocked, textBlocked);

  return {
    vehicleCount,
    fire,
    injuries,
    trapped,
    ...(fuelLeak !== undefined ? { fuelLeak } : {}),
    ...(trafficBlocked !== undefined ? { trafficBlocked } : {}),
    ...(cf.ambulanceNeeded !== undefined ? { ambulanceNeeded: cf.ambulanceNeeded } : {}),
    ...(cf.victimSafe !== undefined ? { victimSafe: cf.victimSafe } : {}),
  };
}

const mergeBool = (a, b) => (a === true || b === true ? true : a === false || b === false ? false : null);
const mergeFacts = (a = {}, b = {}) => ({
  vehicleCount: a.vehicleCount != null && b.vehicleCount != null ? Math.max(a.vehicleCount, b.vehicleCount) : (a.vehicleCount ?? b.vehicleCount ?? null),
  fire: mergeBool(a.fire, b.fire),
  injuries: mergeBool(a.injuries, b.injuries),
  trapped: mergeBool(a.trapped, b.trapped),
  ...(a.fuelLeak !== undefined || b.fuelLeak !== undefined ? { fuelLeak: mergeBool(a.fuelLeak ?? null, b.fuelLeak ?? null) } : {}),
  ...(a.trafficBlocked !== undefined || b.trafficBlocked !== undefined ? { trafficBlocked: mergeBool(a.trafficBlocked ?? null, b.trafficBlocked ?? null) } : {}),
  ...(a.ambulanceNeeded !== undefined || b.ambulanceNeeded !== undefined ? { ambulanceNeeded: mergeBool(a.ambulanceNeeded ?? null, b.ambulanceNeeded ?? null) } : {}),
  ...(a.victimSafe !== undefined || b.victimSafe !== undefined ? { victimSafe: mergeBool(a.victimSafe ?? null, b.victimSafe ?? null) } : {}),
});

function severityFrom(f = {}, reportCount = 1, hasVictimSOS = false) {
  if (f.fire === true || f.trapped === true || (f.vehicleCount ?? 0) >= 3) return "CRITICAL";
  if (f.injuries === true || f.fuelLeak === true || f.vehicleCount === 2 || hasVictimSOS) return "HIGH";
  if (f.vehicleCount === 1) return "MEDIUM";
  return reportCount <= 1 ? "LOW" : "MEDIUM";
}

function confidenceFrom(reportCount, sources) {
  let c = 0.25 + 0.12 * reportCount;
  if (new Set(sources).size > 1) c += 0.1;
  c = Math.min(1, +c.toFixed(2));
  return { confidence: c, confidenceLevel: c < 0.5 ? "LOW" : c <= 0.8 ? "MEDIUM" : "HIGH" };
}

function estimateKm(lat, lon, responders) {
  if (lat == null || lon == null || !responders.length) return null;
  return responders
    .map((r) => ({ km: r.kmMarker, d: haversineKm(lat, lon, r.lat, r.lon) }))
    .sort((a, b) => a.d - b.d)[0].km;
}

function nearest(responders, type, km, direction) {
  if (km == null) return null;
  const dir = normalizeDirection(direction);
  return responders
    .filter((r) => r.type === type && r.status === "AVAILABLE" && (r.direction === "BOTH" || !dir || normalizeDirection(r.direction) === dir))
    .sort((a, b) => Math.abs(a.kmMarker - km) - Math.abs(b.kmMarker - km))[0] || null;
}

function clusterFallback({ newReport, existingIncidents }, responders = []) {
  const now = Date.now();
  const hasCoords = newReport.lat != null && newReport.lon != null;
  const km = newReport.kmMarker ?? (hasCoords ? estimateKm(newReport.lat, newReport.lon, responders) : null);
  const newDir = normalizeDirection(newReport.direction);
  const newVictim = isVictimReport(newReport);

  let best = null;
  if (hasCoords || km != null) {
    for (const inc of existingIncidents) {
      if (now - new Date(inc.updatedAt).getTime() > WINDOW_MS) continue;
      const incDir = normalizeDirection(inc.location?.direction);
      if (newDir && incDir && newDir !== incDir) continue;

      let d = null;
      if (km != null && inc.location?.kmMarker != null) {
        d = Math.abs(km - inc.location.kmMarker);
      } else if (hasCoords && inc.location?.lat != null && inc.location?.lon != null) {
        d = haversineKm(newReport.lat, newReport.lon, inc.location.lat, inc.location.lon);
      }
      if (d != null && d <= 1.5 && (!best || d < best.d)) best = { inc, d };
    }
  }

  const facts = extractFacts(newReport);
  if (best) {
    const merged = mergeFacts(best.inc.extractedFacts, facts);
    const count = best.inc.reportCount + 1;
    const hasVictimSOS = Boolean(best.inc.hasVictimSOS || newVictim);
    const prevBd = best.inc.reporterBreakdown || emptyBreakdown();
    const bd = { ...prevBd, [reporterBucket(newReport)]: (prevBd[reporterBucket(newReport)] || 0) + 1 };
    const locationUnknown = Boolean(best.inc.locationUnknown && !hasCoords && km == null);
    return {
      decision: "MERGE",
      incidentId: best.inc.incidentId,
      center: best.inc.location,
      locationUnknown,
      reportCount: count,
      hasVictimSOS,
      reporterBreakdown: bd,
      ...confidenceFrom(count, [...best.inc.sources, newReport.source]),
      extractedFacts: merged,
      severityHint: severityFrom(merged, count, hasVictimSOS),
      summary: `${count} reports describe one incident near KM ${best.inc.location.kmMarker ?? "unknown"}.`,
      reasoning: `Within ${best.d.toFixed(2)} km and 5 min of an open incident on the same carriageway (rule-based fallback).`,
      usedLLM: false,
    };
  }

  const locationUnknown = !hasCoords && km == null;
  const bd = emptyBreakdown();
  bd[reporterBucket(newReport)] = 1;
  return {
    decision: "NEW_INCIDENT",
    incidentId: null,
    center: {
      lat: newReport.lat ?? null,
      lon: newReport.lon ?? null,
      kmMarker: km,
      direction: newReport.direction || null,
      precision: hasCoords ? "GPS" : km != null ? "KM_MARKER" : "UNKNOWN",
    },
    locationUnknown,
    reportCount: 1,
    hasVictimSOS: newVictim,
    reporterBreakdown: bd,
    ...confidenceFrom(1, [newReport.source]),
    extractedFacts: facts,
    severityHint: severityFrom(facts, 1, newVictim),
    summary: locationUnknown
      ? "Unlocated Quick Victim SOS (GPS/KM unavailable) — immediate operator triage required."
      : `Single report near KM ${km}.`,
    reasoning: locationUnknown
      ? "No GPS or KM marker provided; isolated as unlocated high-priority SOS (rule-based fallback)."
      : "No open incident within 1.5 km in the last 5 minutes (rule-based fallback).",
    usedLLM: false,
  };
}

// v*t + v^2/(2*mu*g) = visibility, solve for v. Rounded DOWN to a sign value (multiple of 5).
function safeSpeedKmph(visibilityM, t = 1.5, mu = 0.3, g = 9.81) {
  const a = 1 / (2 * mu * g);
  const v = (-t + Math.sqrt(t * t + 4 * a * visibilityM)) / (2 * a);
  return Math.max(10, Math.floor((v * 3.6) / 5) * 5);
}
const zoneLengthKm = (vis) => (vis < 30 ? 4 : vis <= 100 ? 3 : 2);

function planFallback({ incident, fogVisibilityMeters, direction, responders }) {
  const km = incident.location?.kmMarker ?? null;
  const locationUnknown = Boolean(incident.locationUnknown || km == null);
  const speed = safeSpeedKmph(fogVisibilityMeters);
  const f = incident.extractedFacts || {};
  const severity = severityFrom(f, incident.reportCount, !!incident.hasVictimSOS);

  if (locationUnknown) {
    return {
      safeSpeedKmph: speed,
      upstreamWarningZone: { startKm: null, endKm: null, tollPlaza: null },
      severity,
      ambulance: null,
      police: null,
      alertTexts: {
        toll: `UNLOCATED EMERGENCY SOS (${incident.incidentId}). Caution advised; verify location before highway diversion.`,
        ambulance: `${incident.incidentId}: UNLOCATED SOS — Await operator location verification before dispatch.`,
        police: `${incident.incidentId}: UNLOCATED SOS — Severity ${severity}. Verify location via callback.`,
        softWarning: `Emergency SOS reported on highway. Drive with caution at max ${speed} km/h.`,
      },
      reasoning: `Incident location is unknown (GPS/KM unavailable); responder auto-matching deferred for operator triage (rule-based fallback).`,
    };
  }

  const dir = normalizeDirection(direction || incident.location.direction) || "UP";
  const len = zoneLengthKm(fogVisibilityMeters);
  const startKm = dir === "DOWN" ? km : km - len;
  const endKm = dir === "DOWN" ? km + len : km;
  const toll = responders.filter((r) => r.type === "TOLL")
    .sort((a, b) => Math.abs(a.kmMarker - startKm) - Math.abs(b.kmMarker - startKm))[0];
  const amb = nearest(responders, "AMBULANCE", km, dir);
  const pol = nearest(responders, "POLICE", km, dir);
  const eta = (u) => (u ? Math.max(1, Math.round((Math.abs(u.kmMarker - km) / 40) * 60)) : null);
  const casualty = f.trapped === true ? "trapped people reported" : f.injuries === true ? "injuries reported" : "casualty status unknown";
  const vehDesc = f.vehicleCount != null ? `${f.vehicleCount} vehicle(s)` : "unknown vehicle count";

  return {
    safeSpeedKmph: speed,
    upstreamWarningZone: { startKm, endKm, tollPlaza: toll ? toll.name : null },
    severity,
    ambulance: amb && { unitId: amb.unitId, etaMinutes: eta(amb), approachAdvice: "Approach from the upstream side using the shoulder lane and stop 200 m before the incident." },
    police: pol && { unitId: pol.unitId, etaMinutes: eta(pol) },
    alertTexts: {
      toll: `Dense fog pileup ahead at KM ${km}. Reduce speed to ${speed} km/h. Divert lane. Zone KM ${startKm} to KM ${endKm}.`,
      ambulance: `${incident.incidentId}: KM ${km} (${incident.location.lat ?? "?"}, ${incident.location.lon ?? "?"}), ${casualty}. Approach via shoulder lane, stop 200 m short.`,
      police: `${incident.incidentId}: KM ${km} (${incident.location.lat ?? "?"}, ${incident.location.lon ?? "?"}), ${vehDesc}, severity ${severity}. Set up diversion at KM ${startKm}.`,
      softWarning: `Fog accident reported ahead near KM ${km}. Slow down to ${speed} km/h.`,
    },
    reasoning: `Visibility ${fogVisibilityMeters} m gives ${speed} km/h safe speed and a ${len} km upstream zone (rule-based fallback).`,
  };
}

module.exports = {
  clusterFallback,
  planFallback,
  safeSpeedKmph,
  extractFacts,
  normalizeDirection,
  isVictimReport,
  reporterBucket,
  emptyBreakdown,
};
