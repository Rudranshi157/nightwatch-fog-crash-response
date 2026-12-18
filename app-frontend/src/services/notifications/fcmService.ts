import { isRunningInExpoGo as isExpoGoRuntime } from 'expo';
import Constants from 'expo-constants';
import type * as NotificationsTypes from 'expo-notifications';
import { PermissionsAndroid, Platform } from 'react-native';

import {
  registerDeviceWithBackend,
  updateDevicePreferencesOnBackend,
  type AlertChannelPreferences,
} from '../api/devicesApi';
import {
  getAuthSessionMeta,
  getAuthToken,
  updateStoredDeviceId,
} from '../auth/authStorage';

export const EMERGENCY_ALERT_CHANNEL_ID = 'naitra_emergency_alerts';

export type FcmSyncStatus =
  | { state: 'synced'; deviceId?: string }
  | { state: 'unauthenticated' }
  | { state: 'permission_denied'; canAskAgain: boolean }
  | { state: 'expo_go_unsupported'; message: string }
  | { state: 'backend_missing'; message: string }
  | { state: 'error'; message: string };

export function isRunningInExpoGo(): boolean {
  return (
    isExpoGoRuntime() || Constants.executionEnvironment === 'storeClient'
  );
}

function shouldSkipNotificationsModule(): boolean {
  return Platform.OS === 'android' && isRunningInExpoGo();
}

async function getNotificationsModule(): Promise<
  typeof NotificationsTypes | null
> {
  if (shouldSkipNotificationsModule()) {
    return null;
  }
  // Lazy require prevents expo-notifications top-level side effects from throwing in Android Expo Go
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('expo-notifications') as typeof NotificationsTypes;
}

export function configureForegroundNotificationHandler(): void {
  if (shouldSkipNotificationsModule()) {
    return;
  }
  void getNotificationsModule().then((Notifications) => {
    Notifications?.setNotificationHandler({
      handleNotification: async () => ({
        shouldPlaySound: true,
        shouldSetBadge: true,
        shouldShowBanner: true,
        shouldShowList: true,
      }),
    });
  });
}

export async function ensureAndroidNotificationChannel(): Promise<void> {
  if (Platform.OS !== 'android' || shouldSkipNotificationsModule()) {
    return;
  }
  try {
    const Notifications = await getNotificationsModule();
    if (!Notifications) {
      return;
    }
    await Notifications.setNotificationChannelAsync(
      EMERGENCY_ALERT_CHANNEL_ID,
      {
        name: 'Naitra Highway Alerts',
        importance: 6 satisfies NotificationsTypes.AndroidImportance,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: '#DC2626',
      },
    );
  } catch {
    // Channel setup failure should not crash startup
  }
}

export async function requestNotificationPermission(): Promise<{
  granted: boolean;
  canAskAgain: boolean;
}> {
  try {
    if (shouldSkipNotificationsModule()) {
      if (Number(Platform.Version) >= 33) {
        const result = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
        );
        return {
          granted: result === PermissionsAndroid.RESULTS.GRANTED,
          canAskAgain: result !== PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN,
        };
      }
      return { granted: true, canAskAgain: true };
    }

    const Notifications = await getNotificationsModule();
    if (!Notifications) {
      return { granted: false, canAskAgain: false };
    }
    const existing = await Notifications.getPermissionsAsync();
    if (existing.granted) {
      return { granted: true, canAskAgain: true };
    }
    const requested = await Notifications.requestPermissionsAsync();
    return {
      granted: requested.granted,
      canAskAgain: requested.canAskAgain !== false,
    };
  } catch {
    return { granted: false, canAskAgain: false };
  }
}

/**
 * Synchronizes the device's real FCM token with the backend when authenticated.
 * Never derives an FCM token from phone number or login response.
 * In Android Expo Go, skips remote push APIs so startup never throws SDK 53+ errors.
 */
export async function syncFcmRegistration(
  options: { promptPermission?: boolean } = {},
): Promise<FcmSyncStatus> {
  const token = await getAuthToken();
  if (!token) {
    return { state: 'unauthenticated' };
  }

  if (isRunningInExpoGo()) {
    return {
      state: 'expo_go_unsupported',
      message:
        'FCM device tokens require an Expo development/EAS build with google-services.json (Expo Go does not bundle native FCM).',
    };
  }

  const Notifications = await getNotificationsModule();
  if (!Notifications) {
    return {
      state: 'expo_go_unsupported',
      message: 'Notifications module unavailable in Expo Go.',
    };
  }

  const perm = options.promptPermission
    ? await requestNotificationPermission()
    : await Notifications.getPermissionsAsync().then((r) => ({
        granted: r.granted,
        canAskAgain: r.canAskAgain !== false,
      }));

  if (!perm.granted) {
    return {
      state: 'permission_denied',
      canAskAgain: perm.canAskAgain,
    };
  }

  await ensureAndroidNotificationChannel();

  let fcmToken = '';
  try {
    const pushToken = await Notifications.getDevicePushTokenAsync();
    fcmToken = typeof pushToken.data === 'string' ? pushToken.data : '';
  } catch {
    return {
      state: 'error',
      message:
        'Unable to obtain FCM token. Verify Firebase Android configuration (google-services.json).',
    };
  }

  if (!fcmToken) {
    return {
      state: 'error',
      message: 'Device push token was empty.',
    };
  }

  const appVersion = Constants.expoConfig?.version ?? '1.0.0';
  const result = await registerDeviceWithBackend({
    fcmToken,
    platform: 'android',
    appVersion,
  });

  if (!result.ok) {
    if (
      result.reason === 'missing_contract' ||
      result.reason === 'not_configured'
    ) {
      return { state: 'backend_missing', message: result.message };
    }
    return { state: 'error', message: result.message };
  }

  if (result.data.deviceId) {
    await updateStoredDeviceId(result.data.deviceId);
  }

  return { state: 'synced', deviceId: result.data.deviceId };
}

export async function syncAlertPreferences(
  preferences: AlertChannelPreferences,
): Promise<{ ok: boolean; message: string }> {
  const meta = await getAuthSessionMeta();
  if (!meta?.deviceId) {
    return {
      ok: false,
      message:
        'Sign in on a native FCM build first so a device registration ID exists.',
    };
  }

  const res = await updateDevicePreferencesOnBackend(meta.deviceId, preferences);
  if (!res.ok) {
    return { ok: false, message: res.message };
  }

  return { ok: true, message: 'Preferences updated.' };
}

export function subscribeFcmLifecycle(options: {
  onIncidentTap: (incidentId: string) => void;
}): () => void {
  if (shouldSkipNotificationsModule()) {
    return () => undefined;
  }

  let active = true;
  let tokenSub: { remove: () => void } | null = null;
  let tapSub: { remove: () => void } | null = null;

  void getNotificationsModule().then((Notifications) => {
    if (!active || !Notifications) {
      return;
    }

    tokenSub = Notifications.addPushTokenListener(() => {
      void syncFcmRegistration({ promptPermission: false });
    });

    tapSub = Notifications.addNotificationResponseReceivedListener(
      (response) => {
        const data = response.notification.request.content.data as
          | Record<string, unknown>
          | undefined;
        const incidentId = data?.incidentId;
        if (typeof incidentId === 'string' && incidentId.trim().length > 0) {
          options.onIncidentTap(incidentId.trim());
        }
      },
    );
  });

  return () => {
    active = false;
    tokenSub?.remove();
    tapSub?.remove();
  };
}
