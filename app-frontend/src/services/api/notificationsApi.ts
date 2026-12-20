import { apiRequest } from './apiClient';

export interface CitizenNotificationItem {
  notificationId: string;
  incidentId: string;
  recipientId: string;
  title: string;
  message: string;
  status: string;
  simulated: boolean;
  createdAt: string;
  kmMarker?: number | null;
  direction?: string | null;
  distanceKm?: number | null;
  safeSpeedKmph?: number | null;
  safetyInstructions?: string | null;
}

interface RawNotification {
  notificationId?: string;
  incidentId?: string;
  recipientId?: string;
  title?: string;
  message?: string;
  status?: string;
  simulated?: boolean;
  createdAt?: string;
  metadata?: {
    kmMarker?: number | null;
    direction?: string | null;
    distanceKm?: number | null;
    safeSpeedKmph?: number | null;
    safetyInstructions?: string | null;
  };
}

export type FetchCitizenInboxResult =
  | { ok: true; notifications: CitizenNotificationItem[] }
  | { ok: false; message: string };

export async function fetchSimulatedCitizenInbox(
  recipientId = 'DEV-SIM-KM41',
): Promise<FetchCitizenInboxResult> {
  const res = await apiRequest<{ notifications?: RawNotification[] }>(
    `/notifications/inbox/${encodeURIComponent(recipientId)}`,
    { method: 'GET' },
  );

  if (!res.ok) {
    return { ok: false, message: res.message };
  }

  const raw = Array.isArray(res.data.notifications) ? res.data.notifications : [];
  const notifications: CitizenNotificationItem[] = raw
    .filter((n): n is RawNotification & { notificationId: string } => Boolean(n.notificationId))
    .map((n) => ({
      notificationId: n.notificationId,
      incidentId: n.incidentId ?? '',
      recipientId: n.recipientId ?? recipientId,
      title: n.title ?? 'Highway Hazard Alert',
      message: n.message ?? '',
      status: n.status ?? 'DELIVERED',
      simulated: n.simulated !== false,
      createdAt: n.createdAt ?? '',
      kmMarker: n.metadata?.kmMarker ?? null,
      direction: n.metadata?.direction ?? null,
      distanceKm: n.metadata?.distanceKm ?? null,
      safeSpeedKmph: n.metadata?.safeSpeedKmph ?? null,
      safetyInstructions: n.metadata?.safetyInstructions ?? null,
    }));

  return { ok: true, notifications };
}
