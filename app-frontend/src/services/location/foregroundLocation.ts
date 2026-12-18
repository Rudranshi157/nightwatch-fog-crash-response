import * as Location from 'expo-location';

import type { CapturedLocationPayload } from '../../types/reporting';
import { sanitizeShortText } from '../../utils/reportValidation';

const DEFAULT_LOCATION_TIMEOUT_MS = 3500;
const STALE_LOCATION_AGE_MS = 2 * 60 * 1000;

export type ForegroundLocationStatus =
  | 'ready'
  | 'denied'
  | 'permanently_denied'
  | 'services_disabled'
  | 'unavailable';

export interface ForegroundLocationReading {
  status: ForegroundLocationStatus;
  latitude?: number;
  longitude?: number;
  accuracyMeters?: number;
  capturedAtIso?: string;
  isStale: boolean;
  isLowAccuracy: boolean;
}

async function getPositionWithTimeout(
  timeoutMs: number,
): Promise<Location.LocationObject | null> {
  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(null);
      }
    }, timeoutMs);

    Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Balanced,
    })
      .then((pos) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(pos);
        }
      })
      .catch(() => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(null);
        }
      });
  });
}

function toReading(
  position: Location.LocationObject,
  status: ForegroundLocationStatus = 'ready',
): ForegroundLocationReading {
  const capturedMs = position.timestamp ?? Date.now();
  const ageMs = Math.max(0, Date.now() - capturedMs);
  const accuracyMeters =
    typeof position.coords.accuracy === 'number'
      ? Math.round(position.coords.accuracy)
      : undefined;

  return {
    status,
    latitude: position.coords.latitude,
    longitude: position.coords.longitude,
    accuracyMeters,
    capturedAtIso: new Date(capturedMs).toISOString(),
    isStale: ageMs > STALE_LOCATION_AGE_MS,
    isLowAccuracy: accuracyMeters !== undefined && accuracyMeters > 100,
  };
}

/**
 * Checks foreground GPS state without prompting if permission has not been asked yet.
 */
export async function checkForegroundLocationStatus(): Promise<ForegroundLocationReading> {
  try {
    const servicesEnabled = await Location.hasServicesEnabledAsync();
    if (!servicesEnabled) {
      return {
        status: 'services_disabled',
        isStale: false,
        isLowAccuracy: false,
      };
    }

    const perm = await Location.getForegroundPermissionsAsync();
    if (perm.status !== Location.PermissionStatus.GRANTED) {
      return {
        status: perm.canAskAgain === false ? 'permanently_denied' : 'denied',
        isStale: false,
        isLowAccuracy: false,
      };
    }

    const pos = await getPositionWithTimeout(DEFAULT_LOCATION_TIMEOUT_MS);
    if (pos) {
      return toReading(pos, 'ready');
    }

    const lastKnown = await Location.getLastKnownPositionAsync();
    if (lastKnown) {
      return toReading(lastKnown, 'ready');
    }

    return {
      status: 'unavailable',
      isStale: false,
      isLowAccuracy: false,
    };
  } catch {
    return {
      status: 'unavailable',
      isStale: false,
      isLowAccuracy: false,
    };
  }
}

/**
 * Requests foreground-only location permission when the user triggers location capture,
 * never requesting background location and never throwing on denial or timeout.
 */
export async function captureForegroundLocation(
  timeoutMs = DEFAULT_LOCATION_TIMEOUT_MS,
): Promise<ForegroundLocationReading> {
  try {
    const servicesEnabled = await Location.hasServicesEnabledAsync();
    if (!servicesEnabled) {
      return {
        status: 'services_disabled',
        isStale: false,
        isLowAccuracy: false,
      };
    }

    const currentPerm = await Location.getForegroundPermissionsAsync();
    let finalPerm = currentPerm;

    if (currentPerm.status !== Location.PermissionStatus.GRANTED) {
      finalPerm = await Location.requestForegroundPermissionsAsync();
    }

    if (finalPerm.status !== Location.PermissionStatus.GRANTED) {
      return {
        status:
          finalPerm.canAskAgain === false ? 'permanently_denied' : 'denied',
        isStale: false,
        isLowAccuracy: false,
      };
    }

    const pos = await getPositionWithTimeout(timeoutMs);
    if (pos) {
      return toReading(pos, 'ready');
    }

    const lastKnown = await Location.getLastKnownPositionAsync();
    if (lastKnown) {
      return toReading(lastKnown, 'ready');
    }

    return {
      status: 'unavailable',
      isStale: false,
      isLowAccuracy: false,
    };
  } catch {
    return {
      status: 'unavailable',
      isStale: false,
      isLowAccuracy: false,
    };
  }
}

export function buildLocationPayload(
  reading: ForegroundLocationReading | null,
  manualLocationText?: string,
): CapturedLocationPayload {
  const sanitizedManual = manualLocationText
    ? sanitizeShortText(manualLocationText, 200)
    : '';
  const hasGps =
    reading?.status === 'ready' &&
    typeof reading.latitude === 'number' &&
    typeof reading.longitude === 'number';

  if (hasGps && sanitizedManual) {
    return {
      source: 'gps_and_manual',
      latitude: reading.latitude,
      longitude: reading.longitude,
      accuracyMeters: reading.accuracyMeters,
      capturedAtIso: reading.capturedAtIso,
      isStale: reading.isStale,
      manualText: sanitizedManual,
    };
  }

  if (hasGps) {
    return {
      source: 'gps',
      latitude: reading.latitude,
      longitude: reading.longitude,
      accuracyMeters: reading.accuracyMeters,
      capturedAtIso: reading.capturedAtIso,
      isStale: reading.isStale,
    };
  }

  if (sanitizedManual) {
    return {
      source: 'manual',
      manualText: sanitizedManual,
    };
  }

  return {
    source: 'unavailable',
  };
}

export function formatCoordinatesLabel(
  reading: ForegroundLocationReading,
): string {
  if (
    typeof reading.latitude !== 'number' ||
    typeof reading.longitude !== 'number'
  ) {
    return '';
  }
  const latDir = reading.latitude >= 0 ? 'N' : 'S';
  const lonDir = reading.longitude >= 0 ? 'E' : 'W';
  const base = `${Math.abs(reading.latitude).toFixed(4)}° ${latDir}, ${Math.abs(reading.longitude).toFixed(4)}° ${lonDir}`;
  return reading.accuracyMeters !== undefined
    ? `${base} • ±${reading.accuracyMeters}m`
    : base;
}
