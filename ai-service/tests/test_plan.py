import sys
from pathlib import Path

from fastapi.testclient import TestClient

AI_DIR = Path(__file__).resolve().parents[1]
if str(AI_DIR) not in sys.path:
    sys.path.insert(0, str(AI_DIR))

from app.main import app, handler  # noqa: E402
from app.plan import build_plan, compute_safe_speed_kmph, compute_zone_length_km  # noqa: E402
from app.schemas import PlanRequest, ReportInput  # noqa: E402
from simulator.run_simulator import build_scenario_reports  # noqa: E402

client = TestClient(app)


def test_stopping_distance_safe_speed_formula() -> None:
    assert compute_safe_speed_kmph(18) == 20
    assert compute_safe_speed_kmph(20) == 25
    assert compute_safe_speed_kmph(50) == 45
    assert compute_safe_speed_kmph(100) == 70
    assert compute_safe_speed_kmph(3) == 10  # floor minimum


def test_warning_zone_lengths_and_directions() -> None:
    assert compute_zone_length_km(18) == 4
    assert compute_zone_length_km(30) == 3
    assert compute_zone_length_km(100) == 3
    assert compute_zone_length_km(120) == 2

    # DOWN / AGRA_TO_DELHI reverses upstream direction: startKm=km, endKm=km+len
    req_down = PlanRequest.model_validate(
        {
            "incident": {
                "incidentId": "INC-2026-201",
                "location": {"lat": 28.636, "lon": 77.2, "kmMarker": 42, "direction": "AGRA_TO_DELHI"},
                "reportCount": 2,
                "extractedFacts": {"vehicleCount": 2, "fire": False, "injuries": True, "trapped": False},
            },
            "fogVisibilityMeters": 50,
            "direction": "AGRA_TO_DELHI",
            "responders": [
                {"unitId": "TOL-KM46-01", "type": "TOLL", "name": "Downstream Toll KM 46", "kmMarker": 46, "direction": "DOWN", "status": "AVAILABLE"},
                {"unitId": "AMB-KM35-01", "type": "AMBULANCE", "kmMarker": 35, "direction": "DELHI_TO_AGRA", "status": "AVAILABLE"},
                {"unitId": "AMB-KM48-01", "type": "AMBULANCE", "kmMarker": 48, "direction": "AGRA_TO_DELHI", "status": "AVAILABLE"},
            ],
        }
    )
    plan = build_plan(req_down)
    assert plan.safeSpeedKmph == 45
    assert plan.upstreamWarningZone.startKm == 42
    assert plan.upstreamWarningZone.endKm == 45
    assert plan.upstreamWarningZone.tollPlaza == "Downstream Toll KM 46"
    assert plan.ambulance is not None and plan.ambulance.unitId == "AMB-KM48-01"
    assert plan.ambulance.etaMinutes == 9
    assert plan.police is None


def test_responder_selection_skips_busy_and_handles_none_or_unlocated() -> None:
    req = PlanRequest.model_validate(
        {
            "incident": {
                "incidentId": "INC-2026-202",
                "location": {"lat": 28.636, "lon": 77.2, "kmMarker": 42, "direction": "UP"},
                "reportCount": 1,
                "hasVictimSOS": True,
                "extractedFacts": {"vehicleCount": 0, "fire": False, "injuries": False, "trapped": False},
            },
            "fogVisibilityMeters": 18,
            "direction": "UP",
            "responders": [
                {"unitId": "AMB-BUSY", "type": "AMBULANCE", "kmMarker": 41, "direction": "BOTH", "status": "BUSY"},
                {"unitId": "AMB-FAR", "type": "AMBULANCE", "kmMarker": 30, "direction": "UP", "status": "AVAILABLE"},
            ],
        }
    )
    plan = build_plan(req)
    assert plan.severity == "HIGH"  # hasVictimSOS triage escalation
    assert plan.ambulance is not None and plan.ambulance.unitId == "AMB-FAR"
    assert plan.police is None
    assert len(plan.alertTexts.toll) <= 320
    assert len(plan.alertTexts.ambulance) <= 320
    assert len(plan.alertTexts.police) <= 320
    assert plan.alertTexts.softWarning and len(plan.alertTexts.softWarning) <= 320

    # locationUnknown=True omits KM-based responder assignment
    req.incident.locationUnknown = True
    unlocated_plan = build_plan(req)
    assert unlocated_plan.ambulance is None
    assert unlocated_plan.police is None
    assert "Manual location callback required" in unlocated_plan.reasoning


def test_health_and_mangum_handler_exported() -> None:
    assert callable(handler)
    res = client.get("/health")
    assert res.status_code == 200
    body = res.json()
    assert body["ok"] is True
    assert body["clusterStub"] is False
    assert body["planStub"] is False


def test_simulator_generates_300_valid_reports() -> None:
    reports = build_scenario_reports("stress_300", count=300)
    assert len(reports) == 300
    for item in reports:
        parsed = ReportInput.model_validate(item)
        assert parsed.text


def test_plan_handles_completely_missing_location() -> None:
    req = PlanRequest.model_validate(
        {
            "incident": {
                "incidentId": "INC-UNKNOWN-001",
                "location": None,
                "locationUnknown": True,
                "reportCount": 1,
                "hasVictimSOS": True,
                "extractedFacts": {
                    "vehicleCount": 1,
                    "fire": False,
                    "injuries": True,
                    "trapped": False,
                },
            },
            "fogVisibilityMeters": 20,
            "direction": "UP",
            "responders": [],
        }
    )

    plan = build_plan(req)

    assert plan.safeSpeedKmph > 0
    assert plan.upstreamWarningZone.startKm is None
    assert plan.upstreamWarningZone.endKm is None
    assert plan.ambulance is None
    assert plan.police is None
    assert "Manual location callback required" in plan.reasoning
    assert "Location unavailable" in plan.alertTexts.ambulance


def test_plan_gps_only_without_km_marker_omits_warning_zone_and_units() -> None:
    req = PlanRequest.model_validate(
        {
            "incident": {
                "incidentId": "INC-GPS-ONLY-001",
                "location": {
                    "lat": 28.636,
                    "lon": 77.2,
                    "kmMarker": None,
                    "direction": "UP",
                },
                "locationUnknown": False,
                "reportCount": 2,
                "hasVictimSOS": False,
                "extractedFacts": {
                    "vehicleCount": 2,
                    "fire": False,
                    "injuries": True,
                    "trapped": False,
                },
            },
            "fogVisibilityMeters": 25,
            "direction": "UP",
            "responders": [
                {"unitId": "TOL-KM38-01", "type": "TOLL", "name": "Jewar Toll", "kmMarker": 38, "direction": "UP", "status": "AVAILABLE"},
                {"unitId": "AMB-KM40-01", "type": "AMBULANCE", "kmMarker": 40, "direction": "UP", "status": "AVAILABLE"},
                {"unitId": "POL-KM41-01", "type": "POLICE", "kmMarker": 41, "direction": "UP", "status": "AVAILABLE"},
            ],
        }
    )

    plan = build_plan(req)

    assert plan.safeSpeedKmph > 0
    assert plan.upstreamWarningZone.startKm is None
    assert plan.upstreamWarningZone.endKm is None
    assert plan.upstreamWarningZone.tollPlaza is None
    assert plan.ambulance is None
    assert plan.police is None
    assert "KM 0" not in plan.alertTexts.toll
    assert "KM -" not in plan.alertTexts.toll


