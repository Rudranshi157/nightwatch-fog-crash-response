from datetime import datetime, timedelta, timezone
import sys
import time
from pathlib import Path

from fastapi.testclient import TestClient

AI_DIR = Path(__file__).resolve().parents[1]
if str(AI_DIR) not in sys.path:
    sys.path.insert(0, str(AI_DIR))

from app.bedrock_client import BedrockClient  # noqa: E402
from app.cluster import cluster_reports, haversine_km  # noqa: E402
from app.main import app  # noqa: E402
from app.schemas import ClusterRequest  # noqa: E402

client = TestClient(app)


def _km_lat(km: float) -> float:
    return round(28.6 + (km - 38.0) * 0.009, 6)


def _ts(offset_seconds: int = 0) -> str:
    base = datetime(2026, 12, 18, 3, 40, 0, tzinfo=timezone.utc)
    return (base + timedelta(seconds=offset_seconds)).isoformat().replace("+00:00", "Z")


def test_haversine_known_distance() -> None:
    # ~1.0 km along meridian (0.009 deg lat ~ 1.00 km)
    d = haversine_km(_km_lat(42.0), 77.2, _km_lat(43.0), 77.2)
    assert 0.9 <= d <= 1.1


def test_eight_report_km42_merge_and_14km_separate(monkeypatch) -> None:
    monkeypatch.delenv("BEDROCK_MODEL_ID", raising=False)
    burst_texts = [
        "gaadi mein aag lag gayi, bada accident",
        "3 cars pileup, fog very dense",
        "truck and car collided, someone trapped",
        "gadi phans gayi, injured people",
        "big crash near toll, fire visible",
        "multiple vehicles crashed, help",
        "accident ho gaya, ghayal log",
        "pileup, cannot see anything",
    ]
    existing_incidents = []
    candidates = []
    last_merge = None

    for i, text in enumerate(burst_texts):
        report = {
            "reportId": f"RPT-B{i}",
            "text": text,
            "lat": _km_lat(42.0) + i * 0.0003,
            "lon": 77.2,
            "kmMarker": 42,
            "direction": "UP",
            "source": "TOLL_SENSOR" if i == 5 else "CALLER",
            "createdAt": _ts(i * 15),
        }
        res = cluster_reports(
            ClusterRequest.model_validate(
                {
                    "newReport": report,
                    "candidateReports": list(candidates),
                    "existingIncidents": list(existing_incidents),
                }
            )
        )
        if i == 0:
            assert res.decision == "NEW_INCIDENT"
            existing_incidents.append(
                {
                    "incidentId": "INC-2026-104",
                    "location": res.center.model_dump(),
                    "reportCount": 1,
                    "extractedFacts": res.extractedFacts.model_dump(),
                    "sources": [report["source"]],
                    "updatedAt": report["createdAt"],
                    "summary": res.summary,
                }
            )
        else:
            assert res.decision == "MERGE"
            assert res.incidentId == "INC-2026-104"
            existing_incidents[0]["reportCount"] = res.reportCount
            existing_incidents[0]["extractedFacts"] = res.extractedFacts.model_dump()
            existing_incidents[0]["sources"].append(report["source"])
            existing_incidents[0]["updatedAt"] = report["createdAt"]
            existing_incidents[0]["summary"] = res.summary
            last_merge = res
        candidates.append({**report, "incidentId": "INC-2026-104"})

    assert last_merge is not None
    assert last_merge.reportCount == 8
    assert last_merge.confidenceLevel == "HIGH"
    assert last_merge.severityHint == "CRITICAL"
    assert last_merge.extractedFacts.fire is True
    assert last_merge.extractedFacts.trapped is True
    assert last_merge.extractedFacts.injuries is True
    assert last_merge.extractedFacts.vehicleCount >= 3

    # Unrelated report 14 km away (KM 56) must NOT merge
    far_res = cluster_reports(
        ClusterRequest.model_validate(
            {
                "newReport": {
                    "reportId": "RPT-FAR-56",
                    "text": "small accident near KM 56",
                    "lat": _km_lat(56.0),
                    "lon": 77.2,
                    "kmMarker": 56,
                    "direction": "UP",
                    "source": "CALLER",
                    "createdAt": _ts(150),
                },
                "candidateReports": candidates,
                "existingIncidents": existing_incidents,
            }
        )
    )
    assert far_res.decision == "NEW_INCIDENT"
    assert far_res.incidentId is None


