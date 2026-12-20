from datetime import datetime, timezone
import math
import re
import time
from typing import Any, Optional

from app.llm_adapter import LLMAdapter, LLMUnavailableError, create_llm_adapter
from app.schemas import (
    ClusterConfig,
    ClusterReport,
    ClusterRequest,
    ClusterResponse,
    ConfidenceLevel,
    ExistingIncidentSummary,
    ExtractRequest,
    ExtractResponse,
    ExtractedFacts,
    Location,
    Severity,
)

EARTH_RADIUS_KM = 6371.0

_NUMBER_WORDS: dict[str, int] = {
    "one": 1,
    "two": 2,
    "three": 3,
    "four": 4,
    "five": 5,
    "six": 6,
    "seven": 7,
    "eight": 8,
    "ek": 1,
    "do": 2,
    "teen": 3,
    "char": 4,
    "chaar": 4,
    "paanch": 5,
    "panch": 5,
    "एक": 1,
    "दो": 2,
    "तीन": 3,
    "चार": 4,
    "पांच": 5,
    "पाँच": 5,
}

_LANDMARK_KM: dict[str, float] = {
    "pari chowk": 36.0,
    "pari toll": 36.0,
    "jewar toll": 38.0,
    "jewar": 38.0,
    "baldeo": 125.0,
    "mathura": 140.0,
}

_FIRE_RE = re.compile(
    r"\b(fire|burning|flames?|smoke|ablaze|aag|ag|dhuan|dhuva|jal\s*(?:gaya|gayi|rahi|raha))\b|आग|धुआ[ंँ]?|जल",
    re.IGNORECASE,
)
_INJURY_RE = re.compile(
    r"\b(injur\w*|hurt|bleed\w*|blood|wound\w*|critical|unconscious|fatal\w*|dead|ghayal|chot|khoon|behosh|dard|mar\s*gaya)\b|घायल|चोट|खून|बेहोश",
    re.IGNORECASE,
)
_TRAPPED_RE = re.compile(
    r"\b(trapped|stuck\s*inside|pinned|crushed|phans\w*|phasa|phasi|fansa|fas\s*gaye|dab\s*gaya|nikal\s*nahi)\b|फंस\w*|फंसा|फंसी",
    re.IGNORECASE,
)
_FUEL_LEAK_RE = re.compile(
    r"\b(fuel\s*leak|diesel|petrol|cng|gas\s*leak|oil\s*leak)\b",
    re.IGNORECASE,
)
_TRAFFIC_BLOCKED_RE = re.compile(
    r"\b(road\s*block\w*|lane\s*block\w*|traffic\s*(?:jam|halt|stop\w*|block\w*)|rasta\s*band|jaam)\b|जाम|रास्ता\s*बंद",
    re.IGNORECASE,
)
_VEHICLE_COUNT_RE = re.compile(
    r"(\d+|one|two|three|four|five|six|seven|eight|ek|do|teen|char|chaar|paanch|panch|एक|दो|तीन|चार|पांच|पाँच)\s*"
    r"(?:vehicles?|cars?|trucks?|buses?|bikes?|motorbikes?|scooters?|autos?|vans?|suvs?|gaadiyan|gadiyan|gaadi|gadi|गाड़ी|गाड़ियां|गाड़ियाँ|कार|ट्रक|बस)",
    re.IGNORECASE,
)
_KM_RE = re.compile(
    r"(?:\bkm|\bk\.m\.|\bkilometer|\bkilometre|\bmilepost|केएम)\s*[-:#]?\s*(\d+(?:\.\d+)?)",
    re.IGNORECASE,
)
_NOISE_RE = re.compile(
    r"^\s*(?:test(?:ing)?|hello+|hi+|hey|asdf+|qwerty|checking|ping|ok|false\s*alarm|wrong\s*number|nothing\s*happened|all\s*clear|traffic\s*(?:is\s*)?(?:normal|smooth|moving\s*fine))\s*[!.?]*\s*$",
    re.IGNORECASE,
)
_EMERGENCY_SIGNAL_RE = re.compile(
    r"\b(accident|crash\w*|collid\w*|collision|pile[\s-]*up|overturn\w*|flip\w*|hit|smash\w*|sos|help|emergency|ambulance|police|"
    r"takkar|takra\w*|palat|accident\s*ho|bachao|madad|gaadi|gadi|truck|car|bus|bike|fog|kohra|"
    r"aag|ag|dhuan|ghayal|phansa|fansa|khoon|hurt|injur\w*|fire|trapped)\b|दुर्घटना|टक्कर|टकरा|आग|घायल|फंस|मदद|बचाओ|एम्बुलेंस|कोहरा",
    re.IGNORECASE,
)
_DEVANAGARI_RE = re.compile(r"[\u0900-\u097F]")
_HINGLISH_RE = re.compile(
    r"\b(gaadi|gadi|gaadiyan|aag|dhuan|ghayal|phansa|phasi|fansa|fas|takra|takkar|ke\s*paas|ki\s*taraf|"
    r"ho\s*gaya|lag\s*gayi|ek\s*banda|log|kohra|madad|bachao|shayed|kuch\s*hua)\b",
    re.IGNORECASE,
)

