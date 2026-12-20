import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const AUTH_TOKEN_KEY = 'naitra_auth_token_v1';
const AUTH_META_KEY = 'naitra_auth_meta_v1';

interface AuthStorageAdapter {
  setItem: (key: string, value: string) => Promise<void>;
  getItem: (key: string) => Promise<string | null>;
  deleteItem: (key: string) => Promise<void>;
}

/**
 * Web storage fallback using window.localStorage.
 * NOTE: localStorage is used only as a development-compatible web fallback and does
 * not provide the same encrypted/hardware-backed security as native Expo SecureStore.
 * Production web deployments should use secure, HttpOnly, SameSite cookies where supported.
 */
const webStorageAdapter: AuthStorageAdapter = {
  async setItem(key: string, value: string): Promise<void> {
    if (typeof globalThis.localStorage === 'undefined') {
      throw new Error('Browser localStorage is unavailable for session persistence.');
    }
    globalThis.localStorage.setItem(key, value);
  },
  async getItem(key: string): Promise<string | null> {
    if (typeof globalThis.localStorage === 'undefined') {
      return null;
    }
    return globalThis.localStorage.getItem(key);
  },
  async deleteItem(key: string): Promise<void> {
    if (typeof globalThis.localStorage === 'undefined') {
      return;
    }
    globalThis.localStorage.removeItem(key);
  },
};

const nativeStorageAdapter: AuthStorageAdapter = {
  async setItem(key: string, value: string): Promise<void> {
    await SecureStore.setItemAsync(key, value);
  },
  async getItem(key: string): Promise<string | null> {
    return SecureStore.getItemAsync(key);
  },
  async deleteItem(key: string): Promise<void> {
    await SecureStore.deleteItemAsync(key);
  },
};

function getAuthStorageAdapter(): AuthStorageAdapter {
  return Platform.OS === 'web' ? webStorageAdapter : nativeStorageAdapter;
}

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
  const storage = getAuthStorageAdapter();
  await storage.setItem(AUTH_TOKEN_KEY, token);
  await storage.setItem(AUTH_META_KEY, JSON.stringify(meta));
}

export async function getAuthToken(): Promise<string | null> {
  try {
    const token = await getAuthStorageAdapter().getItem(AUTH_TOKEN_KEY);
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
    const raw = await getAuthStorageAdapter().getItem(AUTH_META_KEY);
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
  try {
    const current = await getAuthSessionMeta();
    if (!current) {
      return;
    }
    await getAuthStorageAdapter().setItem(
      AUTH_META_KEY,
      JSON.stringify({ ...current, deviceId }),
    );
  } catch {
    // Non-fatal: device ID metadata update failure must not crash caller
  }
}

export async function clearAuthSession(): Promise<void> {
  try {
    const storage = getAuthStorageAdapter();
    await storage.deleteItem(AUTH_TOKEN_KEY);
    await storage.deleteItem(AUTH_META_KEY);
  } catch {
    // Ensure logout never crashes on storage cleanup
  }
}

export async function expireAuthSession(): Promise<void> {
  await clearAuthSession();
  notifyAuthSessionExpired();
}
