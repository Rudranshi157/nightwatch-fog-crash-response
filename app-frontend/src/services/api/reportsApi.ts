import { getEnvConfig, isBackendConfigured } from '../../config/env';
import { EYEWITNESS_QUESTIONS } from '../../constants/eyewitnessQuestions';
import type { BackendReportResponse, SubmitReportApiResult } from '../../types/api';
import type { ReportPayload } from '../../types/reporting';
import { getAuthSessionMeta } from '../auth/authStorage';
import { apiRequest } from './apiClient';

export type BackendReportSource =
  | 'CALLER'
  | 'APP'
  | 'TOLL_SENSOR'
  | 'SIMULATOR'
  | 'VOICE'
  | 'VOICE_EYEWITNESS'
  | 'VOICE_SOS'
  | 'WEB_FORM';

export type BackendReportingMode =
  | 'DETAILED_EYEWITNESS'
  | 'QUICK_SOS'
  | 'LEGACY_TEXT'
  | 'SENSOR';

export type BackendDirection =
  | 'UP'
  | 'DOWN'
  | 'DELHI_TO_AGRA'
  | 'AGRA_TO_DELHI'
  | 'NORTHBOUND'
  | 'SOUTHBOUND'
  | 'UNKNOWN';

export interface BackendExtractedFacts {
  whatHappened?: string | null;
  vehicleCount?: number | null;
  vehicleTypes?: string[] | null;
  injuries?: boolean | null;
  injuryCountEstimate?: number | null;
  trapped?: boolean | null;
  fire?: boolean | null;
  fireOrSmoke?: boolean | null;
  fuelLeak?: boolean | null;
  trafficBlocked?: boolean | null;
  severitySelfReport?: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' | null;
  fogVisibility?: string | null;
  approachingDanger?: boolean | null;
  ambulanceNeeded?: boolean | null;
  victimSafe?: boolean | null;
  additionalInfo?: string | null;
}

export interface BackendLocationMeta {
  addressText?: string | null;
  gpsGranted?: boolean | null;
  accuracyMeters?: number | null;
  precision?: 'GPS' | 'KM_MARKER' | 'TEXT_ONLY' | 'UNKNOWN';
}

export interface BackendReportRequestBody {
  text?: string | null;
  originalTranscript?: string | null;
  lat?: number | null;
  lon?: number | null;
  kmMarker?: number | null;
  direction?: BackendDirection | null;
  source: BackendReportSource;
  reportingMode: BackendReportingMode;
  reporterType: 'EYEWITNESS' | 'VICTIM' | 'SENSOR' | 'SIMULATOR';
  inputMethod: 'VOICE' | 'HYBRID' | 'TEXT_FALLBACK' | 'TAP_SOS' | 'API';
  language: 'en-IN' | 'hi-IN' | 'hinglish' | 'en' | 'hi' | 'unknown';
  answersCompleted?: number;
  totalQuestions?: number;
  location: BackendLocationMeta;
  extractedFacts?: BackendExtractedFacts | null;
  clientSessionId: string;
  reporterId?: string;
  timestamp?: string;
}

const EYEWITNESS_FIELD_LABELS: Record<string, string> = {
  'safe-spot': 'Reporter safe',
  'highway-name': 'Highway',
  'location-spot': 'Spot',
  'traffic-direction': 'Direction',
  'vehicle-count': 'Vehicles',
  'vehicle-types': 'Vehicle types',
  'injuries-trapped': 'Injuries/Trapped',
  'fire-fuel': 'Fire/Fuel',
  'visibility-fog': 'Visibility',
  'lanes-blocked': 'Lanes blocked',
  'warning-signs': 'Warnings',
  'landmark-detail': 'Landmark',
};