_TWO_WHEELER_RE = re.compile(r"\b(bike|bikes|motorbike|motorcycles?|scooter|scooty|two[\s-]*wheeler)\b", re.IGNORECASE)
_HEAVY_RE = re.compile(r"\b(truck|trucks|lorry|tanker|trailer|dumper|bus|buses|tractor)\b", re.IGNORECASE)
_CAR_RE = re.compile(r"\b(car|cars|sedan|suv|cab|taxi|jeep|van)\b", re.IGNORECASE)
_OVERTURN_RE = re.compile(r"\b(overturn\w*|flip\w*|palat|ulta)\b", re.IGNORECASE)


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Great-circle distance in kilometers using Earth radius 6371 km."""
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lam = math.radians(lon2 - lon1)
    a = math.sin(d_phi / 2.0) ** 2 + math.cos(phi1) * math.cos(phi2) * (math.sin(d_lam / 2.0) ** 2)
    a = min(1.0, max(0.0, a))
    return 2.0 * EARTH_RADIUS_KM * math.asin(math.sqrt(a))


def parse_iso_utc(ts: Optional[str]) -> Optional[datetime]:
    """Parse an ISO-8601 timestamp string into timezone-aware UTC datetime."""
    if not ts:
        return None
    normalized = ts.strip()
    if normalized.endswith("Z"):
        normalized = normalized[:-1] + "+00:00"
    try:
        dt = datetime.fromisoformat(normalized)
    except ValueError:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def normalize_direction(direction: Optional[str]) -> Optional[str]:
    """Map carriageway aliases (UP/DOWN, DELHI_TO_AGRA/AGRA_TO_DELHI) to UP, DOWN, or None."""
    if not direction:
        return None
    d = direction.strip().upper().replace("-", "_").replace(" ", "_")
    if d in {"UP", "DELHI_TO_AGRA", "GREATER_NOIDA_TO_AGRA", "NOIDA_TO_AGRA", "NB", "NORTHBOUND"}:
        return "UP"
    if d in {"DOWN", "AGRA_TO_DELHI", "AGRA_TO_GREATER_NOIDA", "AGRA_TO_NOIDA", "SB", "SOUTHBOUND"}:
        return "DOWN"
    return None


def _detect_language(text: str, explicit_lang: Optional[str] = None) -> str:
    if explicit_lang:
        low = explicit_lang.lower()
        if low.startswith("hi") and not _DEVANAGARI_RE.search(text) and _HINGLISH_RE.search(text):
            return "hinglish"
        if low.startswith("hi"):
            return "hi"
    if _DEVANAGARI_RE.search(text):
        return "hi"
    if _HINGLISH_RE.search(text):
        return "hinglish"
    return "en"


def _extract_direction_hint(text: str) -> Optional[str]:
    low = text.lower()
    if any(k in low for k in ("agra side", "agra ki taraf", "towards agra", "delhi to agra", "to agra")):
        return "UP"
    if any(k in low for k in ("delhi side", "delhi ki taraf", "towards delhi", "noida side", "agra to delhi", "to delhi")):
        return "DOWN"
    return None


def _extract_landmark_hint(text: str) -> Optional[str]:
    low = text.lower()
    for landmark in _LANDMARK_KM:
        if landmark in low:
            return landmark
    if "toll" in low:
        return "toll"
    return None


def extract_facts_rules(text: str, explicit_lang: Optional[str] = None) -> dict[str, Any]:
    """Deterministic multilingual (English, Hindi, Hinglish) fact and hint extractor."""
    cleaned = text.strip()
    low = cleaned.lower()

    fire = bool(_FIRE_RE.search(cleaned))
    injuries = bool(_INJURY_RE.search(cleaned))
    trapped = bool(_TRAPPED_RE.search(cleaned))
    fuel_leak = bool(_FUEL_LEAK_RE.search(cleaned))
    traffic_blocked = bool(_TRAFFIC_BLOCKED_RE.search(cleaned))

    vehicle_count = 0
    for match in _VEHICLE_COUNT_RE.finditer(cleaned):
        token = match.group(1).lower()
        count = int(token) if token.isdigit() else _NUMBER_WORDS.get(token, 0)
        if count > vehicle_count:
            vehicle_count = count

    # Count distinct vehicle nouns when phrases like "truck and car collided" omit digits
    if vehicle_count == 0:
        distinct_types = sum(
            [
                1 if re.search(r"\b(truck|lorry|tanker|ट्रक)\b", low) else 0,
                1 if re.search(r"\b(car|sedan|suv|cab|taxi|कार)\b", low) else 0,
                1 if re.search(r"\b(bus|बस)\b", low) else 0,
                1 if re.search(r"\b(bike|motorcycle|scooter|auto)\b", low) else 0,
            ]
        )
        if distinct_types >= 2:
            vehicle_count = distinct_types
        elif re.search(r"\b(pileup|pile-up|pile up|chain\s*collision)\b", low):
            vehicle_count = 3
        elif re.search(r"\b(crash|accident|collision|takkar|takra|collided|overturn|flipped)\b|दुर्घटना|टक्कर|टकरा", low):
            vehicle_count = 1

    km_match = _KM_RE.search(cleaned)
    km_hint: Optional[float] = float(km_match.group(1)) if km_match else None
    if km_hint is not None and km_hint.is_integer():
        km_hint = int(km_hint)

    direction_hint = _extract_direction_hint(cleaned)
    landmark_hint = _extract_landmark_hint(cleaned)
    has_signal = bool(_EMERGENCY_SIGNAL_RE.search(cleaned)) or fire or injuries or trapped or vehicle_count > 0
    is_noise = bool(_NOISE_RE.match(cleaned)) or (not has_signal and len(cleaned) < 25)

    return {
        "language": _detect_language(cleaned, explicit_lang),
        "vehicleCount": vehicle_count,
        "fire": fire,
        "injuries": injuries,
        "trapped": trapped,
        "fuelLeak": fuel_leak if fuel_leak else None,
        "trafficBlocked": traffic_blocked if traffic_blocked else None,
        "kmMarkerHint": km_hint,
        "landmarkHint": landmark_hint,
        "directionHint": direction_hint,
        "isEmergency": not is_noise,
        "summary": None,
    }


def _combine_text(report: ClusterReport) -> str:
    transcript = (report.originalTranscript or "").strip()
    text = (report.text or "").strip()
    if transcript and text and transcript != text:
        return f"{transcript} ({text})"
    return transcript or text


def _merge_client_facts(base: ExtractedFacts, client_facts: Optional[dict[str, Any]]) -> ExtractedFacts:
    """Merge client-provided slot facts without inventing unknown fields."""
    if not client_facts:
        return base
    vc = base.vehicleCount
    raw_vc = client_facts.get("vehicleCount")
    if isinstance(raw_vc, int) and raw_vc > vc:
        vc = raw_vc
    fire = base.fire or bool(client_facts.get("fire") is True) or bool(client_facts.get("fireOrSmoke") is True)
    injuries = base.injuries or bool(client_facts.get("injuries") is True)
    trapped = base.trapped or bool(client_facts.get("trapped") is True)
    return ExtractedFacts(vehicleCount=vc, fire=fire, injuries=injuries, trapped=trapped)


def _merge_incident_facts(existing: ExtractedFacts, incoming: ExtractedFacts) -> ExtractedFacts:
    return ExtractedFacts(
        vehicleCount=max(existing.vehicleCount, incoming.vehicleCount),
        fire=existing.fire or incoming.fire,
        injuries=existing.injuries or incoming.injuries,
        trapped=existing.trapped or incoming.trapped,
    )


def _severity_from(
    facts: ExtractedFacts,
    report_count: int,
    has_victim_sos: bool = False,
    fuel_leak: bool = False,
    is_noise: bool = False,
    is_vague: bool = False,
) -> Severity:
    if is_noise:
        return "LOW"
    if facts.fire or facts.trapped or facts.vehicleCount >= 3:
        return "CRITICAL"
    if facts.injuries or fuel_leak or facts.vehicleCount == 2 or has_victim_sos:
        return "HIGH"
    if facts.vehicleCount == 1:
        return "MEDIUM"
    return "LOW" if (report_count <= 1 or is_vague) else "MEDIUM"


def _confidence_from(
    report_count: int,
    sources: list[str],
    tight_agreement: bool = False,
    location_unknown: bool = False,
    is_noise: bool = False,
    is_vague: bool = False,
    llm_boost: float = 0.0,
) -> tuple[float, ConfidenceLevel]:
    if is_noise:
        return 0.15, "LOW"
    base = 0.35 if not is_vague else 0.25
    extra_reports = min(0.40, max(0, report_count - 1) * 0.15)
    diversity = 0.15 if len({s.upper() for s in sources if s}) > 1 else 0.0
    agreement = 0.10 if (tight_agreement and report_count > 1) else 0.0
    score = base + extra_reports + diversity + agreement + llm_boost
    if location_unknown:
        score = min(score, 0.45)
    score = round(min(1.0, max(0.0, score)), 2)
    level: ConfidenceLevel = "LOW" if score < 0.5 else ("MEDIUM" if score <= 0.8 else "HIGH")
    return score, level


def _crash_signature(text: str) -> set[str]:
    tags: set[str] = set()
    if _TWO_WHEELER_RE.search(text):
        tags.add("two_wheeler")
    if _HEAVY_RE.search(text):
        tags.add("heavy_vehicle")
    if _CAR_RE.search(text):
        tags.add("car")
    if _OVERTURN_RE.search(text):
        tags.add("overturn")
    return tags


def _texts_have_conflicting_descriptions(
    new_text: str,
    new_km: Optional[float],
    other_texts: list[str],
    other_km: Optional[float],
) -> bool:
    """Detect distinct nearby crashes (e.g., 'truck overturned' vs 'two bikes collided' 1 km apart)."""
    combined_other_text = " ".join(t for t in other_texts if t).strip()
    if not combined_other_text:
        return False

    new_sig = _crash_signature(new_text)
    other_sig = _crash_signature(combined_other_text)

    if "two_wheeler" in new_sig and "two_wheeler" not in other_sig and (
        "heavy_vehicle" in other_sig or "overturn" in other_sig or "car" in other_sig
    ):
        return True
    if "two_wheeler" in other_sig and "two_wheeler" not in new_sig and (
        "heavy_vehicle" in new_sig or "overturn" in new_sig or "car" in new_sig
    ):
        return True

    # Conflicting explicit KM markers >= 0.8 km apart
    if new_km is not None and other_km is not None and abs(float(new_km) - float(other_km)) >= 0.8:
        if _KM_RE.search(new_text) or _KM_RE.search(combined_other_text):
            return True

    return False


def _has_conflicting_descriptions(
    new_text: str,
    new_km: Optional[float],
    inc: ExistingIncidentSummary,
    inc_candidates: list[ClusterReport],
) -> bool:
    inc_texts = [inc.summary or ""] + [_combine_text(r) for r in inc_candidates]
    other_km = float(inc.location.kmMarker) if inc.location is not None else None
    return _texts_have_conflicting_descriptions(new_text, new_km, inc_texts, other_km)


def _resolve_km_marker(report: ClusterReport, extracted: dict[str, Any]) -> Optional[float]:
    if report.kmMarker is not None:
        return float(report.kmMarker)
    if extracted.get("kmMarkerHint") is not None:
        return float(extracted["kmMarkerHint"])
    landmark = str(extracted.get("landmarkHint") or "").lower()
    return _LANDMARK_KM.get(landmark)


def _format_km_out(km_val: Optional[float]) -> int | float:
    if km_val is None:
        return 0
    return int(km_val) if isinstance(km_val, float) and km_val.is_integer() else km_val


def _is_victim_sos(report: ClusterReport) -> bool:
    return (
        (report.reportingMode or "").upper() == "QUICK_SOS"
        or (report.reporterType or "").upper() == "VICTIM"
        or report.source == "VOICE_SOS"
    )


def _compute_reporter_breakdown(reports: list[ClusterReport], existing: Optional[ExistingIncidentSummary] = None) -> dict[str, int]:
    counts = {
        "eyewitnessCount": 0,
        "victimCount": 0,
        "sensorCount": 0,
        "simulatorCount": 0,
    }
    if existing and existing.reporterBreakdown:
        for k in counts:
            counts[k] = int(existing.reporterBreakdown.get(k, 0))
        reports_to_count = reports[-1:]  # add only the newly merged report
    else:
        reports_to_count = reports

    for r in reports_to_count:
        src = r.source.upper()
        rtype = (r.reporterType or "").upper()
        if rtype == "VICTIM" or src == "VOICE_SOS":
            counts["victimCount"] += 1
        elif src == "TOLL_SENSOR":
            counts["sensorCount"] += 1
        elif src == "SIMULATOR":
            counts["simulatorCount"] += 1
        else:
            counts["eyewitnessCount"] += 1
    return counts


def _extract_with_optional_llm(
    text: str,
    explicit_lang: Optional[str],
    mode: str,
    llm_client: LLMAdapter,
) -> tuple[dict[str, Any], bool]:
    rules = extract_facts_rules(text, explicit_lang=explicit_lang)
    if mode != "AUTO" or not llm_client.is_enabled() or not text.strip():
        return rules, False

    try:
        llm = llm_client.extract_facts(text, timeout_s=8.0)
    except LLMUnavailableError:
        return rules, False

    merged = dict(rules)
    if llm.language:
        merged["language"] = llm.language
    if llm.vehicleCount is not None:
        merged["vehicleCount"] = max(rules["vehicleCount"], llm.vehicleCount)
    if llm.fire is not None:
        merged["fire"] = bool(rules["fire"] or llm.fire)
    if llm.injuries is not None:
        merged["injuries"] = bool(rules["injuries"] or llm.injuries)
    if llm.trapped is not None:
        merged["trapped"] = bool(rules["trapped"] or llm.trapped)
    if llm.fuelLeak is not None:
        merged["fuelLeak"] = bool(rules["fuelLeak"] or llm.fuelLeak)
    if llm.trafficBlocked is not None:
        merged["trafficBlocked"] = bool(rules["trafficBlocked"] or llm.trafficBlocked)
    if llm.kmMarkerHint is not None and merged["kmMarkerHint"] is None:
        merged["kmMarkerHint"] = llm.kmMarkerHint
    if llm.landmarkHint and not merged["landmarkHint"]:
        merged["landmarkHint"] = llm.landmarkHint
    if llm.directionHint and not merged["directionHint"]:
        merged["directionHint"] = llm.directionHint
    merged["isEmergency"] = bool(llm.isEmergency or rules["fire"] or rules["injuries"] or rules["trapped"] or rules["vehicleCount"] > 0)
    merged["summary"] = llm.summary
    return merged, True


def extract_report_endpoint(
    req: ExtractRequest,
    llm_client: Optional[LLMAdapter] = None,
    bedrock_client: Optional[LLMAdapter] = None,
) -> ExtractResponse:
    """Standalone fact extraction helper backing POST /extract."""
    started = time.perf_counter()
    client = llm_client or bedrock_client or create_llm_adapter()
    combined = (req.originalTranscript or "").strip() or req.text.strip()
    if req.originalTranscript and req.text and req.originalTranscript.strip() != req.text.strip():
        combined = f"{req.originalTranscript.strip()} ({req.text.strip()})"

    extracted, used_llm = _extract_with_optional_llm(
        combined,
        explicit_lang=req.language,
        mode=req.mode,
        llm_client=client,
    )
    latency_ms = max(1, int((time.perf_counter() - started) * 1000))
    return ExtractResponse(
        language=str(extracted["language"]),
        extractedFacts={
            "vehicleCount": extracted["vehicleCount"] if extracted["vehicleCount"] > 0 else None,
            "fire": True if extracted["fire"] else None,
            "injuries": True if extracted["injuries"] else None,
            "trapped": True if extracted["trapped"] else None,
        },
        locationHints={
            "kmMarker": extracted["kmMarkerHint"],
            "landmark": extracted["landmarkHint"],
            "direction": extracted["directionHint"],
        },
        isEmergency=bool(extracted["isEmergency"]),
        usedLLM=used_llm,
        latencyMs=latency_ms,
    )


def cluster_reports(
    req: ClusterRequest,
    llm_client: Optional[LLMAdapter] = None,
    bedrock_client: Optional[LLMAdapter] = None,
) -> ClusterResponse:
    """Spatiotemporal, carriageway-aware, and LLM-assisted report clustering (Member B)."""
    started = time.perf_counter()
    cfg = req.config or ClusterConfig()
    client = llm_client or bedrock_client or create_llm_adapter()
    report = req.newReport
    combined_text = _combine_text(report)
    victim_sos = _is_victim_sos(report)

    extracted, used_llm = _extract_with_optional_llm(
        combined_text,
        explicit_lang=report.language,
        mode=req.mode,
        llm_client=client,
    )
    facts = _merge_client_facts(
        ExtractedFacts(
            vehicleCount=int(extracted["vehicleCount"]),
            fire=bool(extracted["fire"]),
            injuries=bool(extracted["injuries"]),
            trapped=bool(extracted["trapped"]),
        ),
        report.extractedFacts,
    )
    fuel_leak = bool(extracted.get("fuelLeak"))
    is_emergency = bool(extracted["isEmergency"]) or victim_sos or facts.fire or facts.injuries or facts.trapped or facts.vehicleCount > 0

    resolved_dir_str = report.direction or extracted.get("directionHint")
    report_canon_dir = normalize_direction(resolved_dir_str)
    report_km = _resolve_km_marker(report, extracted)
    new_time = parse_iso_utc(report.createdAt)
    gps_missing = report.lat is None or report.lon is None

    # Group candidateReports by incidentId for conflicting-description & mergedReportIds tracking
    candidates_by_inc: dict[str, list[ClusterReport]] = {}
    unassigned_candidates: list[ClusterReport] = []
    seen_unassigned_ids: set[str] = {report.reportId}
    for cand in req.candidateReports:
        if cand.incidentId:
            candidates_by_inc.setdefault(cand.incidentId, []).append(cand)
        elif cand.reportId not in seen_unassigned_ids:
            seen_unassigned_ids.add(cand.reportId)
            unassigned_candidates.append(cand)

    best_match: Optional[tuple[ExistingIncidentSummary, float, str, float]] = None

    for inc in req.existingIncidents:
        inc_loc = inc.location
        if inc_loc is None:
            continue

        # 1. Time-window filter
        inc_time = parse_iso_utc(inc.updatedAt or inc.latestReportAt)
        if new_time is not None and inc_time is not None:
            if abs((new_time - inc_time).total_seconds()) > cfg.windowMinutes * 60:
                continue

        # 2. Highway direction / carriageway exclusion (opposite carriageways never merge)
        inc_canon_dir = normalize_direction(inc_loc.direction)
        if report_canon_dir and inc_canon_dir and report_canon_dir != inc_canon_dir:
            continue

        inc_cands = candidates_by_inc.get(inc.incidentId, [])
        km_diff = abs(report_km - float(inc_loc.kmMarker)) if report_km is not None else None

        # 3. Null-GPS Quick SOS path: match via KM marker or landmark
        if gps_missing:
            landmark = str(extracted.get("landmarkHint") or "").lower()
            landmark_matches = bool(landmark and landmark != "toll" and inc.summary and landmark in inc.summary.lower())
            if km_diff is not None and km_diff <= cfg.radiusKm:
                eff_d = km_diff
                reason = f"Null-GPS report matched {inc.incidentId} via KM {inc_loc.kmMarker} ({km_diff:.2f} km diff)."
                if best_match is None or eff_d < best_match[1]:
                    best_match = (inc, eff_d, reason, 0.0)
            elif landmark_matches:
                eff_d = 0.5
                reason = f"Null-GPS report matched {inc.incidentId} via landmark '{landmark}'."
                if best_match is None or eff_d < best_match[1]:
                    best_match = (inc, eff_d, reason, 0.0)
            continue

        # 4. Haversine distance + KM marker trust check
        d_km = haversine_km(float(report.lat), float(report.lon), float(inc_loc.lat), float(inc_loc.lon))

        # Reject if explicit KM markers are far apart (> borderlineKm) despite noisy GPS
        if km_diff is not None and km_diff > cfg.borderlineKm and _KM_RE.search(combined_text):
            continue

        # Weak-GPS fallback: if explicit KM markers match within 0.8 km and GPS is within borderlineKm
        effective_d = min(d_km, km_diff) if (km_diff is not None and km_diff <= 0.8 and d_km <= cfg.borderlineKm) else d_km

        if effective_d <= cfg.radiusKm:
            conflicting = effective_d > 0.35 and _has_conflicting_descriptions(
                combined_text, report_km, inc, inc_cands
            )
            if conflicting:
                # Ask Bedrock on ambiguous conflict if enabled; otherwise keep separate
                if req.mode == "AUTO" and client.is_enabled():
                    try:
                        judgment = client.judge_borderline_merge(
                            combined_text,
                            {"kmMarker": report_km, "direction": resolved_dir_str, "source": report.source},
                            {
                                "incidentId": inc.incidentId,
                                "location": inc_loc.model_dump(),
                                "summary": inc.summary,
                                "extractedFacts": inc.extractedFacts.model_dump() if inc.extractedFacts else {},
                            },
                            effective_d,
                            timeout_s=8.0,
                        )
                        used_llm = True
                        if not judgment.sameIncident:
                            continue
                        reason = judgment.reasoning or f"Bedrock confirmed merge at {effective_d:.2f} km."
                        if best_match is None or effective_d < best_match[1]:
                            best_match = (inc, effective_d, reason, judgment.confidenceBoost)
                    except LLMUnavailableError:
                        continue
                else:
                    continue
            else:
                reason = (
                    f"Within {effective_d:.2f} km and {cfg.windowMinutes} min of {inc.incidentId} "
                    f"on the same carriageway ({client.provider_name if used_llm else 'rules'})."
                )
                if best_match is None or effective_d < best_match[1]:
                    best_match = (inc, effective_d, reason, 0.0)

        elif cfg.radiusKm < effective_d <= cfg.borderlineKm:
            # 5. Borderline match (1.5-3.0 km): invoke Bedrock for semantic merge decision
            if req.mode == "AUTO" and client.is_enabled():
                try:
                    judgment = client.judge_borderline_merge(
                        combined_text,
                        {"kmMarker": report_km, "direction": resolved_dir_str, "source": report.source},
                        {
                            "incidentId": inc.incidentId,
                            "location": inc_loc.model_dump(),
                            "summary": inc.summary,
                            "extractedFacts": inc.extractedFacts.model_dump() if inc.extractedFacts else {},
                        },
                        effective_d,
                        timeout_s=8.0,
                    )
                    used_llm = True
                    if judgment.sameIncident:
                        reason = judgment.reasoning or (
                            f"Borderline distance {effective_d:.2f} km resolved as same incident via Bedrock."
                        )
                        if best_match is None or effective_d < best_match[1]:
                            best_match = (inc, effective_d, reason, judgment.confidenceBoost)
                except LLMUnavailableError:
                    continue

    # Case A: MERGE into best matching existing incident
    if best_match is not None:
        inc, dist_km, reason, llm_boost = best_match
        inc_loc = inc.location
        assert inc_loc is not None
        merged_facts = _merge_incident_facts(inc.extractedFacts or ExtractedFacts(vehicleCount=0, fire=False, injuries=False, trapped=False), facts)
        new_count = inc.reportCount + 1
        all_sources = list(inc.sources) + [report.source]
        has_victim = bool(inc.hasVictimSOS) or victim_sos
        confidence, conf_level = _confidence_from(
            new_count,
            all_sources,
            tight_agreement=(dist_km <= 0.5),
            location_unknown=False,
            llm_boost=llm_boost,
        )
        severity = _severity_from(merged_facts, new_count, has_victim_sos=has_victim, fuel_leak=fuel_leak)
        cand_ids = [r.reportId for r in candidates_by_inc.get(inc.incidentId, [])]
        merged_ids = list(dict.fromkeys(cand_ids + [report.reportId]))
        breakdown = _compute_reporter_breakdown(candidates_by_inc.get(inc.incidentId, []) + [report], existing=inc)
        km_display = inc_loc.kmMarker
        summary = (
            str(extracted["summary"])
            if extracted.get("summary") and new_count <= 2
            else (
                f"{new_count} reports describe a "
                f"{'fire ' if merged_facts.fire else ''}"
                f"{'multi-vehicle ' if merged_facts.vehicleCount >= 2 else ''}"
                f"incident near KM {km_display}."
            )
        )
        latency_ms = max(1, int((time.perf_counter() - started) * 1000))
        return ClusterResponse(
            decision="MERGE",
            incidentId=inc.incidentId,
            center=Location(
                lat=inc_loc.lat,
                lon=inc_loc.lon,
                kmMarker=inc_loc.kmMarker,
                direction=inc_loc.direction or resolved_dir_str,
            ),
            reportCount=new_count,
            confidence=confidence,
            confidenceLevel=conf_level,
            extractedFacts=merged_facts,
            severityHint=severity,
            summary=summary,
            reasoning=reason,
            usedLLM=used_llm,
            mergedReportIds=merged_ids,
            locationUnknown=False,
            hasVictimSOS=has_victim,
            reporterBreakdown=breakdown,
            latencyMs=latency_ms,
        )

    # Case B: NOISE isolation (non-emergency gibberish/test chatter, never Quick SOS)
    if not is_emergency and not victim_sos:
        km_out = _format_km_out(report_km)
        center_lat = float(report.lat) if report.lat is not None else 0.0
        center_lon = float(report.lon) if report.lon is not None else 0.0
        confidence, conf_level = _confidence_from(1, [report.source], is_noise=True)
        latency_ms = max(1, int((time.perf_counter() - started) * 1000))
        return ClusterResponse(
            decision="NOISE",
            incidentId=None,
            center=Location(
                lat=center_lat,
                lon=center_lon,
                kmMarker=km_out,
                direction=resolved_dir_str,
            ),
            reportCount=1,
            confidence=confidence,
            confidenceLevel=conf_level,
            extractedFacts=facts,
            severityHint="LOW",
            summary=f"Isolated non-emergency or unverified noise near KM {km_out}.",
            reasoning="Text contains no emergency crash indicators and matches no active incident within window.",
            usedLLM=used_llm,
            mergedReportIds=[report.reportId],
            locationUnknown=gps_missing,
            hasVictimSOS=False,
            reporterBreakdown=_compute_reporter_breakdown([report]),
            latencyMs=latency_ms,
        )

    # Case B2: Group newReport with compatible unassigned candidateReports (no persistent incidentId yet)
    matched_unassigned: list[tuple[ClusterReport, ExtractedFacts, bool, Optional[float], Optional[str], float]] = []
    group_canon_dir = report_canon_dir
    group_dir_str = resolved_dir_str
    best_cand_llm_boost = 0.0

    for cand in unassigned_candidates:
        cand_text = _combine_text(cand)
        cand_extracted = extract_facts_rules(cand_text, explicit_lang=cand.language)
        cand_facts = _merge_client_facts(
            ExtractedFacts(
                vehicleCount=int(cand_extracted["vehicleCount"]),
                fire=bool(cand_extracted["fire"]),
                injuries=bool(cand_extracted["injuries"]),
                trapped=bool(cand_extracted["trapped"]),
            ),
            cand.extractedFacts,
        )
        cand_victim_sos = _is_victim_sos(cand)
        cand_is_emergency = (
            bool(cand_extracted["isEmergency"])
            or cand_victim_sos
            or cand_facts.fire
            or cand_facts.injuries
            or cand_facts.trapped
            or cand_facts.vehicleCount > 0
        )
        if not cand_is_emergency and not cand_victim_sos:
            continue

        # Time-window filter
        cand_time = parse_iso_utc(cand.createdAt)
        if new_time is not None and cand_time is not None:
            if abs((new_time - cand_time).total_seconds()) > cfg.windowMinutes * 60:
                continue

        # Carriageway-direction exclusion (opposite carriageways never merge)
        cand_dir_str = cand.direction or cand_extracted.get("directionHint")
        cand_canon_dir = normalize_direction(cand_dir_str)
        if group_canon_dir and cand_canon_dir and group_canon_dir != cand_canon_dir:
            continue

        cand_km = _resolve_km_marker(cand, cand_extracted)
        km_diff = abs(report_km - cand_km) if (report_km is not None and cand_km is not None) else None
        cand_gps_missing = cand.lat is None or cand.lon is None

        effective_d: Optional[float] = None
        llm_boost = 0.0

        if not gps_missing and not cand_gps_missing:
            d_km = haversine_km(float(report.lat), float(report.lon), float(cand.lat), float(cand.lon))
            if km_diff is not None and km_diff > cfg.borderlineKm and (_KM_RE.search(combined_text) or _KM_RE.search(cand_text)):
                continue
            effective_d = min(d_km, km_diff) if (km_diff is not None and km_diff <= 0.8 and d_km <= cfg.borderlineKm) else d_km
        else:
            # Missing GPS: use compatible KM marker or non-generic landmark; never assume unknown locations match
            if km_diff is not None and km_diff <= cfg.radiusKm:
                effective_d = km_diff
            else:
                new_landmark = str(extracted.get("landmarkHint") or "").lower()
                cand_landmark = str(cand_extracted.get("landmarkHint") or "").lower()
                if new_landmark and new_landmark != "toll" and new_landmark == cand_landmark:
                    effective_d = 0.5
                else:
                    continue

        if effective_d is None:
            continue

        if effective_d <= cfg.radiusKm:
            conflicting = effective_d > 0.35 and _texts_have_conflicting_descriptions(
                combined_text, report_km, [cand_text], cand_km
            )
            if conflicting:
                if req.mode == "AUTO" and client.is_enabled():
                    try:
                        judgment = client.judge_borderline_merge(
                            combined_text,
                            {"kmMarker": report_km, "direction": resolved_dir_str, "source": report.source},
                            {
                                "reportId": cand.reportId,
                                "kmMarker": cand_km,
                                "direction": cand_dir_str,
                                "summary": cand_text,
                                "extractedFacts": cand_facts.model_dump(),
                            },
                            effective_d,
                            timeout_s=8.0,
                        )
                        used_llm = True
                        if not judgment.sameIncident:
                            continue
                        llm_boost = judgment.confidenceBoost
                    except LLMUnavailableError:
                        continue
                else:
                    continue
        elif cfg.radiusKm < effective_d <= cfg.borderlineKm:
            if req.mode == "AUTO" and client.is_enabled():
                try:
                    judgment = client.judge_borderline_merge(
                        combined_text,
                        {"kmMarker": report_km, "direction": resolved_dir_str, "source": report.source},
                        {
                            "reportId": cand.reportId,
                            "kmMarker": cand_km,
                            "direction": cand_dir_str,
                            "summary": cand_text,
                            "extractedFacts": cand_facts.model_dump(),
                        },
                        effective_d,
                        timeout_s=8.0,
                    )
                    used_llm = True
                    if not judgment.sameIncident:
                        continue
                    llm_boost = judgment.confidenceBoost
                except LLMUnavailableError:
                    continue
            else:
                continue
        else:
            continue

        if not group_canon_dir and cand_canon_dir:
            group_canon_dir = cand_canon_dir
        if not group_dir_str and cand_dir_str:
            group_dir_str = cand_dir_str
        best_cand_llm_boost = max(best_cand_llm_boost, llm_boost)
        matched_unassigned.append(
            (cand, cand_facts, bool(cand_extracted.get("fuelLeak")), cand_km, cand_dir_str, effective_d)
        )

    if matched_unassigned:
        grouped_reports = [m[0] for m in matched_unassigned] + [report]
        merged_facts = facts
        group_fuel_leak = fuel_leak
        km_values: list[float] = [report_km] if report_km is not None else []
        min_dist = min(m[5] for m in matched_unassigned)

        for _, cand_facts, cand_fuel, cand_km, _, _ in matched_unassigned:
            merged_facts = _merge_incident_facts(merged_facts, cand_facts)
            group_fuel_leak = group_fuel_leak or cand_fuel
            if cand_km is not None:
                km_values.append(cand_km)

        gps_reports = [r for r in grouped_reports if r.lat is not None and r.lon is not None]
        if gps_reports:
            center_lat = round(sum(float(r.lat) for r in gps_reports) / len(gps_reports), 6)
            center_lon = round(sum(float(r.lon) for r in gps_reports) / len(gps_reports), 6)
        else:
            center_lat = 0.0
            center_lon = 0.0

        avg_km = round(sum(km_values) / len(km_values), 2) if km_values else None
        km_out = _format_km_out(avg_km)
        location_unknown = (not gps_reports) and (not km_values)
        new_count = len(grouped_reports)
        all_sources = [r.source for r in grouped_reports]
        has_victim = victim_sos or any(_is_victim_sos(r) for r in grouped_reports)
        confidence, conf_level = _confidence_from(
            new_count,
            all_sources,
            tight_agreement=(min_dist <= 0.5),
            location_unknown=location_unknown,
            llm_boost=best_cand_llm_boost,
        )
        severity = _severity_from(
            merged_facts,
            new_count,
            has_victim_sos=has_victim,
            fuel_leak=group_fuel_leak,
        )
        merged_ids = list(dict.fromkeys(r.reportId for r in grouped_reports))
        breakdown = _compute_reporter_breakdown(grouped_reports)
        summary = (
            f"{new_count} reports describe a "
            f"{'fire ' if merged_facts.fire else ''}"
            f"{'multi-vehicle ' if merged_facts.vehicleCount >= 2 else ''}"
            f"incident near KM {km_out}."
        )
        reason = (
            f"Grouped {new_count} unassigned reports within {cfg.radiusKm:.1f} km and {cfg.windowMinutes} min "
            f"on the same carriageway ({client.provider_name if used_llm else 'rules'})."
        )
        latency_ms = max(1, int((time.perf_counter() - started) * 1000))
        return ClusterResponse(
            decision="NEW_INCIDENT",
            incidentId=None,
            center=Location(
                lat=center_lat,
                lon=center_lon,
                kmMarker=km_out,
                direction=group_dir_str,
            ),
            reportCount=new_count,
            confidence=confidence,
            confidenceLevel=conf_level,
            extractedFacts=merged_facts,
            severityHint=severity,
            summary=summary,
            reasoning=reason,
            usedLLM=used_llm,
            mergedReportIds=merged_ids,
            locationUnknown=location_unknown,
            hasVictimSOS=has_victim,
            reporterBreakdown=breakdown,
            latencyMs=latency_ms,
        )

    # Case C: NEW_INCIDENT (including Null-GPS Quick SOS fallback with locationUnknown=True)
    is_vague = not (facts.fire or facts.injuries or facts.trapped or facts.vehicleCount > 0)
    location_unknown = gps_missing and report_km is None
    km_val = report_km
    km_out = (
        int(km_val)
        if isinstance(km_val, float) and km_val.is_integer()
        else km_val
    )
    center_lat = float(report.lat) if report.lat is not None else None
    center_lon = float(report.lon) if report.lon is not None else None

    confidence, conf_level = _confidence_from(
        1,
        [report.source],
        location_unknown=location_unknown,
        is_vague=is_vague and not victim_sos,
    )
    severity = _severity_from(
        facts,
        1,
        has_victim_sos=victim_sos,
        fuel_leak=fuel_leak,
        is_vague=is_vague,
    )
    if location_unknown:
        summary = "Quick Victim SOS received with unknown GPS/KM location (manual callback required)."
        reason = "Null-GPS SOS matched no open incident; created unlocated LOW-confidence incident so SOS is never dropped."
    else:
        summary = (
            str(extracted["summary"])
            if extracted.get("summary")
            else "Emergency report received; exact highway location unavailable."
        )
        reason = (
            f"No matching open incident within {cfg.radiusKm:.1f} km and {cfg.windowMinutes} min "
            f"({f'{client.provider_name} extraction' if used_llm else 'rule-based clustering'})."
        )

    latency_ms = max(1, int((time.perf_counter() - started) * 1000))
    return ClusterResponse(
        decision="NEW_INCIDENT",
        incidentId=None,
        center=Location(
            lat=center_lat,
            lon=center_lon,
            kmMarker=km_out,
            direction=resolved_dir_str,
        ),
        reportCount=1,
        confidence=confidence,
        confidenceLevel=conf_level,
        extractedFacts=facts,
        severityHint=severity,
        summary=summary,
        reasoning=reason,
        usedLLM=used_llm,
        mergedReportIds=[report.reportId],
        locationUnknown=location_unknown,
        hasVictimSOS=victim_sos,
        reporterBreakdown=_compute_reporter_breakdown([report]),
        latencyMs=latency_ms,
    )
