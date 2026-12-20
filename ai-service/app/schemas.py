from typing import Any, Literal, Optional, Union

from pydantic import BaseModel, Field, model_validator

Severity = Literal["CRITICAL", "HIGH", "MEDIUM", "LOW"]
ConfidenceLevel = Literal["LOW", "MEDIUM", "HIGH"]
ClusterDecision = Literal["MERGE", "NEW_INCIDENT", "NOISE"]
Direction = Literal["UP", "DOWN"]
ReportSource = Literal["CALLER", "APP", "TOLL_SENSOR", "SIMULATOR", "VOICE"]
ExtendedReportSource = Literal[
    "CALLER",
    "APP",
    "TOLL_SENSOR",
    "SIMULATOR",
    "VOICE",
    "VOICE_EYEWITNESS",
    "VOICE_SOS",
    "WEB_FORM",
]
ResponderType = Literal["AMBULANCE", "POLICE", "TOLL"]
ResponderStatus = Literal["AVAILABLE", "BUSY", "EN_ROUTE"]
ActorType = Literal["AI_AGENT", "DISPATCHER", "SYSTEM"]
AuditAction = Literal[
    "REPORT_RECEIVED",
    "CLUSTER_CREATED",
    "CLUSTER_MERGED",
    "NOISE_ISOLATED",
    "PLAN_GENERATED",
    "OPERATOR_APPROVED",
    "OPERATOR_REJECTED",
    "ALERT_SENT",
    "ALERT_FAILED",
    "STATUS_CHANGED",
]

Number = Union[int, float]


class Location(BaseModel):
    lat: Optional[float] = None
    lon: Optional[float] = None
    kmMarker: Optional[Number] = None
    direction: Optional[str] = None


class ExtractedFacts(BaseModel):
    vehicleCount: int
    fire: bool
    injuries: bool
    trapped: bool


class ReportInput(BaseModel):
    text: str
    lat: float
    lon: float
    kmMarker: Optional[Number] = None
    direction: Optional[Direction] = None
    source: ReportSource
    reporterId: Optional[str] = None
    timestamp: Optional[str] = None


class ClusterReport(BaseModel):
    reportId: str
    text: str = ""
    lat: Optional[float] = None
    lon: Optional[float] = None
    kmMarker: Optional[Number] = None
    direction: Optional[str] = None
    source: ExtendedReportSource
    createdAt: str
    incidentId: Optional[str] = None
    # Optional Voice-First fields from the NightWatch MVP work breakdown
    originalTranscript: Optional[str] = None
    reportingMode: Optional[str] = None
    reporterType: Optional[str] = None
    language: Optional[str] = None
    extractedFacts: Optional[dict[str, Any]] = None


class ExistingIncidentSummary(BaseModel):
    incidentId: str
    location: Optional[Location] = None
    center: Optional[Location] = None
    status: Optional[str] = None
    reportCount: int
    extractedFacts: Optional[ExtractedFacts] = None
    sources: list[str] = Field(default_factory=list)
    updatedAt: Optional[str] = None
    latestReportAt: Optional[str] = None
    summary: Optional[str] = None
    hasVictimSOS: Optional[bool] = None
    reporterBreakdown: Optional[dict[str, int]] = None

    @model_validator(mode="after")
    def _ensure_location_and_timestamp(self) -> "ExistingIncidentSummary":
        if self.location is None and self.center is not None:
            self.location = self.center
        if self.location is None:
            raise ValueError("ExistingIncidentSummary requires 'location' or 'center'")
        if self.updatedAt is None and self.latestReportAt is not None:
            self.updatedAt = self.latestReportAt
        if self.updatedAt is None:
            raise ValueError("ExistingIncidentSummary requires 'updatedAt' or 'latestReportAt'")
        if self.extractedFacts is None:
            self.extractedFacts = ExtractedFacts(
                vehicleCount=0,
                fire=False,
                injuries=False,
                trapped=False,
            )
        return self


class ClusterConfig(BaseModel):
    radiusKm: float = Field(default=1.5, gt=0.0, le=50.0)
    windowMinutes: int = Field(default=5, ge=1, le=60)
    borderlineKm: float = Field(default=3.0, gt=0.0, le=50.0)


class ClusterRequest(BaseModel):
    mode: Literal["AUTO", "RULES_ONLY"] = "AUTO"
    config: Optional[ClusterConfig] = None
    newReport: ClusterReport
    candidateReports: list[ClusterReport] = Field(default_factory=list)
    existingIncidents: list[ExistingIncidentSummary] = Field(default_factory=list)


class ClusterResponse(BaseModel):
    decision: ClusterDecision
    incidentId: Optional[str] = None
    center: Location
    reportCount: int
    confidence: float = Field(ge=0.0, le=1.0)
    confidenceLevel: ConfidenceLevel
    extractedFacts: ExtractedFacts
    severityHint: Severity
    summary: str
    reasoning: str
    usedLLM: bool
    # Optional extended metadata (backward compatible with backend Zod parser)
    mergedReportIds: Optional[list[str]] = None
    locationUnknown: Optional[bool] = None
    hasVictimSOS: Optional[bool] = None
    reporterBreakdown: Optional[dict[str, int]] = None
    latencyMs: Optional[int] = None


class ExtractRequest(BaseModel):
    text: str = ""
    originalTranscript: Optional[str] = None
    language: Optional[str] = None
    mode: Literal["AUTO", "RULES_ONLY"] = "AUTO"


class ExtractResponse(BaseModel):
    language: str
    extractedFacts: dict[str, Optional[Union[int, bool]]]
    locationHints: dict[str, Optional[Union[float, str]]]
    isEmergency: bool
    usedLLM: bool
    latencyMs: int


class PlanIncident(BaseModel):
    incidentId: str
    location: Optional[Location] = None
    reportCount: int
    extractedFacts: ExtractedFacts
    severity: Optional[Severity] = None
    confidenceLevel: Optional[ConfidenceLevel] = None
    locationUnknown: Optional[bool] = None
    hasVictimSOS: Optional[bool] = None
    summary: Optional[str] = None


class Responder(BaseModel):
    unitId: str
    type: ResponderType
    name: Optional[str] = None
    kmMarker: Number
    lat: Optional[float] = None
    lon: Optional[float] = None
    direction: str
    status: ResponderStatus


class PlanRequest(BaseModel):
    incident: PlanIncident
    fogVisibilityMeters: Number
    direction: str
    responders: list[Responder]


class UpstreamWarningZone(BaseModel):
    startKm: Optional[float] = None
    endKm: Optional[float] = None
    tollPlaza: Optional[str] = None


class ProposedUnit(BaseModel):
    unitId: str
    etaMinutes: Optional[Number] = None
    approachAdvice: Optional[str] = None


class AlertTexts(BaseModel):
    toll: str
    ambulance: str
    police: str
    softWarning: Optional[str] = None


class PlanResponse(BaseModel):
    safeSpeedKmph: Number
    upstreamWarningZone: UpstreamWarningZone
    severity: Severity
    ambulance: Optional[ProposedUnit] = None
    police: Optional[ProposedUnit] = None
    alertTexts: AlertTexts
    reasoning: str
    latencyMs: Optional[int] = None


class AuditEntry(BaseModel):
    incidentId: str
    seq: int
    timestamp: str
    actorType: ActorType
    actorId: str
    action: AuditAction
    reasoning: str
    payloadSummary: str
    prevHash: str
    entryHash: str
