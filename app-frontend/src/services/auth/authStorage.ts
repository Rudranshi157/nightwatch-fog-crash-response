import * as SecureStore from 'expo-secure-store';

const AUTH_TOKEN_KEY = 'naitra_auth_token_v1';
const AUTH_META_KEY = 'naitra_auth_meta_v1';

export interface AuthSessionMeta {
  maskedPhone: string;
  deviceId?: string;
  authenticatedAtIso: string;
}

export function maskPhoneNumber(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 4) {
    return '****';
  }
  return `******${digits.slice(-4)}`;
}

export async function saveAuthSession(
  token: string,
  meta: AuthSessionMeta,
): Promise<void> {
  await SecureStore.setItemAsync(AUTH_TOKEN_KEY, token);
  await SecureStore.setItemAsync(AUTH_META_KEY, JSON.stringify(meta));
}

export async function getAuthToken(): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync(AUTH_TOKEN_KEY);
  } catch {
    return null;
  }
}

export async function getAuthSessionMeta(): Promise<AuthSessionMeta | null> {
  try {
    const raw = await SecureStore.getItemAsync(AUTH_META_KEY);
    if (!raw) {
      return null;
    }
    const parsed: unknown = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed === 'object' &&
      'maskedPhone' in parsed &&
      typeof (parsed as { maskedPhone: unknown }).maskedPhone === 'string'
    ) {
      return parsed as AuthSessionMeta;
    }
    return null;
  } catch {
    return null;
  }
}

export async function updateStoredDeviceId(deviceId: string): Promise<void> {
  const current = await getAuthSessionMeta();
  if (!current) {
    return;
  }
  await SecureStore.setItemAsync(
    AUTH_META_KEY,
    JSON.stringify({ ...current, deviceId }),
  );
}

export async function clearAuthSession(): Promise<void> {
  try {
    await SecureStore.deleteItemAsync(AUTH_TOKEN_KEY);
    await SecureStore.deleteItemAsync(AUTH_META_KEY);
  } catch {
    // Ensure logout never crashes on secure storage cleanup
  }
}
