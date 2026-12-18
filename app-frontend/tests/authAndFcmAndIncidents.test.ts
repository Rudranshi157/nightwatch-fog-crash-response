import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';

import { completeSignIn, signOutAndClearUserState } from '../src/services/auth/authSession';
import {
  getAuthSessionMeta,
  getAuthToken,
  maskPhoneNumber,
} from '../src/services/auth/authStorage';
import { fetchNearbyIncidents } from '../src/services/api/incidentsApi';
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

    const result = await fetchNearbyIncidents({ latitude: 28.36, longitude: 76.93 });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.incidents).toHaveLength(2);
      expect(result.incidents[0].verified).toBe(false);
      expect(result.incidents[1].verified).toBe(true);
    }

    globalThis.fetch = originalFetch;
    delete process.env.EXPO_PUBLIC_API_BASE_URL;
  });
});
