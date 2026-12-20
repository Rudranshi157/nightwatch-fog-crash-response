import { apiRequest } from './apiClient';

export interface IncidentReportSummary {
  reportId: string;
  text: string;
  source?: string;
  reportingMode?: string;
  reporterType?: string;
  inputMethod?: string;
  language?: string;
  lat?: number;
  lon?: number;
  kmMarker?: number;
  direction?: string;
  createdAtIso?: string;
  reporterFlagged?: boolean;
}

export interface NearbyIncident {
  id: string;
  title: string;
  highway?: string;
  distanceMeters?: number;
  severity?: string;
  /** Strictly true only when backend explicitly marks verified === true */
  verified: boolean;
  status?: string;
  confidenceLevel?: string;
  reportCount?: number;
  locationUnknown?: boolean;
  hasVictimSOS?: boolean;
  reporterBreakdown?: Record<string, number>;
  safeSpeedKmph?: number;
  upstreamWarningZone?: string;
  flaggedReporterPresent?: boolean;
  planReady?: boolean;
  dispatchedUnits?: string[];
  reportedAtIso?: string;
  updatedAtIso?: string;
  summary?: string;
  lat?: number;
  lon?: number;
  kmMarker?: number;
  direction?: string;
  reports?: IncidentReportSummary[];
}

interface RawLocationObject {
  lat?: number;
  lon?: number;
  lng?: number;
  kmMarker?: number;
  highway?: string;
  direction?: string;
  segmentId?: string;
  label?: string;
  address?: string;
  addressText?: string;
  name?: string;
}

interface RawIncidentReport {
  reportId?: string;
  id?: string;
  text?: string;
  source?: string;
  reportingMode?: string;
  reporterType?: string;
  inputMethod?: string;
  language?: string;
  lat?: number | null;
  lon?: number | null;
  kmMarker?: number | null;
  direction?: string | null;
  createdAt?: string;
  receivedAt?: string;
  reporterFlagged?: boolean;
}

interface RawIncidentItem {
  id?: string;
  incidentId?: string;
  title?: string;
  highway?: string;
  distanceMeters?: number;
  severity?: string;
  verified?: boolean;
  status?: string;
  confidenceLevel?: string;
  reportCount?: number;
  locationUnknown?: boolean;
  hasVictimSOS?: boolean;
  reporterBreakdown?: Record<string, unknown>;
  safeSpeedKmph?: number | null;
  upstreamWarningZone?: string | null;
  flaggedReporterPresent?: boolean;
  planReady?: boolean;
  dispatchedUnits?: string[];
  location?: string | RawLocationObject | null;
  reportedAt?: string;
  createdAt?: string;
  updatedAt?: string;
  summary?: string;
  description?: string;
  reports?: RawIncidentReport[];
}

function formatLocationParts(location?: string | RawLocationObject | null): {
  label?: string;
  lat?: number;
  lon?: number;
  kmMarker?: number;
  direction?: string;
} {
  if (!location) {
    return {};
  }
  if (typeof location === 'string') {
    const trimmed = location.trim();
    return trimmed ? { label: trimmed } : {};
  }

  const lat =
    typeof location.lat === 'number' && Number.isFinite(location.lat)
      ? location.lat
      : undefined;
  const lon =
    typeof location.lon === 'number' && Number.isFinite(location.lon)
      ? location.lon
      : typeof location.lng === 'number' && Number.isFinite(location.lng)
        ? location.lng
        : undefined;
  const kmMarker =
    typeof location.kmMarker === 'number' && Number.isFinite(location.kmMarker)
      ? location.kmMarker
      : undefined;
  const direction =
    typeof location.direction === 'string' && location.direction.trim()
      ? location.direction.trim()
      : undefined;

  const labelParts: string[] = [];
  const textLabel =
    location.label ??
    location.addressText ??
    location.address ??
    location.name ??
    location.highway ??
    location.segmentId;
  if (typeof textLabel === 'string' && textLabel.trim()) {
    labelParts.push(textLabel.trim());
  }
  if (kmMarker !== undefined) {
    labelParts.push(`KM ${kmMarker}`);
  }
  if (direction) {
    labelParts.push(direction);
  }
  if (labelParts.length === 0 && lat !== undefined && lon !== undefined) {
    labelParts.push(`${lat.toFixed(4)}, ${lon.toFixed(4)}`);
  }

  return {
    label: labelParts.length > 0 ? labelParts.join(' • ') : undefined,
    lat,
    lon,
    kmMarker,
    direction,
  };
}

