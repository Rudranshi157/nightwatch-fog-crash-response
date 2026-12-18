export type LanguageCode = 'en' | 'hi';

export type ReportMode = 'sos' | 'eyewitness';

export type GpsPermissionState = 'ready' | 'denied';

export type ConnectivityState = 'online' | 'offline';

/**
 * Real submission lifecycle states:
 * - 'submitted': backend HTTP 2xx confirmed acceptance
 * - 'queued': persisted locally with stable idempotencyKey awaiting network/backend
 * - 'failed': validation error or non-retryable backend rejection
 */
export type SubmissionOutcomeStatus = 'submitted' | 'queued' | 'failed';

export type BinaryAnswer = 'Yes' | 'No';

export type LocationCaptureSource =
  | 'gps'
  | 'manual'
  | 'gps_and_manual'
  | 'unavailable';

export interface CapturedLocationPayload {
  source: LocationCaptureSource;
  latitude?: number;
  longitude?: number;
  accuracyMeters?: number;
  capturedAtIso?: string;
  isStale?: boolean;
  manualText?: string;
}

export interface EyewitnessDraftState {
  currentQuestionIndex: number;
  answers: Record<number, string>;
  isReviewOpen: boolean;
  updatedAt: string | null;
}

export interface SosDraftState {
  selectedManualLocation: string;
  customLocationText: string;
  trappedAnswer?: BinaryAnswer;
  injuredAnswer?: BinaryAnswer;
  hasVoiceNote: boolean;
  voiceTranscript: string;
  updatedAt: string | null;
}

export interface ReportPayload {
  idempotencyKey: string;
  reportType: ReportMode;
  language: LanguageCode;
  clientTimestampIso: string;
  location: CapturedLocationPayload;
  eyewitnessAnswers?: Record<string, string>;
  sosOptionalDetails?: {
    trapped?: BinaryAnswer;
    injured?: BinaryAnswer;
    hasVoiceNote: boolean;
    voiceTranscript?: string;
  };
}

export interface SubmissionSnapshot {
  idempotencyKey: string;
  status: SubmissionOutcomeStatus;
  mode: ReportMode;
  answeredCount: number;
  locationLabel: string;
  timestampIso: string;
  retryCount: number;
  errorMessage?: string;
  /** Populated ONLY when returned by the backend API */
  reportId?: string;
  /** Populated ONLY when returned by the backend API */
  incidentId?: string;
  backendStatusLabel:
    | 'PENDING_APPROVAL'
    | 'QUEUED_LOCALLY'
    | 'FAILED';
}