def test_opposite_carriageway_never_merges_even_close(monkeypatch) -> None:
    monkeypatch.delenv("BEDROCK_MODEL_ID", raising=False)
    for dir_new, dir_inc in [("DOWN", "UP"), ("AGRA_TO_DELHI", "DELHI_TO_AGRA")]:
        res = cluster_reports(
            ClusterRequest.model_validate(
                {
                    "newReport": {
                        "reportId": "RPT-OPP",
                        "text": "2 cars crashed at KM 42",
                        "lat": _km_lat(42.0),
                        "lon": 77.2002,
                        "kmMarker": 42,
                        "direction": dir_new,
                        "source": "CALLER",
                        "createdAt": _ts(30),
                    },
                    "candidateReports": [],
                    "existingIncidents": [
                        {
                            "incidentId": "INC-2026-104",
                            "location": {
                                "lat": _km_lat(42.0),
                                "lon": 77.2,
                                "kmMarker": 42,
                                "direction": dir_inc,
                            },
                            "reportCount": 2,
                            "extractedFacts": {
                                "vehicleCount": 2,
                                "fire": False,
                                "injuries": False,
                                "trapped": False,
                            },
                            "sources": ["CALLER", "CALLER"],
                            "updatedAt": _ts(0),
                        }
                    ],
                }
            )
        )
        assert res.decision == "NEW_INCIDENT"
        assert res.incidentId is None


def test_two_distinct_crashes_one_km_apart_do_not_merge(monkeypatch) -> None:
    monkeypatch.delenv("BEDROCK_MODEL_ID", raising=False)
    res = cluster_reports(
        ClusterRequest.model_validate(
            {
                "newReport": {
                    "reportId": "RPT-BIKE",
                    "text": "two bikes collided near KM 43",
                    "lat": _km_lat(43.0),
                    "lon": 77.2,
                    "kmMarker": 43,
                    "direction": "UP",
                    "source": "CALLER",
                    "createdAt": _ts(40),
                },
                "candidateReports": [
                    {
                        "reportId": "RPT-TRUCK",
                        "text": "truck overturned at KM 42",
                        "lat": _km_lat(42.0),
                        "lon": 77.2,
                        "kmMarker": 42,
                        "direction": "UP",
                        "source": "CALLER",
                        "createdAt": _ts(0),
                        "incidentId": "INC-2026-104",
                    }
                ],
                "existingIncidents": [
                    {
                        "incidentId": "INC-2026-104",
                        "location": {"lat": _km_lat(42.0), "lon": 77.2, "kmMarker": 42, "direction": "UP"},
                        "reportCount": 1,
                        "extractedFacts": {"vehicleCount": 1, "fire": False, "injuries": False, "trapped": False},
                        "sources": ["CALLER"],
                        "updatedAt": _ts(0),
                        "summary": "truck overturned near KM 42",
                    }
                ],
            }
        )
    )
    assert res.decision == "NEW_INCIDENT"


