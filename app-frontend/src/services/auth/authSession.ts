import { clearPersistedNavigationState } from '../../navigation/navigationPersistence';
import { useReportingStore } from '../../store/useReportingStore';
import { logoutFromBackend } from '../api/authApi';
import { disassociateDeviceFromBackend } from '../api/devicesApi';
import {
  clearAuthSession,
  getAuthSessionMeta,
  maskPhoneNumber,
  saveAuthSession,
} from './authStorage';

export async function completeSignIn(
  phoneNumber: string,
  accessToken: string,
): Promise<{ maskedPhone: string }> {
  const maskedPhone = maskPhoneNumber(phoneNumber);
  await saveAuthSession(accessToken, {
    maskedPhone,
    authenticatedAtIso: new Date().toISOString(),
  });
  return { maskedPhone };
}

/**
 * Disassociates the registered device from the user's account (best-effort),
 * clears SecureStore session tokens, and clears user-scoped drafts/session state.
 * Never deletes the Firebase installation.
 */
export async function signOutAndClearUserState(): Promise<void> {
  const meta = await getAuthSessionMeta();
  if (meta?.deviceId) {
    await disassociateDeviceFromBackend(meta.deviceId);
  }
  await logoutFromBackend();
  await clearAuthSession();

  const store = useReportingStore.getState();
  store.discardEyewitnessDraft();
  store.discardSosDraft();
  store.setLastSubmission(null);
  store.setNearbyLocationConsent(false);
  await clearPersistedNavigationState();
}
