import math
import time
from typing import Optional

from app.cluster import normalize_direction
from app.schemas import (
    AlertTexts,
    PlanRequest,
    PlanResponse,
    ProposedUnit,
    Responder,
    Severity,
    UpstreamWarningZone,
)

REACTION_TIME_S = 1.5
WET_FOG_MU = 0.3
GRAVITY_MPS2 = 9.81
RESPONDER_FOG_SPEED_KMPH = 40.0


def compute_safe_speed_kmph(
    visibility_m: float,
    reaction_s: float = REACTION_TIME_S,
    mu: float = WET_FOG_MU,
    g: float = GRAVITY_MPS2,
) -> int:
    """Solve v*t + v^2/(2*mu*g) = visibility_m and round DOWN to a 5 km/h sign step (min 10)."""
    vis = max(0.0, float(visibility_m))
    a = 1.0 / (2.0 * mu * g)
    v_mps = (-reaction_s + math.sqrt(reaction_s * reaction_s + 4.0 * a * vis)) / (2.0 * a)
    v_kmph = v_mps * 3.6
    rounded = math.floor(v_kmph / 5.0) * 5
    return max(10, int(rounded))


def compute_zone_length_km(visibility_m: float) -> int:
    """Upstream warning zone length: <30 m -> 4 km, 30-100 m -> 3 km, >100 m -> 2 km."""
    if visibility_m < 30:
        return 4
    if visibility_m <= 100:
        return 3
    return 2


def compute_severity(req: PlanRequest) -> Severity:
    """Deterministic severity rules matching NightWatch triage policy."""
    facts = req.incident.extractedFacts
    if facts.fire or facts.trapped or facts.vehicleCount >= 3:
        return "CRITICAL"
    if facts.injuries or facts.vehicleCount == 2 or bool(req.incident.hasVictimSOS):
        return "HIGH"
    if facts.vehicleCount == 1:
        return "MEDIUM"
    if req.incident.confidenceLevel == "LOW" or req.incident.reportCount <= 1:
        return "LOW"
    return "MEDIUM"


def _responder_matches_direction(responder: Responder, canon_dir: Optional[str]) -> bool:
    resp_dir = normalize_direction(responder.direction)
    if resp_dir is None or canon_dir is None:
        return True
    return resp_dir == canon_dir


def _select_nearest_unit(
    responders: list[Responder],
    unit_type: str,
    incident_km: float,
    canon_dir: Optional[str],
) -> Optional[Responder]:
    candidates = [
        r
        for r in responders
        if r.type == unit_type
        and r.status == "AVAILABLE"
        and _responder_matches_direction(r, canon_dir)
    ]
    if not candidates:
        return None

    def _sort_key(r: Responder) -> tuple[float, int, str]:
        dist = abs(float(r.kmMarker) - incident_km)
        # Prefer upstream units on exact distance tie
        is_upstream = 0 if (
            (canon_dir != "DOWN" and float(r.kmMarker) <= incident_km)
            or (canon_dir == "DOWN" and float(r.kmMarker) >= incident_km)
        ) else 1
        return (dist, is_upstream, r.unitId)

    candidates.sort(key=_sort_key)
    return candidates[0]


def _select_upstream_toll(
    responders: list[Responder],
    start_km: float,
    end_km: float,
    incident_km: float,
    canon_dir: Optional[str],
) -> Optional[str]:
    tolls = [
        r
        for r in responders
        if r.type == "TOLL" and _responder_matches_direction(r, canon_dir)
    ]
    if not tolls:
        tolls = [r for r in responders if r.type == "TOLL"]
    if not tolls:
        return None

    upstream_edge = end_km if canon_dir == "DOWN" else start_km

    def _toll_key(r: Responder) -> tuple[int, float, str]:
        km = float(r.kmMarker)
        is_behind = 0 if (
            (canon_dir != "DOWN" and km <= incident_km)
            or (canon_dir == "DOWN" and km >= incident_km)
        ) else 1
        return (is_behind, abs(km - upstream_edge), r.unitId)

    tolls.sort(key=_toll_key)
    chosen = tolls[0]
    return chosen.name or chosen.unitId


def _eta_minutes(unit_km: float, incident_km: float) -> int:
    dist_km = abs(float(unit_km) - float(incident_km))
    # Standard half-up rounding at 40 km/h safe fog speed, minimum 1 minute
    minutes = math.floor((dist_km / RESPONDER_FOG_SPEED_KMPH) * 60.0 + 0.5)
    return max(1, int(minutes))


def _trim_alert(text: str, max_len: int = 320) -> str:
    if len(text) <= max_len:
        return text
    return text[: max_len - 3].rstrip() + "..."