def test_hindi_and_hinglish_extraction_and_voice_fields(monkeypatch) -> None:
    monkeypatch.delenv("BEDROCK_MODEL_ID", raising=False)
    res = cluster_reports(
        ClusterRequest.model_validate(
            {
                "newReport": {
                    "reportId": "RPT-HI-1",
                    "source": "VOICE_EYEWITNESS",
                    "reportingMode": "DETAILED_EYEWITNESS",
                    "reporterType": "EYEWITNESS",
                    "language": "hi-IN",
                    "originalTranscript": "KM 42 ke paas teen gaadi takra gayi, aag lagi hai, ek banda phansa hai",
                    "text": "KM 42 ke paas teen gaadi takra gayi, aag lagi hai, ek banda phansa hai",
                    "lat": _km_lat(42.0),
                    "lon": 77.2,
                    "kmMarker": 42,
                    "direction": "DELHI_TO_AGRA",
                    "extractedFacts": {"vehicleCount": 3, "fireOrSmoke": True, "trapped": True},
                    "createdAt": _ts(20),
                },
                "candidateReports": [],
                "existingIncidents": [],
            }
        )
    )
    assert res.decision == "NEW_INCIDENT"
    assert res.extractedFacts.vehicleCount == 3
    assert res.extractedFacts.fire is True
    assert res.extractedFacts.trapped is True
    assert res.severityHint == "CRITICAL"

    devanagari = client.post(
        "/extract",
        json={"text": "दो कार टकरा गईं, आग लगी है, एक आदमी फंसा है"},
    )
    assert devanagari.status_code == 200
    body = devanagari.json()
    assert body["language"] == "hi"
    assert body["extractedFacts"]["vehicleCount"] == 2
    assert body["extractedFacts"]["fire"] is True
    assert body["extractedFacts"]["trapped"] is True


def test_null_gps_quick_sos_never_dropped(monkeypatch) -> None:
    monkeypatch.delenv("BEDROCK_MODEL_ID", raising=False)
    unlocated = cluster_reports(
        ClusterRequest.model_validate(
            {
                "newReport": {
                    "reportId": "RPT-SOS-NULL",
                    "source": "VOICE_SOS",
                    "reportingMode": "QUICK_SOS",
                    "reporterType": "VICTIM",
                    "originalTranscript": "I am hurt, car flipped",
                    "text": "I am hurt, car flipped",
                    "lat": None,
                    "lon": None,
                    "kmMarker": None,
                    "direction": "UNKNOWN",
                    "createdAt": _ts(10),
                },
                "candidateReports": [],
                "existingIncidents": [],
            }
        )
    )
    assert unlocated.decision == "NEW_INCIDENT"
    assert unlocated.locationUnknown is True
    assert unlocated.hasVictimSOS is True
    assert unlocated.confidenceLevel == "LOW"
    assert unlocated.severityHint == "HIGH"

    # Null-GPS with KM hint in text matches existing incident at KM 42
    matched = cluster_reports(
        ClusterRequest.model_validate(
            {
                "newReport": {
                    "reportId": "RPT-SOS-KM42",
                    "source": "VOICE_SOS",
                    "reportingMode": "QUICK_SOS",
                    "reporterType": "VICTIM",
                    "text": "help near KM 42 agra side",
                    "lat": None,
                    "lon": None,
                    "kmMarker": None,
                    "createdAt": _ts(25),
                },
                "candidateReports": [],
                "existingIncidents": [
                    {
                        "incidentId": "INC-2026-104",
                        "location": {"lat": _km_lat(42.0), "lon": 77.2, "kmMarker": 42, "direction": "UP"},
                        "reportCount": 2,
                        "extractedFacts": {"vehicleCount": 2, "fire": False, "injuries": True, "trapped": False},
                        "sources": ["CALLER", "CALLER"],
                        "updatedAt": _ts(0),
                    }
                ],
            }
        )
    )
    assert matched.decision == "MERGE"
    assert matched.incidentId == "INC-2026-104"
    assert matched.hasVictimSOS is True


