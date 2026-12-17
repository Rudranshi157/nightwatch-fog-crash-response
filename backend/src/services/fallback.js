// Rule-based versions of /cluster and /plan. Used when the FastAPI service is down, slow or
// returns something that fails validation, so the system never stops working because of the AI.
// Same input/output shape as the contract (see docs/*.json).
const { haversineKm } = require("../geo");

const WINDOW_MS = 5 * 60 * 1000;

function extractFacts(text) {
  const t = text.toLowerCase();
  const fire = /fire|aag|burning|flames|dhuan/.test(t);
  const injuries = /injur|hurt|ghayal|blood|khoon|chot/.test(t);
  const trapped = /trapped|stuck inside|phans|phasa|fas gaye/.test(t);
  const words = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, do: 2, teen: 3, char: 4 };
  let vehicleCount = 0;
  const m = t.match(/(\d+|one|two|three|four|five|six|do|teen|char)\s*(vehicles?|cars?|trucks?|gaadi|gadi|gaadiyan)/);
  if (m) vehicleCount = /\d/.test(m[1]) ? parseInt(m[1], 10) : words[m[1]];
  else if (/pileup|pile-up|pile up/.test(t)) vehicleCount = 3;
  else if (/crash|accident|collision|takkar|collided/.test(t)) vehicleCount = 1;
  return { vehicleCount, fire, injuries, trapped };
}
const mergeFacts = (a, b) => ({
  vehicleCount: Math.max(a.vehicleCount, b.vehicleCount),
  fire: a.fire || b.fire, injuries: a.injuries || b.injuries, trapped: a.trapped || b.trapped,
});

function severityFrom(f, reportCount) {
  if (f.fire || f.trapped || f.vehicleCount >= 3) return "CRITICAL";
  if (f.injuries || f.vehicleCount === 2) return "HIGH";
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
  if (!responders.length) throw new Error("no responders to estimate KM from");
  return responders
    .map((r) => ({ km: r.kmMarker, d: haversineKm(lat, lon, r.lat, r.lon) }))
    .sort((a, b) => a.d - b.d)[0].km;
}

function nearest(responders, type, km, direction) {
  return responders
    .filter((r) => r.type === type && r.status === "AVAILABLE" && (r.direction === "BOTH" || !direction || r.direction === direction))
    .sort((a, b) => Math.abs(a.kmMarker - km) - Math.abs(b.kmMarker - km))[0] || null;
}

function clusterFallback({ newReport, existingIncidents }, responders = []) {
  const now = Date.now();
  const km = newReport.kmMarker ?? estimateKm(newReport.lat, newReport.lon, responders);
  let best = null;
  for (const inc of existingIncidents) {
    if (now - new Date(inc.updatedAt).getTime() > WINDOW_MS) continue;
    if (newReport.direction && inc.location.direction && newReport.direction !== inc.location.direction) continue;
    const d = newReport.kmMarker != null && inc.location.kmMarker != null
      ? Math.abs(newReport.kmMarker - inc.location.kmMarker)
      : haversineKm(newReport.lat, newReport.lon, inc.location.lat, inc.location.lon);
    if (d <= 1.5 && (!best || d < best.d)) best = { inc, d };
  }
  const facts = extractFacts(newReport.text);
  if (best) {
    const merged = mergeFacts(best.inc.extractedFacts, facts);
    const count = best.inc.reportCount + 1;
    return {
      decision: "MERGE", incidentId: best.inc.incidentId, center: best.inc.location, reportCount: count,
      ...confidenceFrom(count, [...best.inc.sources, newReport.source]),
      extractedFacts: merged, severityHint: severityFrom(merged, count),
      summary: `${count} reports describe one incident near KM ${best.inc.location.kmMarker}.`,
      reasoning: `Within ${best.d.toFixed(2)} km and 5 min of an open incident on the same carriageway (rule-based fallback).`,
      usedLLM: false,
    };
  }
  return {
    decision: "NEW_INCIDENT", incidentId: null,
    center: { lat: newReport.lat, lon: newReport.lon, kmMarker: km, direction: newReport.direction || null },
    reportCount: 1, ...confidenceFrom(1, [newReport.source]),
    extractedFacts: facts, severityHint: severityFrom(facts, 1),
    summary: `Single report near KM ${km}.`,
    reasoning: "No open incident within 1.5 km in the last 5 minutes (rule-based fallback).",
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
  const km = incident.location.kmMarker;
  const dir = direction || incident.location.direction || "UP";
  const len = zoneLengthKm(fogVisibilityMeters);
  const startKm = dir === "DOWN" ? km : km - len;
  const endKm = dir === "DOWN" ? km + len : km;
  const speed = safeSpeedKmph(fogVisibilityMeters);
  const toll = responders.filter((r) => r.type === "TOLL")
    .sort((a, b) => Math.abs(a.kmMarker - startKm) - Math.abs(b.kmMarker - startKm))[0];
  const amb = nearest(responders, "AMBULANCE", km, dir);
  const pol = nearest(responders, "POLICE", km, dir);
  const eta = (u) => (u ? Math.max(1, Math.round((Math.abs(u.kmMarker - km) / 40) * 60)) : null);
  const f = incident.extractedFacts;
  const severity = severityFrom(f, incident.reportCount);
  const casualty = f.trapped ? "trapped people reported" : f.injuries ? "injuries reported" : "no injuries mentioned";
  return {
    safeSpeedKmph: speed,
    upstreamWarningZone: { startKm, endKm, tollPlaza: toll ? toll.name : null },
    severity,
    ambulance: amb && { unitId: amb.unitId, etaMinutes: eta(amb), approachAdvice: "Approach from the upstream side using the shoulder lane and stop 200 m before the incident." },
    police: pol && { unitId: pol.unitId, etaMinutes: eta(pol) },
    alertTexts: {
      toll: `Dense fog pileup ahead at KM ${km}. Reduce speed to ${speed} km/h. Divert lane. Zone KM ${startKm} to KM ${endKm}.`,
      ambulance: `${incident.incidentId}: KM ${km} (${incident.location.lat}, ${incident.location.lon}), ${casualty}. Approach via shoulder lane, stop 200 m short.`,
      police: `${incident.incidentId}: KM ${km} (${incident.location.lat}, ${incident.location.lon}), ${f.vehicleCount} vehicle(s), severity ${severity}. Set up diversion at KM ${startKm}.`,
      softWarning: `Fog accident reported ahead near KM ${km}. Slow down to ${speed} km/h.`,
    },
    reasoning: `Visibility ${fogVisibilityMeters} m gives ${speed} km/h safe speed and a ${len} km upstream zone (rule-based fallback).`,
  };
}

module.exports = { clusterFallback, planFallback, safeSpeedKmph, extractFacts };