def build_plan(req: PlanRequest) -> PlanResponse:
    """Deterministic physics-based response planner (100% rule-based, zero LLM)."""
    started = time.perf_counter()
    inc = req.incident
    vis = float(req.fogVisibilityMeters)

    location = inc.location
    location_unknown = bool(inc.locationUnknown) or location is None
    raw_dir = req.direction or (location.direction if location else None) or "UP"
    canon_dir = normalize_direction(raw_dir)

    km = float(location.kmMarker) if location and location.kmMarker is not None else None

    safe_speed = compute_safe_speed_kmph(vis)
    zone_len = compute_zone_length_km(vis)

    start_km = None
    end_km = None
    toll_plaza = None

    if km is not None:
        if canon_dir == "DOWN":
            start_km = km
            end_km = km + zone_len
        else:
            start_km = km - zone_len
            end_km = km

        toll_plaza = _select_upstream_toll(
            req.responders,
            start_km=float(start_km),
            end_km=float(end_km),
            incident_km=km,
            canon_dir=canon_dir,
        )

    severity = compute_severity(req)

    if location_unknown or km is None:
        amb_unit = None
        pol_unit = None
    else:
        amb_unit = _select_nearest_unit(req.responders, "AMBULANCE", km, canon_dir)
        pol_unit = _select_nearest_unit(req.responders, "POLICE", km, canon_dir)

    facts = inc.extractedFacts
    vis_label = int(vis) if vis.is_integer() else round(vis, 1)
    fire_clause = " and fire hazard" if facts.fire else ""

    approach_advice = (
        "Approach from the upstream side using the shoulder lane and stop 200 m before the incident"
        f" due to {vis_label} m fog{fire_clause}."
    )

    ambulance = (
        ProposedUnit(
            unitId=amb_unit.unitId,
            etaMinutes=_eta_minutes(amb_unit.kmMarker, km),
            approachAdvice=approach_advice,
        )
        if amb_unit is not None and km is not None
        else None
    )

    police = (
        ProposedUnit(
            unitId=pol_unit.unitId,
            etaMinutes=_eta_minutes(pol_unit.kmMarker, km),
        )
        if pol_unit is not None and km is not None
        else None
    )

    if facts.trapped:
        casualty_note = "trapped people reported"
    elif facts.injuries:
        casualty_note = "injuries reported"
    else:
        casualty_note = "no injuries mentioned"

    diversion_km = end_km if canon_dir == "DOWN" else start_km

    if km is not None:
        coords = (
            f"{location.lat}, {location.lon}"
            if location and location.lat is not None and location.lon is not None
            else "GPS unavailable"
        )
        toll_alert = _trim_alert(
            f"Dense fog pileup ahead at KM {km}. Reduce speed to {safe_speed} km/h. "
            f"Divert lane. Zone KM {start_km}-{end_km}."
        )
        amb_alert = _trim_alert(
            f"{inc.incidentId}: KM {km} ({coords}), {casualty_note}. "
            "Approach via upstream shoulder lane, stop 200 m before."
        )
        pol_alert = _trim_alert(
            f"{inc.incidentId}: KM {km} ({coords}), {facts.vehicleCount} vehicle(s), "
            f"severity {severity}. Set up diversion at KM {diversion_km}."
        )
        soft_warning = _trim_alert(
            f"Fog incident reported ahead near KM {km}. "
            f"Slow down to {safe_speed} km/h and drive with hazard lights."
        )
    else:
        toll_alert = _trim_alert(
            f"Highway emergency reported. Visibility {vis_label} m. "
            f"Reduce speed to {safe_speed} km/h. Location verification required."
        )
        amb_alert = _trim_alert(
            f"{inc.incidentId}: {casualty_note}. Location unavailable; "
            "contact reporter to confirm location before dispatch."
        )
        pol_alert = _trim_alert(
            f"{inc.incidentId}: {facts.vehicleCount} vehicle(s), severity {severity}. "
            "Location unavailable; verify location and coordinate response."
        )
        soft_warning = _trim_alert(
            f"Highway emergency reported ahead. Slow down to {safe_speed} km/h "
            "and drive with caution."
        )

    reason_parts = [
        f"Visibility {vis_label} m gives {safe_speed} km/h safe speed."
    ]

    if location_unknown or km is None:
        reason_parts.append(
            "Manual location callback required; KM-based unit dispatch omitted."
        )
    else:
        reason_parts.append(
            f"Upstream warning zone is {zone_len} km ({raw_dir})."
        )
        if ambulance is not None:
            reason_parts.append(
                f"Nearest available ambulance {ambulance.unitId} "
                f"(ETA {ambulance.etaMinutes} min)."
            )
        else:
            reason_parts.append("No available ambulance on matching carriageway.")

        if police is not None:
            reason_parts.append(
                f"Nearest available police {police.unitId} "
                f"(ETA {police.etaMinutes} min)."
            )
        else:
            reason_parts.append("No available police unit on matching carriageway.")

    latency_ms = max(1, int((time.perf_counter() - started) * 1000))

    return PlanResponse(
        safeSpeedKmph=safe_speed,
        upstreamWarningZone=UpstreamWarningZone(
            startKm=start_km,
            endKm=end_km,
            tollPlaza=toll_plaza,
        ),
        severity=severity,
        ambulance=ambulance,
        police=police,
        alertTexts=AlertTexts(
            toll=toll_alert,
            ambulance=amb_alert,
            police=pol_alert,
            softWarning=soft_warning,
        ),
        reasoning=" ".join(reason_parts),
        latencyMs=latency_ms,
    )
