import { apiRequest } from './apiClient';

export interface FogSegmentReading {
  segmentId: string;
  label: string;
  visibilityMeters: number;
  updatedAtIso?: string;
}

interface RawFogItem {
  segmentId?: string;
  id?: string;
  name?: string;
  label?: string;
  highway?: string;
  visibilityMeters?: number;
  visibility?: number;
  updatedAt?: string;
}

function normalizeFogItem(raw: RawFogItem): FogSegmentReading | null {
  const segmentId = raw.segmentId ?? raw.id;
  const visibilityMeters =
    typeof raw.visibilityMeters === 'number'
      ? raw.visibilityMeters
      : typeof raw.visibility === 'number'
        ? raw.visibility
        : undefined;

  if (
    !segmentId ||
    visibilityMeters === undefined ||
    !Number.isFinite(visibilityMeters)
  ) {
    return null;
  }

  const label = raw.label ?? raw.name ?? raw.highway ?? segmentId;

  return {
    segmentId,
    label,
    visibilityMeters: Math.round(visibilityMeters),
    updatedAtIso: raw.updatedAt,
  };
}

export type FetchFogResult =
  | { ok: true; segments: FogSegmentReading[] }
  | { ok: false; reason: string; message: string };

/**
 * Read-only highway fog/visibility fetcher for GET /fog.
 * Intentionally excludes operator mutation endpoint POST /fog.
 */
export async function fetchFogConditions(): Promise<FetchFogResult> {
  const res = await apiRequest<
    RawFogItem[] | { fog?: RawFogItem[]; segments?: RawFogItem[]; data?: RawFogItem[] }
  >('/fog', { method: 'GET' });

  if (!res.ok) {
    return {
      ok: false,
      reason: res.reason,
      message: res.message,
    };
  }

  const rawList = Array.isArray(res.data)
    ? res.data
    : (res.data.fog ?? res.data.segments ?? res.data.data ?? []);

  const segments = rawList
    .map(normalizeFogItem)
    .filter((item): item is FogSegmentReading => item !== null)
    .sort((a, b) => a.visibilityMeters - b.visibilityMeters);

  return { ok: true, segments };
}
