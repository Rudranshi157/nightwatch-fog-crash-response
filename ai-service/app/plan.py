from app.schemas import (
    AlertTexts,
    PlanRequest,
    PlanResponse,
    ProposedUnit,
    UpstreamWarningZone,
)


def build_plan(req: PlanRequest) -> PlanResponse:
    # TODO(C): 1) safe speed from v*t + v^2/(2*mu*g) = visibility (t=1.5 s, mu=0.3), rounded
    # down  2) warning zone length: <30 m 4 km, 30-100 m 3 km, >100 m 2 km  3) nearest
    # AVAILABLE ambulance and police along the KM line on the correct carriageway, ETA at 40 km/h
    # 4) severity rules  5) alertTexts for toll, ambulance, police AND softWarning  6) reasoning
    return PlanResponse(
        safeSpeedKmph=25,
        upstreamWarningZone=UpstreamWarningZone(
            startKm=38,
            endKm=42,
            tollPlaza="Pari Toll Plaza",
        ),
        severity="CRITICAL",
        ambulance=ProposedUnit(
            unitId="AMB-KM35-02",
            etaMinutes=11,
            approachAdvice=(
                "Approach from the upstream side using the shoulder lane "
                "and stop 200 m before the incident."
            ),
        ),
        police=ProposedUnit(
            unitId="POL-KM40-01",
            etaMinutes=3,
        ),
        alertTexts=AlertTexts(
            toll="Dense fog pileup ahead at KM 42. Reduce speed to 25 km/h. Divert lane.",
            ambulance="INC-2026-101: KM 42 (28.636, 77.2), trapped people reported. Approach via shoulder lane.",
            police="INC-2026-101: KM 42, 3 vehicle(s), severity CRITICAL. Set up diversion at KM 38.",
            softWarning="Fog accident reported ahead near KM 42. Slow down to 25 km/h.",
        ),
        reasoning="STUB: fixed plan from docs/plan-response.json (Member C logic not yet implemented).",
    )