def test_noise_isolation_and_window_expiry(monkeypatch) -> None:
    monkeypatch.delenv("BEDROCK_MODEL_ID", raising=False)
    noise_res = cluster_reports(
        ClusterRequest.model_validate(
            {
                "newReport": {
                    "reportId": "RPT-NOISE",
                    "text": "testing hello",
                    "lat": _km_lat(60.0),
                    "lon": 77.2,
                    "kmMarker": 60,
                    "direction": "UP",
                    "source": "APP",
                    "createdAt": _ts(10),
                },
                "candidateReports": [],
                "existingIncidents": [],
            }
        )
    )
    assert noise_res.decision == "NOISE"
    assert noise_res.confidence < 0.25
    assert noise_res.confidenceLevel == "LOW"

    # 8 minutes apart: rejected under default 5-min window, merged when config.windowMinutes=10
    base_req = {
        "newReport": {
            "reportId": "RPT-LATE",
            "text": "same pileup at KM 42",
            "lat": _km_lat(42.0),
            "lon": 77.2,
            "kmMarker": 42,
            "direction": "UP",
            "source": "CALLER",
            "createdAt": _ts(8 * 60),
        },
        "candidateReports": [],
        "existingIncidents": [
            {
                "incidentId": "INC-2026-104",
                "location": {"lat": _km_lat(42.0), "lon": 77.2, "kmMarker": 42, "direction": "UP"},
                "reportCount": 2,
                "extractedFacts": {"vehicleCount": 2, "fire": False, "injuries": False, "trapped": False},
                "sources": ["CALLER", "CALLER"],
                "updatedAt": _ts(0),
            }
        ],
    }
    assert cluster_reports(ClusterRequest.model_validate(base_req)).decision == "NEW_INCIDENT"
    base_req["config"] = {"windowMinutes": 10}
    assert cluster_reports(ClusterRequest.model_validate(base_req)).decision == "MERGE"


def test_bedrock_borderline_merge_and_timeout_fallback() -> None:
    class FakeBedrockSuccess:
        def converse(self, **kwargs):
            system_text = kwargs["system"][0]["text"]
            if "deduplication judge" in system_text:
                payload = '{"sameIncident": true, "confidenceBoost": 0.1, "reasoning": "Same pileup near Jewar toll.", "summary": "Pileup near Jewar toll."}'
            else:
                payload = '{"language": "hinglish", "vehicleCount": 3, "fire": true, "injuries": true, "trapped": false, "isEmergency": true, "summary": "3-car fire crash near Jewar toll."}'
            return {"output": {"message": {"content": [{"text": payload}]}}}

    bc_ok = BedrockClient(model_id="amazon.nova-lite-v1:0", region="ap-south-1", boto_client=FakeBedrockSuccess())
    # 2.2 km apart -> borderline (1.5-3.0 km) -> Bedrock confirms merge
    borderline_req = ClusterRequest.model_validate(
        {
            "newReport": {
                "reportId": "RPT-BORDER",
                "text": "Jewar toll ke paas 3 gaadi mein aag lagi hai",
                "lat": _km_lat(44.2),
                "lon": 77.2,
                "kmMarker": 44,
                "direction": "UP",
                "source": "VOICE",
                "createdAt": _ts(40),
            },
            "candidateReports": [],
            "existingIncidents": [
                {
                    "incidentId": "INC-2026-104",
                    "location": {"lat": _km_lat(42.0), "lon": 77.2, "kmMarker": 42, "direction": "UP"},
                    "reportCount": 2,
                    "extractedFacts": {"vehicleCount": 2, "fire": True, "injuries": False, "trapped": False},
                    "sources": ["CALLER", "SIMULATOR"],
                    "updatedAt": _ts(0),
                    "summary": "Pileup near Jewar toll",
                }
            ],
        }
    )
    res_llm = cluster_reports(borderline_req, bedrock_client=bc_ok)
    assert res_llm.decision == "MERGE"
    assert res_llm.incidentId == "INC-2026-104"
    assert res_llm.usedLLM is True

    # Timeout fallback test: slow Bedrock falls back to rules cleanly
    class SlowBedrock:
        def converse(self, **kwargs):
            time.sleep(0.3)
            return {"output": {"message": {"content": [{"text": "{}"}]}}}

    bc_slow = BedrockClient(model_id="amazon.nova-lite-v1:0", region="ap-south-1", boto_client=SlowBedrock())
    try:
        bc_slow.invoke_json("hello", timeout_s=0.05)
        assert False, "Expected timeout error"
    except Exception as exc:
        assert "timeout" in str(exc).lower()

    # In cluster_reports with invalid JSON Bedrock client -> falls back to rules (usedLLM=False)
    class BadJsonBedrock:
        def converse(self, **kwargs):
            return {"output": {"message": {"content": [{"text": "not json at all"}]}}}

    bc_bad = BedrockClient(model_id="amazon.nova-lite-v1:0", region="ap-south-1", boto_client=BadJsonBedrock())
    res_fallback = cluster_reports(borderline_req, bedrock_client=bc_bad)
    assert res_fallback.decision == "NEW_INCIDENT"
    assert res_fallback.usedLLM is False
    assert res_fallback.extractedFacts.fire is True
    assert res_fallback.extractedFacts.vehicleCount == 3


