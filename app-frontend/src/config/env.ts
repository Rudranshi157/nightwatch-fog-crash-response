const DEFAULT_TIMEOUT_MS = 10000;
const PLACEHOLDER_BASE_URLS = new Set([
  '',
  'https://api.example.com',
  'http://api.example.com',
]);

export interface AppEnvConfig {
  apiBaseUrl: string;
  apiKey: string;
  apiTimeoutMs: number;
}

export function getEnvConfig(): AppEnvConfig {
  const rawUrl = (process.env.EXPO_PUBLIC_API_BASE_URL ?? '')
    .trim()
    .replace(/\/+$/, '');
  const apiKey = (process.env.EXPO_PUBLIC_API_KEY ?? '').trim();
  const rawTimeout = Number(process.env.EXPO_PUBLIC_API_TIMEOUT_MS);
  const apiTimeoutMs =
    Number.isFinite(rawTimeout) && rawTimeout >= 1000
      ? rawTimeout
      : DEFAULT_TIMEOUT_MS;

  return {
    apiBaseUrl: rawUrl,
    apiKey,
    apiTimeoutMs,
  };
}

export function isBackendConfigured(baseUrl = getEnvConfig().apiBaseUrl): boolean {
  return !PLACEHOLDER_BASE_URLS.has(baseUrl);
}

export function isApiKeyConfigured(apiKey = getEnvConfig().apiKey): boolean {
  return apiKey.length > 0;
}

const PRIVATE_LAN_HTTP_REGEX =
  /^http:\/\/(10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3})(:\d+)?(\/|$)/;

export function isHttpsUrlOrLocalDev(url: string): boolean {
  if (!url) {
    return true;
  }
  if (
    url.startsWith('https://') ||
    url.startsWith('http://localhost') ||
    url.startsWith('http://127.0.0.1') ||
    url.startsWith('http://10.0.2.2')
  ) {
    return true;
  }
  const isDevRuntime = typeof __DEV__ !== 'undefined' && __DEV__;
  return isDevRuntime && PRIVATE_LAN_HTTP_REGEX.test(url);
}