function parseKmMarker(candidates: (string | undefined)[]): number | undefined {
  for (const raw of candidates) {
    if (!raw) {
      continue;
    }
    const match = /\bkm\s*[:#-]?\s*(\d{1,4}(?:\.\d+)?)\b/i.exec(raw);
    if (!match) {
      continue;
    }
    const num = Number(match[1]);
    if (Number.isFinite(num) && num >= 0 && num <= 5000) {
      return num;
    }
  }
  return undefined;
}

function parseDirection(
  candidates: (string | undefined)[],
): BackendDirection | undefined {
  for (const raw of candidates) {
    if (!raw) {
      continue;
    }
    const lower = raw.toLowerCase();
    if (lower.includes('both directions') || raw.includes('दोनों दिशा')) {
      return 'UNKNOWN';
    }
    if (lower.includes('delhi to agra') || lower.includes('delhi-to-agra')) {
      return 'DELHI_TO_AGRA';
    }
    if (lower.includes('agra to delhi') || lower.includes('agra-to-delhi')) {
      return 'AGRA_TO_DELHI';
    }
    if (
      /\bnorthbound\b/i.test(raw) ||
      lower.includes('towards city') ||
      raw.includes('शहर की ओर')
    ) {
      return 'NORTHBOUND';
    }
    if (
      /\bsouthbound\b/i.test(raw) ||
      lower.includes('outbound') ||
      raw.includes('बाहर जाने')
    ) {
      return 'SOUTHBOUND';
    }
    if (/\bup\b/i.test(raw)) {
      return 'UP';
    }
    if (/\bdown\b/i.test(raw)) {
      return 'DOWN';
    }
  }
  return undefined;
}

function parseVehicleCount(raw?: string): number | undefined {
  if (!raw) {
    return undefined;
  }
  const match = /\b(\d{1,3})\b/.exec(raw);
  if (!match) {
    return undefined;
  }
  const num = Number(match[1]);
  return Number.isInteger(num) && num >= 0 && num <= 500 ? num : undefined;
}

function buildExtractedFacts(payload: ReportPayload): BackendExtractedFacts | null {
  const facts: BackendExtractedFacts = {};

  if (payload.reportType === 'sos') {
    const details = payload.sosOptionalDetails;
    if (details?.trapped === 'Yes') {
      facts.trapped = true;
      facts.ambulanceNeeded = true;
    } else if (details?.trapped === 'No') {
      facts.trapped = false;
    }
    if (details?.injured === 'Yes') {
      facts.injuries = true;
      facts.ambulanceNeeded = true;
    } else if (details?.injured === 'No') {
      facts.injuries = false;
    }
    if (details?.voiceTranscript?.trim()) {
      facts.whatHappened = details.voiceTranscript.trim().slice(0, 500);
    }
    if (facts.trapped || facts.injuries) {
      facts.severitySelfReport = facts.trapped ? 'CRITICAL' : 'HIGH';
    }
  } else {
    const answers = payload.eyewitnessAnswers ?? {};

    const vCount = parseVehicleCount(answers['vehicle-count']);
    if (vCount !== undefined) {
      facts.vehicleCount = vCount;
    }

    const vTypes = answers['vehicle-types']?.trim();
    if (vTypes) {
      facts.vehicleTypes = [vTypes.slice(0, 50)];
    }

    const inj = answers['injuries-trapped']?.trim();
    if (inj) {
      const lower = inj.toLowerCase();
      if (lower.includes('trapped') || inj.includes('फंसे')) {
        facts.trapped = true;
        facts.injuries = true;
        facts.ambulanceNeeded = true;
      } else if (lower.includes('injur') || inj.includes('चोट')) {
        facts.injuries = true;
        facts.ambulanceNeeded = true;
      }
    }

    const fireFuel = answers['fire-fuel']?.trim();
    if (fireFuel) {
      const lower = fireFuel.toLowerCase();
      if (lower.includes('none') || fireFuel.includes('कोई नहीं')) {
        facts.fire = false;
        facts.fireOrSmoke = false;
        facts.fuelLeak = false;
      } else {
        if (
          lower.includes('fire') ||
          lower.includes('smoke') ||
          fireFuel.includes('आग') ||
          fireFuel.includes('धुआँ')
        ) {
          facts.fire = true;
          facts.fireOrSmoke = true;
        }
        if (lower.includes('fuel') || fireFuel.includes('ईंधन')) {
          facts.fuelLeak = true;
        }
      }
    }

    const fog = answers['visibility-fog']?.trim();
    if (fog) {
      facts.fogVisibility = fog.slice(0, 50);
    }

    const lanes = answers['lanes-blocked']?.trim();
    if (lanes) {
      const lower = lanes.toLowerCase();
      if (
        lower.includes('all lanes') ||
        lower.includes('one lane') ||
        lanes.includes('सभी लेन') ||
        lanes.includes('एक लेन')
      ) {
        facts.trafficBlocked = true;
      } else if (lower.includes('shoulder') || lanes.includes('किनारा')) {
        facts.trafficBlocked = false;
      }
    }

    const safe = answers['safe-spot']?.trim();
    if (safe) {
      if (safe.toLowerCase().includes('yes') || safe.includes('सुरक्षित')) {
        facts.victimSafe = true;
      }
    }

    const extraParts = [
      answers['warning-signs'] ? `Warnings: ${answers['warning-signs'].trim()}` : '',
      answers['landmark-detail'] ? `Landmark: ${answers['landmark-detail'].trim()}` : '',
    ].filter(Boolean);
    if (extraParts.length > 0) {
      facts.additionalInfo = extraParts.join(' | ').slice(0, 1000);
    }

    const spot = answers['location-spot']?.trim() || answers['highway-name']?.trim();
    if (spot) {
      facts.whatHappened = `Highway accident report (${spot})`.slice(0, 500);
    }
  }

  return Object.keys(facts).length > 0 ? facts : null;
}

function buildReportText(payload: ReportPayload): string {
  const parts: string[] = [];

  if (payload.reportType === 'sos') {
    parts.push('[EMERGENCY SOS]');
    const details = payload.sosOptionalDetails;
    if (details?.trapped) {
      parts.push(`Trapped: ${details.trapped}`);
    }
    if (details?.injured) {
      parts.push(`Injured: ${details.injured}`);
    }
    if (payload.location.manualText?.trim()) {
      parts.push(`Location: ${payload.location.manualText.trim()}`);
    }
    if (details?.voiceTranscript?.trim()) {
      parts.push(`Note: ${details.voiceTranscript.trim()}`);
    } else if (details?.hasVoiceNote) {
      parts.push('Voice note attached on device');
    }
    if (parts.length === 1) {
      parts.push('Immediate help requested via Naitra citizen app');
    }
  } else {
    parts.push('[EYEWITNESS REPORT]');
    const answers = payload.eyewitnessAnswers ?? {};
    for (const [key, value] of Object.entries(answers)) {
      const cleaned = value.trim();
      if (!cleaned) {
        continue;
      }
      const label = EYEWITNESS_FIELD_LABELS[key] ?? key;
      parts.push(`${label}: ${cleaned}`);
    }
    const manual = payload.location.manualText?.trim();
    if (manual && !parts.some((p) => p.includes(manual))) {
      parts.push(`Location: ${manual}`);
    }
    if (parts.length === 1) {
      parts.push('Structured eyewitness report submitted via Naitra citizen app');
    }
  }

  return parts.join(' | ').trim().slice(0, 2000);
}

/**
 * Maps the app's internal ReportPayload to the updated Express backend ReportSchema (Zod).
 * Supports QUICK_SOS and DETAILED_EYEWITNESS with nullable GPS coordinates, structured
 * extractedFacts, location metadata, and atomic clientSessionId deduplication.
 * Never fabricates missing lat/lon coordinates.
 */
export function mapReportPayloadToBackend(
  payload: ReportPayload,
  reporterId?: string,
): BackendReportRequestBody {
  const { latitude, longitude, accuracyMeters, manualText } = payload.location;
  const hasValidGps =
    typeof latitude === 'number' &&
    Number.isFinite(latitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    typeof longitude === 'number' &&
    Number.isFinite(longitude) &&
    longitude >= -180 &&
    longitude <= 180;

  const isSos = payload.reportType === 'sos';
  const answers = payload.eyewitnessAnswers;
  const kmMarker = parseKmMarker([
    manualText,
    answers?.['location-spot'],
    answers?.['highway-name'],
    answers?.['landmark-detail'],
    payload.sosOptionalDetails?.voiceTranscript,
  ]);
  const direction = parseDirection([
    answers?.['traffic-direction'],
    manualText,
  ]);

  const addressText = manualText?.trim() ? manualText.trim().slice(0, 300) : null;
  const precision: BackendLocationMeta['precision'] = hasValidGps
    ? 'GPS'
    : kmMarker !== undefined
      ? 'KM_MARKER'
      : addressText
        ? 'TEXT_ONLY'
        : 'UNKNOWN';

  const location: BackendLocationMeta = {
    addressText,
    gpsGranted: hasValidGps,
    ...(typeof accuracyMeters === 'number' &&
    Number.isFinite(accuracyMeters) &&
    accuracyMeters >= 0
      ? { accuracyMeters: Math.min(accuracyMeters, 100000) }
      : {}),
    precision,
  };

  const voiceTranscript = payload.sosOptionalDetails?.voiceTranscript?.trim();
  const hasVoiceTranscript = Boolean(
    isSos && payload.sosOptionalDetails?.hasVoiceNote && voiceTranscript,
  );

  const answersCompleted = answers
    ? Object.values(answers).filter((v) => v.trim().length > 0).length
    : undefined;

  const parsedTs = Date.parse(payload.clientTimestampIso);
  const timestamp = Number.isNaN(parsedTs)
    ? undefined
    : new Date(parsedTs).toISOString();

  const cleanedReporterId = reporterId?.trim().slice(0, 100);
  const text = buildReportText(payload);
  const extractedFacts = buildExtractedFacts(payload);

  return {
    text,
    originalTranscript: hasVoiceTranscript
      ? voiceTranscript!.slice(0, 4000)
      : null,
    lat: hasValidGps ? latitude : null,
    lon: hasValidGps ? longitude : null,
    kmMarker: kmMarker ?? null,
    direction: direction ?? null,
    source: isSos ? 'VOICE_SOS' : 'VOICE_EYEWITNESS',
    reportingMode: isSos ? 'QUICK_SOS' : 'DETAILED_EYEWITNESS',
    reporterType: isSos ? 'VICTIM' : 'EYEWITNESS',
    inputMethod: isSos
      ? hasVoiceTranscript
        ? 'VOICE'
        : 'TAP_SOS'
      : 'HYBRID',
    language: payload.language === 'hi' ? 'hi-IN' : 'en-IN',
    ...(!isSos
      ? {
          answersCompleted: Math.min(answersCompleted ?? 0, EYEWITNESS_QUESTIONS.length),
          totalQuestions: EYEWITNESS_QUESTIONS.length,
        }
      : {}),
    location,
    extractedFacts,
    clientSessionId: payload.idempotencyKey.trim().slice(0, 128),
    ...(cleanedReporterId ? { reporterId: cleanedReporterId } : {}),
    ...(timestamp ? { timestamp } : {}),
  };
}

/**
 * Submits a citizen report or Quick Victim SOS to POST /reports.
 * Sends x-api-key via apiClient and uses clientSessionId for server-side idempotency.
 */
export async function submitReportToApi(
  payload: ReportPayload,
): Promise<SubmitReportApiResult> {
  if (!isBackendConfigured(getEnvConfig().apiBaseUrl)) {
    return {
      ok: false,
      reason: 'not_configured',
      retryable: true,
      message: 'Backend API base URL is not configured.',
    };
  }

  const sessionMeta = await getAuthSessionMeta();
  const body = mapReportPayloadToBackend(payload, sessionMeta?.maskedPhone);

  const result = await apiRequest<BackendReportResponse>('/reports', {
    method: 'POST',
    body,
  });

  if (result.ok) {
    const data = result.data;
    return {
      ok: true,
      reportId: data.reportId ?? data.id,
      incidentId: data.incidentId ?? undefined,
      backendStatus: data.status,
      deduplicated: data.deduplicated,
    };
  }

  if (result.reason === 'not_configured') {
    return {
      ok: false,
      reason: 'not_configured',
      retryable: true,
      message: result.message,
    };
  }

  if (
    result.reason === 'http_error' &&
    result.status !== undefined &&
    result.status >= 400 &&
    result.status < 500 &&
    result.status !== 408 &&
    result.status !== 429
  ) {
    return {
      ok: false,
      reason: 'rejected',
      retryable: false,
      statusCode: result.status,
      message: result.message,
    };
  }

  return {
    ok: false,
    reason: 'network_or_server',
    retryable: true,
    statusCode: result.status,
    message: result.message,
  };
}