def test_internal_key_auth_when_configured(monkeypatch) -> None:
    monkeypatch.setenv("AI_SERVICE_KEY", "secret-ai-key")
    res_unauth = client.post("/extract", json={"text": "car fire at km 42"})
    assert res_unauth.status_code == 401
    res_auth = client.post(
        "/extract",
        headers={"x-api-key": "secret-ai-key"},
        json={"text": "car fire at km 42"},
    )
    assert res_auth.status_code == 200


def test_unassigned_candidates_nearby_same_direction_within_window_group_together(monkeypatch) -> None:
    monkeypatch.delenv("BEDROCK_MODEL_ID", raising=False)
    res = cluster_reports(
        ClusterRequest.model_validate(
            {
                "newReport": {
                    "reportId": "RPT-NEW-2",
                    "text": "2 cars crashed near KM 42, fire visible",
                    "lat": _km_lat(42.2),
                    "lon": 77.2,
                    "kmMarker": 42,
                    "direction": "UP",
                    "source": "VOICE_SOS",
                    "reporterType": "VICTIM",
                    "createdAt": _ts(120),
                },
                "candidateReports": [
                    {
                        "reportId": "RPT-CAND-1",
                        "text": "truck hit car near KM 42, someone trapped",
                        "lat": _km_lat(42.0),
                        "lon": 77.2,
                        "kmMarker": 42,
                        "direction": "DELHI_TO_AGRA",
                        "source": "CALLER",
                        "createdAt": _ts(0),
                    },
                    # Duplicate of newReport in candidateReports must not double-count
                    {
                        "reportId": "RPT-NEW-2",
                        "text": "2 cars crashed near KM 42, fire visible",
                        "lat": _km_lat(42.2),
                        "lon": 77.2,
                        "kmMarker": 42,
                        "direction": "UP",
                        "source": "VOICE_SOS",
                        "reporterType": "VICTIM",
                        "createdAt": _ts(120),
                    },
                    # Unrelated far candidate must be excluded
                    {
                        "reportId": "RPT-CAND-FAR",
                        "text": "crash at KM 65",
                        "lat": _km_lat(65.0),
                        "lon": 77.2,
                        "kmMarker": 65,
                        "direction": "UP",
                        "source": "SIMULATOR",
                        "createdAt": _ts(30),
                    },
                ],
                "existingIncidents": [],
            }
        )
    )
    assert res.decision == "NEW_INCIDENT"
    assert res.incidentId is None
    assert res.reportCount == 2
    assert res.mergedReportIds == ["RPT-CAND-1", "RPT-NEW-2"]
    assert res.extractedFacts.fire is True
    assert res.extractedFacts.trapped is True
    assert res.extractedFacts.vehicleCount == 2
    assert res.severityHint == "CRITICAL"
    assert res.hasVictimSOS is True
    assert res.locationUnknown is False
    assert res.reporterBreakdown == {
        "eyewitnessCount": 1,
        "victimCount": 1,
        "sensorCount": 0,
        "simulatorCount": 0,
    }
    assert res.center.direction == "UP"
    assert res.center.kmMarker == 42


