from app.schemas import ClusterRequest, ClusterResponse, ExtractedFacts, Location


def cluster_reports(req: ClusterRequest) -> ClusterResponse:
    # TODO(B): 1) Haversine distance, candidate if within 1.5 km  2) candidate if within the
    # 5-minute window  3) never merge different carriageways; if GPS is weak trust the KM marker
    # in the text  4) Bedrock call for borderline cases (1.5 to 3 km) and to extract facts from
    # Hindi/Hinglish text, JSON only, validate with Pydantic, 8 s timeout, fall back to rules
    # and set usedLLM=false  5) confidence 0..1 from report count, source variety, agreement
    # 6) noise isolation for far-away unrelated reports  7) short reasoning text for the audit log
    km = req.newReport.kmMarker if req.newReport.kmMarker is not None else 0
    return ClusterResponse(
        decision="NEW_INCIDENT",
        incidentId=None,
        center=Location(
            lat=req.newReport.lat,
            lon=req.newReport.lon,
            kmMarker=km,
            direction=req.newReport.direction,
        ),
        reportCount=1,
        confidence=0.5,
        confidenceLevel="MEDIUM",
        extractedFacts=ExtractedFacts(
            vehicleCount=1,
            fire=False,
            injuries=False,
            trapped=False,
        ),
        severityHint="MEDIUM",
        summary=f"STUB: single report near KM {km}.",
        reasoning="STUB: cluster stub always returns NEW_INCIDENT (Member B logic not yet implemented).",
        usedLLM=False,
    )
