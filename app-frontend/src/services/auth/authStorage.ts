import * as SecureStore from 'expo-secure-store';

const AUTH_TOKEN_KEY = 'naitra_auth_token_v1';
const AUTH_META_KEY = 'naitra_auth_meta_v1';

const sessionExpiredListeners = new Set<() => void>();

export function subscribeAuthSessionExpired(listener: () => void): () => void {
  sessionExpiredListeners.add(listener);
  return () => {
    sessionExpiredListeners.delete(listener);
  };
}

function notifyAuthSessionExpired(): void {
  for (const listener of sessionExpiredListeners) {
    try {
      listener();
    } catch {
      // Ignore listener errors during session cleanup
    }
  }
}

export function isJwtExpired(token: string, nowSec = Math.floor(Date.now() / 1000)): boolean {
  const parts = token.split('.');
  if (parts.length !== 3) {
    return false;
  }
  try {
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4));
    if (typeof globalThis.atob !== 'function') {
      return false;
    }
    const jsonStr = globalThis.atob(`${b64}${pad}`);
    const claims: unknown = JSON.parse(jsonStr);
    if (
      claims &&
      typeof claims === 'object' &&
      'exp' in claims &&
      typeof (claims as { exp: unknown }).exp === 'number'
    ) {
      return nowSec >= (claims as { exp: number }).exp;
    }
    return false;
  } catch {
    return false;
  }
}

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
    const token = await SecureStore.getItemAsync(AUTH_TOKEN_KEY);
    if (!token) {
      return null;
    }
    if (isJwtExpired(token)) {
      await expireAuthSession();
      return null;
    }
    return token;
  } catch {
    return null;
  }
}

export async function getAuthSessionMeta(): Promise<AuthSessionMeta | null> {
  try {
    const token = await getAuthToken();
    if (!token) {
      return null;
    }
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

export async function expireAuthSession(): Promise<void> {
  await clearAuthSession();
  notifyAuthSessionExpired();
}