def test_unassigned_candidates_opposite_carriageways_remain_separate(monkeypatch) -> None:
    monkeypatch.delenv("BEDROCK_MODEL_ID", raising=False)
    res = cluster_reports(
        ClusterRequest.model_validate(
            {
                "newReport": {
                    "reportId": "RPT-NEW-DOWN",
                    "text": "car crash near KM 42",
                    "lat": _km_lat(42.0),
                    "lon": 77.2001,
                    "kmMarker": 42,
                    "direction": "DOWN",
                    "source": "CALLER",
                    "createdAt": _ts(60),
                },
                "candidateReports": [
                    {
                        "reportId": "RPT-CAND-UP",
                        "text": "car crash near KM 42",
                        "lat": _km_lat(42.0),
                        "lon": 77.2,
                        "kmMarker": 42,
                        "direction": "UP",
                        "source": "TOLL_SENSOR",
                        "createdAt": _ts(0),
                    }
                ],
                "existingIncidents": [],
            }
        )
    )
    assert res.decision == "NEW_INCIDENT"
    assert res.incidentId is None
    assert res.reportCount == 1
    assert res.mergedReportIds == ["RPT-NEW-DOWN"]
    assert res.reporterBreakdown == {
        "eyewitnessCount": 1,
        "victimCount": 0,
        "sensorCount": 0,
        "simulatorCount": 0,
    }


def test_unassigned_candidates_outside_time_window_or_radius_remain_separate(monkeypatch) -> None:
    monkeypatch.delenv("BEDROCK_MODEL_ID", raising=False)
    # Outside 5-minute window
    res_time = cluster_reports(
        ClusterRequest.model_validate(
            {
                "newReport": {
                    "reportId": "RPT-LATE-2",
                    "text": "car crash at KM 42",
                    "lat": _km_lat(42.0),
                    "lon": 77.2,
                    "kmMarker": 42,
                    "direction": "UP",
                    "source": "CALLER",
                    "createdAt": _ts(6 * 60),
                },
                "candidateReports": [
                    {
                        "reportId": "RPT-EARLY-1",
                        "text": "car crash at KM 42",
                        "lat": _km_lat(42.0),
                        "lon": 77.2,
                        "kmMarker": 42,
                        "direction": "UP",
                        "source": "CALLER",
                        "createdAt": _ts(0),
                    }
                ],
                "existingIncidents": [],
            }
        )
    )
    assert res_time.decision == "NEW_INCIDENT"
    assert res_time.reportCount == 1
    assert res_time.mergedReportIds == ["RPT-LATE-2"]

    # Outside 1.5 km radius
    res_dist = cluster_reports(
        ClusterRequest.model_validate(
            {
                "newReport": {
                    "reportId": "RPT-FAR-2",
                    "text": "car crash at KM 45",
                    "lat": _km_lat(45.0),
                    "lon": 77.2,
                    "kmMarker": 45,
                    "direction": "UP",
                    "source": "CALLER",
                    "createdAt": _ts(60),
                },
                "candidateReports": [
                    {
                        "reportId": "RPT-NEAR-1",
                        "text": "car crash at KM 42",
                        "lat": _km_lat(42.0),
                        "lon": 77.2,
                        "kmMarker": 42,
                        "direction": "UP",
                        "source": "CALLER",
                        "createdAt": _ts(0),
                    }
                ],
                "existingIncidents": [],
            }
        )
    )
    assert res_dist.decision == "NEW_INCIDENT"
    assert res_dist.reportCount == 1
    assert res_dist.mergedReportIds == ["RPT-FAR-2"]


