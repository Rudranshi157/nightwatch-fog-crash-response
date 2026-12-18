import { apiRequest } from './apiClient';

/**
 * Proposed device & alert preference endpoints documented in FR-09.
 * These return honest unavailable/error results until verified on the backend.
 */
export interface DeviceRegistrationRequest {
  fcmToken: string;
  platform: 'android';
  appVersion: string;
}

export interface DeviceRegistrationResponse {
  deviceId?: string;
  id?: string;
}

export interface AlertChannelPreferences {
  pushAlertsEnabled: boolean;
  smsAlertsEnabled: boolean;
}

export type DeviceContractResult<T = unknown> =
  | { ok: true; data: T }
  | {
      ok: false;
      reason: 'not_configured' | 'missing_contract' | 'unauthorized' | 'error';
      message: string;
    };

function mapError(res: {
  reason: string;
  status?: number;
  message: string;
}): DeviceContractResult<never> {
  if (res.reason === 'not_configured') {
    return { ok: false, reason: 'not_configured', message: res.message };
  }
  if (res.status === 404 || res.status === 405 || res.status === 501) {
    return {
      ok: false,
      reason: 'missing_contract',
      message: 'Device endpoint not yet implemented on backend.',
    };
  }
  if (res.status === 401 || res.status === 403) {
    return { ok: false, reason: 'unauthorized', message: res.message };
  }
  return { ok: false, reason: 'error', message: res.message };
}

export async function registerDeviceWithBackend(
  payload: DeviceRegistrationRequest,
): Promise<DeviceContractResult<{ deviceId?: string }>> {
  const res = await apiRequest<DeviceRegistrationResponse>(
    '/devices/register',
    {
      method: 'POST',
      body: payload,
    },
  );
  if (!res.ok) {
    return mapError(res);
  }
  return {
    ok: true,
    data: { deviceId: res.data.deviceId ?? res.data.id },
  };
}

export async function disassociateDeviceFromBackend(
  deviceId: string,
): Promise<DeviceContractResult<void>> {
  const res = await apiRequest<unknown>(
    `/devices/${encodeURIComponent(deviceId)}`,
    { method: 'DELETE' },
  );
  if (!res.ok) {
    return mapError(res);
  }
  return { ok: true, data: undefined };
}

export async function updateDevicePreferencesOnBackend(
  deviceId: string,
  preferences: AlertChannelPreferences,
): Promise<DeviceContractResult<AlertChannelPreferences>> {
  const res = await apiRequest<AlertChannelPreferences>(
    `/devices/${encodeURIComponent(deviceId)}/preferences`,
    {
      method: 'PATCH',
      body: preferences,
    },
  );
  if (!res.ok) {
    return mapError(res);
  }
  return { ok: true, data: preferences };
}

export async function sendDeviceLocationUpdate(payload: {
  latitude: number;
  longitude: number;
  accuracyMeters?: number;
  capturedAtIso: string;
}): Promise<DeviceContractResult<void>> {
  const res = await apiRequest<unknown>('/devices/location', {
    method: 'POST',
    body: payload,
  });
  if (!res.ok) {
    return mapError(res);
  }
  return { ok: true, data: undefined };
}
