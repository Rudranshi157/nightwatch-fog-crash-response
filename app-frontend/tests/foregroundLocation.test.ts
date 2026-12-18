import * as Location from 'expo-location';

import {
  buildLocationPayload,
  captureForegroundLocation,
  checkForegroundLocationStatus,
} from '../src/services/location/foregroundLocation';

describe('FR-04 Foreground Location Capture & Fallbacks', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('handles denied permission gracefully and builds manual fallback payload', async () => {
    (
      Location.getForegroundPermissionsAsync as jest.Mock
    ).mockResolvedValueOnce({
      status: 'denied',
      canAskAgain: true,
      granted: false,
    });
    (
      Location.requestForegroundPermissionsAsync as jest.Mock
    ).mockResolvedValueOnce({
      status: 'denied',
      canAskAgain: false,
      granted: false,
    });

    const reading = await captureForegroundLocation();
    expect(reading.status).toBe('permanently_denied');

    const payload = buildLocationPayload(reading, 'Kherki Daula Toll');
    expect(payload).toEqual({
      source: 'manual',
      manualText: 'Kherki Daula Toll',
    });
  });

  it('handles disabled location services without throwing', async () => {
    (Location.hasServicesEnabledAsync as jest.Mock).mockResolvedValueOnce(false);
    const reading = await checkForegroundLocationStatus();
    expect(reading.status).toBe('services_disabled');

    const payload = buildLocationPayload(reading);
    expect(payload).toEqual({ source: 'unavailable' });
  });

  it('flags stale and low-accuracy GPS readings accurately', async () => {
    (
      Location.getCurrentPositionAsync as jest.Mock
    ).mockResolvedValueOnce({
      coords: {
        latitude: 28.3611,
        longitude: 76.9372,
        accuracy: 250,
      },
      timestamp: Date.now() - 5 * 60 * 1000,
    });

    const reading = await captureForegroundLocation();
    expect(reading.status).toBe('ready');
    expect(reading.isStale).toBe(true);
    expect(reading.isLowAccuracy).toBe(true);

    const payload = buildLocationPayload(reading, 'KM 145');
    expect(payload.source).toBe('gps_and_manual');
    expect(payload.accuracyMeters).toBe(250);
    expect(payload.isStale).toBe(true);
    expect(payload.manualText).toBe('KM 145');
  });
});