function normalizeBreakdown(
  raw?: Record<string, unknown>,
): Record<string, number> | undefined {
  if (!raw || typeof raw !== 'object') {
    return undefined;
  }
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === 'number' && Number.isFinite(v) && v >= 0) {
      out[k] = v;
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function buildSummary(raw: RawIncidentItem): string | undefined {
  if (raw.summary || raw.description) {
    return raw.summary ?? raw.description;
  }

  const parts: string[] = [];
  if (raw.hasVictimSOS) {
    parts.push('Victim SOS active');
  }
  if (raw.locationUnknown) {
    parts.push('Location unconfirmed');
  }
  if (typeof raw.safeSpeedKmph === 'number') {
    parts.push(`Safe speed: ${raw.safeSpeedKmph} km/h`);
  }
  if (typeof raw.reportCount === 'number') {
    parts.push(`${raw.reportCount} report${raw.reportCount === 1 ? '' : 's'}`);
  }
  if (raw.confidenceLevel) {
    parts.push(`Confidence: ${raw.confidenceLevel}`);
  }
  if (raw.upstreamWarningZone) {
    parts.push(`Warning zone: ${raw.upstreamWarningZone}`);
  }
  return parts.length > 0 ? parts.join(' • ') : undefined;
}

function normalizeReports(
  rawReports?: RawIncidentReport[],
): IncidentReportSummary[] | undefined {
  if (!Array.isArray(rawReports)) {
    return undefined;
  }
  return rawReports
    .map((r): IncidentReportSummary | null => {
      const reportId = r.reportId ?? r.id;
      if (!reportId) {
        return null;
      }
      return {
        reportId,
        text: typeof r.text === 'string' ? r.text : '',
        source: r.source,
        reportingMode: r.reportingMode,
        reporterType: r.reporterType,
        inputMethod: r.inputMethod,
        language: r.language,
        lat: typeof r.lat === 'number' ? r.lat : undefined,
        lon: typeof r.lon === 'number' ? r.lon : undefined,
        kmMarker: typeof r.kmMarker === 'number' ? r.kmMarker : undefined,
        direction: typeof r.direction === 'string' ? r.direction : undefined,
        createdAtIso: r.createdAt ?? r.receivedAt,
        reporterFlagged: r.reporterFlagged,
      };
    })
    .filter((item): item is IncidentReportSummary => item !== null);
}

function normalizeIncident(raw: RawIncidentItem): NearbyIncident | null {
  const id = raw.id ?? raw.incidentId;
  if (!id) {
    return null;
  }

  const loc = formatLocationParts(raw.location);
  const highway =
    raw.highway ?? loc.label ?? (raw.locationUnknown ? 'Location unknown' : undefined);
  const fallbackTitle = raw.hasVictimSOS
    ? 'Victim SOS Incident'
    : raw.severity
      ? `${raw.severity} Highway Incident`
      : 'Highway Incident';
  const title =
    raw.title ??
    raw.summary ??
    (loc.label ? `${fallbackTitle} • ${loc.label}` : fallbackTitle);

  return {
    id,
    title,
    highway,
    distanceMeters:
      typeof raw.distanceMeters === 'number' ? raw.distanceMeters : undefined,
    severity: raw.severity,
    verified: raw.verified === true,
    status: raw.status,
    confidenceLevel: raw.confidenceLevel,
    reportCount: typeof raw.reportCount === 'number' ? raw.reportCount : undefined,
    locationUnknown: raw.locationUnknown === true,
    hasVictimSOS: raw.hasVictimSOS === true,
    reporterBreakdown: normalizeBreakdown(raw.reporterBreakdown),
    safeSpeedKmph:
      typeof raw.safeSpeedKmph === 'number' ? raw.safeSpeedKmph : undefined,
    upstreamWarningZone:
      typeof raw.upstreamWarningZone === 'string'
        ? raw.upstreamWarningZone
        : undefined,
    flaggedReporterPresent: raw.flaggedReporterPresent,
    planReady: raw.planReady,
    dispatchedUnits: Array.isArray(raw.dispatchedUnits)
      ? raw.dispatchedUnits.filter((u): u is string => typeof u === 'string')
      : undefined,
    reportedAtIso: raw.reportedAt ?? raw.createdAt ?? raw.updatedAt,
    updatedAtIso: raw.updatedAt,
    summary: buildSummary(raw),
    lat: loc.lat,
    lon: loc.lon,
    kmMarker: loc.kmMarker,
    direction: loc.direction,
    reports: normalizeReports(raw.reports),
  };
}

export type FetchIncidentsResult =
  | { ok: true; incidents: NearbyIncident[] }
  | { ok: false; reason: string; message: string };

export interface FetchIncidentsOptions {
  latitude?: number;
  longitude?: number;
  status?: string;
  locationConsent?: boolean;
}

/**
 * Fetches incidents from GET /incidents.
 * Requires operator x-api-key on the current Express backend.
 * Strictly excludes operator approval/rejection/status mutation routes.
 */
export async function fetchNearbyIncidents(
  coordsOrOptions?: FetchIncidentsOptions,
): Promise<FetchIncidentsResult> {
  const params: string[] = [];
  if (
    typeof coordsOrOptions?.latitude === 'number' &&
    typeof coordsOrOptions?.longitude === 'number'
  ) {
    params.push(`lat=${encodeURIComponent(String(coordsOrOptions.latitude))}`);
    params.push(`lng=${encodeURIComponent(String(coordsOrOptions.longitude))}`);
  }
  if (coordsOrOptions?.status) {
    params.push(`status=${encodeURIComponent(coordsOrOptions.status)}`);
  }
  if (coordsOrOptions?.locationConsent === true) {
    params.push('locationConsent=true');
  }
  const query = params.length > 0 ? `?${params.join('&')}` : '';

  const res = await apiRequest<
    RawIncidentItem[] | { incidents?: RawIncidentItem[]; data?: RawIncidentItem[] }
  >(`/incidents${query}`, { method: 'GET' });

  if (!res.ok) {
    return {
      ok: false,
      reason: res.reason,
      message: res.message,
    };
  }

  const rawList = Array.isArray(res.data)
    ? res.data
    : (res.data.incidents ?? res.data.data ?? []);

  const incidents = rawList
    .map(normalizeIncident)
    .filter((item): item is NearbyIncident => item !== null);

  return { ok: true, incidents };
}

export async function fetchIncidentById(
  incidentId: string,
): Promise<
  | { ok: true; incident: NearbyIncident }
  | { ok: false; reason: string; message: string }
> {
  const res = await apiRequest<RawIncidentItem>(
    `/incidents/${encodeURIComponent(incidentId)}`,
    { method: 'GET' },
  );

  if (!res.ok) {
    return { ok: false, reason: res.reason, message: res.message };
  }

  const normalized = normalizeIncident(res.data);
  if (!normalized) {
    return {
      ok: false,
      reason: 'invalid_response',
      message: 'Incident record missing identifier.',
    };
  }

  return { ok: true, incident: normalized };
}
