import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { requestPhoneOtp, verifyPhoneOtp } from '../src/services/api/authApi';
import { completeSignIn, signOutAndClearUserState } from '../src/services/auth/authSession';
import {
  clearAuthSession,
  getAuthSessionMeta,
  getAuthToken,
  maskPhoneNumber,
  saveAuthSession,
  subscribeAuthSessionExpired,
} from '../src/services/auth/authStorage';
import { fetchNearbyIncidents } from '../src/services/api/incidentsApi';
import { fetchSimulatedCitizenInbox } from '../src/services/api/notificationsApi';
import { syncFcmRegistration } from '../src/services/notifications/fcmService';
import { useReportingStore } from '../src/store/useReportingStore';

describe('FR-07, FR-08 & FR-10 Auth, FCM Lifecycle, and Nearby Incidents', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    await signOutAndClearUserState();
  });

  it('stores auth token in SecureStore with masked phone and clears drafts/tokens on logout', async () => {
    expect(maskPhoneNumber('+919876543210')).toBe('******3210');

    await completeSignIn('+919876543210', 'jwt-secret-token');
    expect(await getAuthToken()).toBe('jwt-secret-token');
    expect((await getAuthSessionMeta())?.maskedPhone).toBe('******3210');

    useReportingStore.getState().setEyewitnessAnswer(0, 'Yes, I am safe');
    await signOutAndClearUserState();

    expect(await getAuthToken()).toBeNull();
    expect(await getAuthSessionMeta()).toBeNull();
    expect(useReportingStore.getState().eyewitnessDraft.answers).toEqual({});
  });

  it('never derives FCM token from phone number and handles Expo Go safely', async () => {
    const unauth = await syncFcmRegistration();
    expect(unauth.state).toBe('unauthenticated');

    await completeSignIn('+919876543210', 'jwt-token');

    const mutableConstants = Constants as unknown as {
      executionEnvironment: string;
    };
    mutableConstants.executionEnvironment = 'storeClient';

    const expoGoRes = await syncFcmRegistration();
    expect(expoGoRes.state).toBe('expo_go_unsupported');
    expect(Notifications.getDevicePushTokenAsync).not.toHaveBeenCalled();

    mutableConstants.executionEnvironment = 'standalone';
  });

  it('never marks an incident verified unless backend explicitly returns verified: true', async () => {
    const originalFetch = globalThis.fetch;
    process.env.EXPO_PUBLIC_API_BASE_URL = 'https://naitra-api.example.org';

    globalThis.fetch = jest.fn(async () => ({
      ok: true,
      status: 200,
      text: async () =>
        JSON.stringify([
          { id: 'inc-1', title: 'NH-48 Pileup', verified: false },
          { id: 'inc-2', title: 'Confirmed Crash', verified: true },
        ]),
    })) as unknown as typeof fetch;

    const result = await fetchNearbyIncidents({
      latitude: 28.36,
      longitude: 76.93,
      locationConsent: true,
    });
    expect(result.ok).toBe(true);
    expect(globalThis.fetch).toHaveBeenCalledWith(
      expect.stringContaining('locationConsent=true'),
      expect.anything(),
    );
    if (result.ok) {
      expect(result.incidents).toHaveLength(2);
      expect(result.incidents[0].verified).toBe(false);
      expect(result.incidents[1].verified).toBe(true);
    }

    globalThis.fetch = originalFetch;
    delete process.env.EXPO_PUBLIC_API_BASE_URL;
  });

  it('classifies HTTP 503 on OTP endpoints as not_configured rather than network', async () => {
    const originalFetch = globalThis.fetch;
    process.env.EXPO_PUBLIC_API_BASE_URL = 'https://naitra-api.example.org';

    globalThis.fetch = jest.fn(async () => ({
      ok: false,
      status: 503,
      text: async () => JSON.stringify({ error: 'SMS OTP provider is not configured' }),
    })) as unknown as typeof fetch;

    const reqRes = await requestPhoneOtp('+919876543210');
    expect(reqRes.ok).toBe(false);
    if (!reqRes.ok) {
      expect(reqRes.reason).toBe('not_configured');
      expect(reqRes.message).toContain('not configured');
    }

    const verRes = await verifyPhoneOtp('+919876543210', '123456');
    expect(verRes.ok).toBe(false);
    if (!verRes.ok) {
      expect(verRes.reason).toBe('not_configured');
    }

    globalThis.fetch = originalFetch;
    delete process.env.EXPO_PUBLIC_API_BASE_URL;
  });

  const toBase64Url = (obj: object): string =>
    btoa(JSON.stringify(obj)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

  it('clears expired JWTs locally and clears revoked sessions on HTTP 401', async () => {
    const expiredPayload = toBase64Url({
      sub: 'USR-1',
      jti: 'j-1',
      exp: Math.floor(Date.now() / 1000) - 60,
    });
    const expiredJwt = `eyJhbGciOiJIUzI1NiJ9.${expiredPayload}.sig`;

    await completeSignIn('+919876543210', expiredJwt);
    expect(await getAuthToken()).toBeNull();
    expect(await getAuthSessionMeta()).toBeNull();

    const validPayload = toBase64Url({
      sub: 'USR-1',
      jti: 'j-2',
      exp: Math.floor(Date.now() / 1000) + 3600,
    });
    const validJwt = `eyJhbGciOiJIUzI1NiJ9.${validPayload}.sig`;
    await completeSignIn('+919876543210', validJwt);

    const onExpired = jest.fn();
    const unsub = subscribeAuthSessionExpired(onExpired);

    const originalFetch = globalThis.fetch;
    process.env.EXPO_PUBLIC_API_BASE_URL = 'https://naitra-api.example.org';
    globalThis.fetch = jest.fn(async () => ({
      ok: false,
      status: 401,
      text: async () => JSON.stringify({ error: 'session expired or logged out' }),
    })) as unknown as typeof fetch;

    const res = await fetchNearbyIncidents({ latitude: 28.36, longitude: 76.93 });
    expect(res.ok).toBe(false);
    expect(onExpired).toHaveBeenCalledTimes(1);
    expect(await getAuthToken()).toBeNull();

    unsub();
    globalThis.fetch = originalFetch;
    delete process.env.EXPO_PUBLIC_API_BASE_URL;
  });

  it('uses localStorage on Expo Web and SecureStore on native platforms, and clears sessions on both', async () => {
    const originalOS = Platform.OS;
    const g = globalThis as unknown as { localStorage?: Storage };
    const origLocalStorage = g.localStorage;

    const webStore = new Map<string, string>();
    g.localStorage = {
      getItem: jest.fn((k: string) => webStore.get(k) ?? null),
      setItem: jest.fn((k: string, v: string) => {
        webStore.set(k, v);
      }),
      removeItem: jest.fn((k: string) => {
        webStore.delete(k);
      }),
      clear: jest.fn(() => {
        webStore.clear();
      }),
      key: jest.fn(() => null),
      length: 0,
    };

    try {
      // Web platform -> uses localStorage, never calls SecureStore
      (Platform as { OS: string }).OS = 'web';
      jest.clearAllMocks();

      await saveAuthSession('web-jwt-token', {
        maskedPhone: '******3210',
        authenticatedAtIso: '2026-12-20T00:00:00.000Z',
      });
      expect(SecureStore.setItemAsync).not.toHaveBeenCalled();
      expect(await getAuthToken()).toBe('web-jwt-token');
      expect((await getAuthSessionMeta())?.maskedPhone).toBe('******3210');

      await clearAuthSession();
      expect(SecureStore.deleteItemAsync).not.toHaveBeenCalled();
      expect(await getAuthToken()).toBeNull();
      expect(await getAuthSessionMeta()).toBeNull();

      // Unavailable localStorage throws on saveAuthSession instead of reporting false success
      delete g.localStorage;
      await expect(
        saveAuthSession('web-jwt-token', {
          maskedPhone: '******3210',
          authenticatedAtIso: '2026-12-20T00:00:00.000Z',
        }),
      ).rejects.toThrow(/localStorage/i);
      expect(await getAuthToken()).toBeNull();

      // Native platform -> uses SecureStore
      (Platform as { OS: string }).OS = 'android';
      jest.clearAllMocks();

      await saveAuthSession('native-jwt-token', {
        maskedPhone: '******3210',
        authenticatedAtIso: '2026-12-20T00:00:00.000Z',
      });
      expect(SecureStore.setItemAsync).toHaveBeenCalled();
      expect(await getAuthToken()).toBe('native-jwt-token');
      await clearAuthSession();
      expect(SecureStore.deleteItemAsync).toHaveBeenCalled();
      expect(await getAuthToken()).toBeNull();
    } finally {
      (Platform as { OS: string }).OS = originalOS;
      g.localStorage = origLocalStorage;
    }
  });

  it('fetches simulated citizen inbox notifications with safety metadata', async () => {
    const originalFetch = globalThis.fetch;
    process.env.EXPO_PUBLIC_API_BASE_URL = 'https://naitra-api.example.org';

    globalThis.fetch = jest.fn(async () => ({
      ok: true,
      status: 200,
      text: async () =>
        JSON.stringify({
          recipientId: 'DEV-SIM-KM41',
          notifications: [
            {
              notificationId: 'NTF-1',
              incidentId: 'INC-2026-101',
              recipientId: 'DEV-SIM-KM41',
              title: 'Nearby Highway Hazard (1.0 km) • KM 42',
              message: 'Hazard alert 1.0 km away: Slow down to 25 km/h.',
              status: 'DELIVERED',
              simulated: true,
              createdAt: '2026-12-20T00:00:00.000Z',
              metadata: {
                kmMarker: 42,
                direction: 'UP',
                distanceKm: 1.0,
                safeSpeedKmph: 25,
                safetyInstructions: 'Turn on hazard lights.',
              },
            },
          ],
        }),
    })) as unknown as typeof fetch;

    const res = await fetchSimulatedCitizenInbox('DEV-SIM-KM41');
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.notifications).toHaveLength(1);
      expect(res.notifications[0].kmMarker).toBe(42);
      expect(res.notifications[0].safeSpeedKmph).toBe(25);
      expect(res.notifications[0].simulated).toBe(true);
    }

    globalThis.fetch = originalFetch;
    delete process.env.EXPO_PUBLIC_API_BASE_URL;
  });
});
