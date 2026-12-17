from typing import Literal, Optional, Union

from pydantic import BaseModel, Field

Severity = Literal["CRITICAL", "HIGH", "MEDIUM", "LOW"]
ConfidenceLevel = Literal["LOW", "MEDIUM", "HIGH"]
ClusterDecision = Literal["MERGE", "NEW_INCIDENT", "NOISE"]
Direction = Literal["UP", "DOWN"]
ReportSource = Literal["CALLER", "APP", "TOLL_SENSOR", "SIMULATOR", "VOICE"]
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
    lat: float
    lon: float
    kmMarker: Number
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
    text: str
    lat: float
    lon: float
    kmMarker: Optional[Number] = None
    direction: Optional[str] = None
    source: ReportSource
    createdAt: str


class ExistingIncidentSummary(BaseModel):
    incidentId: str
    location: Location
    reportCount: int
    extractedFacts: ExtractedFacts
    sources: list[str]
    updatedAt: str
    summary: Optional[str] = None


class ClusterRequest(BaseModel):
    newReport: ClusterReport
    candidateReports: list[ClusterReport]
    existingIncidents: list[ExistingIncidentSummary]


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


class PlanIncident(BaseModel):
    incidentId: str
    location: Location
    reportCount: int
    extractedFacts: ExtractedFacts
    severity: Optional[Severity] = None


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
    startKm: Number
    endKm: Number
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
