import { apiRequest } from './apiClient';

export interface ResponderSummary {
  total: number;
  available: number;
  enRoute: number;
  byType: Record<string, { total: number; available: number }>;
}

interface RawResponderItem {
  unitId?: string;
  id?: string;
  type?: string;
  kind?: string;
  status?: string;
}

export type FetchRespondersResult =
  | { ok: true; summary: ResponderSummary }
  | { ok: false; reason: string; message: string };

/**
 * Read-only responder readiness summary via GET /responders.
 * Exposes aggregate availability counts only (requires operator x-api-key on current backend).
 */
export async function fetchResponderReadiness(): Promise<FetchRespondersResult> {
  const res = await apiRequest<
    RawResponderItem[] | { responders?: RawResponderItem[]; data?: RawResponderItem[] }
  >('/responders', { method: 'GET' });

  if (!res.ok) {
    return {
      ok: false,
      reason: res.reason,
      message: res.message,
    };
  }

  const rawList = Array.isArray(res.data)
    ? res.data
    : (res.data.responders ?? res.data.data ?? []);

  let available = 0;
  let enRoute = 0;
  const byType: Record<string, { total: number; available: number }> = {};

  for (const unit of rawList) {
    const status = (unit.status ?? '').toUpperCase();
    const typeKey = (unit.type ?? unit.kind ?? 'UNIT').toUpperCase();
    if (!byType[typeKey]) {
      byType[typeKey] = { total: 0, available: 0 };
    }
    byType[typeKey].total += 1;

    if (status === 'AVAILABLE') {
      available += 1;
      byType[typeKey].available += 1;
    } else if (status === 'EN_ROUTE') {
      enRoute += 1;
    }
  }

  return {
    ok: true,
    summary: {
      total: rawList.length,
      available,
      enRoute,
      byType,
    },
  };
}
