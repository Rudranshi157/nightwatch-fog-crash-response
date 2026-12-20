export type IncidentStatus =
  | "PENDING_APPROVAL"
  | "DISPATCHED"
  | "EN_ROUTE"
  | "RESOLVED"
  | "FALSE_ALARM";

export type Severity = "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";

export type ConfidenceLevel = "LOW" | "MEDIUM" | "HIGH";

export type Direction = "UP" | "DOWN";

export type ReportSource =
  | "CALLER"
  | "APP"
  | "TOLL_SENSOR"
  | "SIMULATOR"
  | "VOICE";

export type ApprovalMode = "FULL" | "SOFT_WARNING";

export type ResponderType = "AMBULANCE" | "POLICE" | "TOLL";

export type ResponderStatus = "AVAILABLE" | "BUSY" | "EN_ROUTE";

export type ActorType = "AI_AGENT" | "DISPATCHER" | "SYSTEM";

export type AuditAction =
  | "REPORT_RECEIVED"
  | "CLUSTER_CREATED"
  | "CLUSTER_MERGED"
  | "NOISE_ISOLATED"
  | "PLAN_GENERATED"
  | "OPERATOR_APPROVED"
  | "OPERATOR_REJECTED"
  | "ALERT_SENT"
  | "ALERT_FAILED"
  | "STATUS_CHANGED";

export interface Location {
  lat: number | null;
  lon: number | null;
  kmMarker: number | null;
  direction?: Direction | string | null;
}

export interface ExtractedFacts {
  vehicleCount: number;
  fire: boolean;
  injuries: boolean;
  trapped: boolean;
}

export interface UpstreamWarningZone {
  startKm: number | null;
  endKm: number | null;
  tollPlaza?: string | null;
}

export interface ProposedUnit {
  unitId: string;
  etaMinutes?: number | null;
  approachAdvice?: string;
}

export interface ProposedUnits {
  ambulance?: ProposedUnit | null;
  police?: ProposedUnit | null;
}

export interface AlertTexts {
  toll: string;
  ambulance: string;
  police: string;
  softWarning?: string;
}

export interface AlertResult {
  topic: string;
  ok: boolean;
  messageId?: string;
  error?: string;
}

export interface Report {
  reportId: string;
  text: string;
  lat: number;
  lon: number;
  kmMarker?: number;
  direction?: Direction;
  source: ReportSource;
  reporterId?: string;
  createdAt: string;
  receivedAt?: string;
  incidentId?: string | null;
  reporterFlagged?: boolean;
}

export interface IncidentSummary {
  incidentId: string;
  status: IncidentStatus;
  severity: Severity;
  reportCount: number;
  confidenceLevel: ConfidenceLevel;
  location: Location;
  safeSpeedKmph?: number;
  upstreamWarningZone?: UpstreamWarningZone;
  flaggedReporterPresent: boolean;
  planReady: boolean;
  updatedAt: string;
}

export interface Incident {
  incidentId: string;
  status: IncidentStatus;
  location: Location;
  reportCount: number;
  mergedReportIds: string[];
  sources: ReportSource[];
  reporters: string[];
  flaggedReporterPresent: boolean;
  extractedFacts: ExtractedFacts;
  confidenceScore: number;
  confidenceLevel: ConfidenceLevel;
  severity: Severity;
  summary: string;
  aiReasoning: string;
  usedLLM: boolean;
  aiFallback: boolean;
  fogVisibilityMeters?: number;
  safeSpeedKmph?: number;
  upstreamWarningZone?: UpstreamWarningZone;
  proposedUnits?: ProposedUnits;
  alertTexts?: AlertTexts;
  planReasoning?: string;
  approvedBy?: string | null;
  approvedAt?: string | null;
  approvalMode?: ApprovalMode | null;
  alertResults?: AlertResult[];
  dispatchedUnits: string[];
  rejectedBy?: string | null;
  rejectedAt?: string | null;
  rejectionReason?: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
  lastReportAt: string;
  reports?: Report[];
}

export interface Responder {
  unitId: string;
  type: ResponderType;
  name: string;
  kmMarker: number;
  lat: number;
  lon: number;
  direction: Direction | "BOTH";
  status: ResponderStatus;
}

export interface FogReading {
  segmentId: string;
  kmStart: number;
  kmEnd: number;
  visibilityMeters: number;
  updatedAt: string;
}

export interface AuditEntry {
  incidentId: string;
  seq: number;
  timestamp: string;
  actorType: ActorType;
  actorId: string;
  action: AuditAction;
  reasoning: string;
  payloadSummary: string;
  prevHash: string;
  entryHash: string;
}

export interface VerifyAnchorInfo {
  seq: number;
  matches: boolean;
}

export interface VerifyResult {
  valid: boolean;
  entries: number;
  firstBrokenSeq?: number;
  anchorMismatch?: boolean;
  anchor?: VerifyAnchorInfo | null;
  latestHash?: string;
}

export interface FlaggedReporter {
  reporterId: string;
  prankCount: number;
  incidents: string[];
  legalReview: boolean;
  lastFlaggedAt: string;
}

export interface HealthStatus {
  status: string;
  version: string;
  storage: string;
  ai: string;
}

export interface PostReportInput {
  text: string;
  lat: number;
  lon: number;
  kmMarker?: number;
  direction?: Direction;
  source: ReportSource;
  reporterId?: string;
  timestamp?: string;
}

export interface PostReportResponse {
  reportId: string;
}

export interface ApproveEdits {
  warningText?: string;
  safeSpeedKmph?: number;
}

export interface ApproveIncidentInput {
  operatorId: string;
  mode: ApprovalMode;
  edits?: ApproveEdits;
}

export interface ApproveIncidentResponse {
  status: IncidentStatus;
  mode: ApprovalMode;
  alertResults: AlertResult[];
  error?: string;
}

export interface RejectIncidentInput {
  operatorId: string;
  reason: string;
  isPrank: boolean;
}

export interface RejectIncidentResponse {
  status: IncidentStatus;
  flaggedReporters: string[];
}

export interface ResendAlertsResponse {
  resent: AlertResult[];
  message?: string;
}

export interface UpdateStatusInput {
  status: "EN_ROUTE" | "RESOLVED";
  unitId?: string;
}

export interface UpdateFogInput {
  segmentId: string;
  visibilityMeters: number;
}

export type NotificationRecipientType = "AMBULANCE" | "POLICE" | "CITIZEN" | "TOLL";
export type NotificationStatus = "DELIVERED" | "FAILED" | "PENDING";

export interface SimulatedNotification {
  notificationId: string;
  incidentId: string;
  recipientId: string;
  recipientLabel: string;
  recipientType: NotificationRecipientType;
  notificationType: string;
  title: string;
  message: string;
  channel: string;
  status: NotificationStatus;
  simulated: boolean;
  createdAt: string;
  deliveredAt: string | null;
  failureReason: string | null;
  metadata?: Record<string, unknown>;
}

export interface NotificationSummary {
  total: number;
  delivered: number;
  failed: number;
  byRecipientType: Record<NotificationRecipientType, number>;
}

export interface NotificationListResponse {
  notifications: SimulatedNotification[];
  summary: NotificationSummary;
}

export interface SimulatedRecipient {
  recipientId: string;
  recipientLabel: string;
  recipientType: NotificationRecipientType;
  kmMarker?: number | null;
  direction?: string | null;
  status?: string;
  consent?: boolean;
  pushAlertsEnabled?: boolean;
  simulated?: boolean;
}