def test_unassigned_candidates_conflicting_descriptions_do_not_merge(monkeypatch) -> None:
    monkeypatch.delenv("BEDROCK_MODEL_ID", raising=False)
    res = cluster_reports(
        ClusterRequest.model_validate(
            {
                "newReport": {
                    "reportId": "RPT-BIKE-U",
                    "text": "two bikes collided near KM 43",
                    "lat": _km_lat(43.0),
                    "lon": 77.2,
                    "kmMarker": 43,
                    "direction": "UP",
                    "source": "CALLER",
                    "createdAt": _ts(40),
                },
                "candidateReports": [
                    {
                        "reportId": "RPT-TRUCK-U",
                        "text": "truck overturned near KM 42",
                        "lat": _km_lat(42.0),
                        "lon": 77.2,
                        "kmMarker": 42,
                        "direction": "UP",
                        "source": "CALLER",
                        "createdAt": _ts(0),
                    }
                ],
                "existingIncidents": [],
            }
        )
    )
    assert res.decision == "NEW_INCIDENT"
    assert res.incidentId is None
    assert res.reportCount == 1
    assert res.mergedReportIds == ["RPT-BIKE-U"]


def test_unassigned_candidates_missing_gps_km_marker_and_unknown_location(monkeypatch) -> None:
    monkeypatch.delenv("BEDROCK_MODEL_ID", raising=False)
    # Missing GPS with compatible KM marker -> safely grouped
    res_km = cluster_reports(
        ClusterRequest.model_validate(
            {
                "newReport": {
                    "reportId": "RPT-SOS-KM-2",
                    "source": "VOICE_SOS",
                    "reportingMode": "QUICK_SOS",
                    "reporterType": "VICTIM",
                    "text": "help near KM 42 agra side",
                    "lat": None,
                    "lon": None,
                    "kmMarker": None,
                    "createdAt": _ts(45),
                },
                "candidateReports": [
                    {
                        "reportId": "RPT-WIT-KM-1",
                        "source": "CALLER",
                        "text": "car accident near KM 42",
                        "lat": _km_lat(42.0),
                        "lon": 77.2,
                        "kmMarker": 42,
                        "direction": "UP",
                        "createdAt": _ts(0),
                    }
                ],
                "existingIncidents": [],
            }
        )
    )
    assert res_km.decision == "NEW_INCIDENT"
    assert res_km.incidentId is None
    assert res_km.reportCount == 2
    assert res_km.mergedReportIds == ["RPT-WIT-KM-1", "RPT-SOS-KM-2"]
    assert res_km.hasVictimSOS is True
    assert res_km.locationUnknown is False
    assert res_km.center.kmMarker == 42

    # Missing GPS AND missing KM marker on both -> never assume a match, and Quick SOS is never dropped
    res_unknown = cluster_reports(
        ClusterRequest.model_validate(
            {
                "newReport": {
                    "reportId": "RPT-SOS-UNK-2",
                    "source": "VOICE_SOS",
                    "reportingMode": "QUICK_SOS",
                    "reporterType": "VICTIM",
                    "text": "help I am hurt",
                    "lat": None,
                    "lon": None,
                    "kmMarker": None,
                    "createdAt": _ts(30),
                },
                "candidateReports": [
                    {
                        "reportId": "RPT-SOS-UNK-1",
                        "source": "VOICE_SOS",
                        "reportingMode": "QUICK_SOS",
                        "reporterType": "VICTIM",
                        "text": "accident help",
                        "lat": None,
                        "lon": None,
                        "kmMarker": None,
                        "createdAt": _ts(0),
                    }
                ],
                "existingIncidents": [],
            }
        )
    )
    assert res_unknown.decision == "NEW_INCIDENT"
    assert res_unknown.incidentId is None
    assert res_unknown.reportCount == 1
    assert res_unknown.mergedReportIds == ["RPT-SOS-UNK-2"]
    assert res_unknown.locationUnknown is True
    assert res_unknown.hasVictimSOS is True
