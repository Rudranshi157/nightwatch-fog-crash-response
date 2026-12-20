import {
  getEnvConfig,
  isBackendConfigured,
  isHttpsUrlOrLocalDev,
} from '../../config/env';
import { expireAuthSession, getAuthToken } from '../auth/authStorage';

export interface HttpRequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  headers?: Record<string, string>;
  body?: unknown;
  timeoutMs?: number;
  authenticated?: boolean;
}

export type HttpResponseResult<T> =
  | { ok: true; status: number; data: T }
  | {
      ok: false;
      reason: 'not_configured' | 'insecure_url' | 'timeout' | 'network' | 'http_error';
      status?: number;
      message: string;
    };

export async function apiRequest<T>(
  path: string,
  options: HttpRequestOptions = {},
): Promise<HttpResponseResult<T>> {
  const { apiBaseUrl, apiKey, apiTimeoutMs } = getEnvConfig();

  if (!isBackendConfigured(apiBaseUrl)) {
    return {
      ok: false,
      reason: 'not_configured',
      message: 'Backend API base URL is not configured.',
    };
  }

  if (!isHttpsUrlOrLocalDev(apiBaseUrl)) {
    return {
      ok: false,
      reason: 'insecure_url',
      message: 'Production API base URL must use HTTPS.',
    };
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(
    () => controller.abort(),
    options.timeoutMs ?? apiTimeoutMs,
  );

  try {
    const authHeaders: Record<string, string> = {};
    if (options.authenticated !== false) {
      if (apiKey) {
        authHeaders['x-api-key'] = apiKey;
      }
      const token = await getAuthToken();
      if (token) {
        authHeaders.Authorization = `Bearer ${token}`;
      }
    }

    const response = await fetch(`${apiBaseUrl}${path}`, {
      method: options.method ?? 'GET',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        ...authHeaders,
        ...(options.headers ?? {}),
      },
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
    });

    const text = await response.text();
    let parsed: unknown = null;
    if (text.length > 0) {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = null;
      }
    }

    if (!response.ok) {
      if (response.status === 401 && authHeaders.Authorization) {
        await expireAuthSession();
      }
      const serverMsg = extractServerErrorMessage(parsed, response.status);

      return {
        ok: false,
        reason: 'http_error',
        status: response.status,
        message: serverMsg,
      };
    }

    return {
      ok: true,
      status: response.status,
      data: (parsed ?? {}) as T,
    };
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      return {
        ok: false,
        reason: 'timeout',
        message: 'Request timed out waiting for server.',
      };
    }
    return {
      ok: false,
      reason: 'network',
      message: 'Network unavailable.',
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

function extractServerErrorMessage(parsed: unknown, status: number): string {
  if (parsed && typeof parsed === 'object') {
    const obj = parsed as {
      error?: unknown;
      message?: unknown;
      details?: unknown;
    };
    const base =
      typeof obj.error === 'string' && obj.error.trim().length > 0
        ? obj.error.trim()
        : typeof obj.message === 'string' && obj.message.trim().length > 0
          ? obj.message.trim()
          : '';

    if (Array.isArray(obj.details) && obj.details.length > 0) {
      const issues = obj.details
        .slice(0, 3)
        .map((issue) => {
          if (!issue || typeof issue !== 'object') {
            return '';
          }
          const rec = issue as { path?: unknown; message?: unknown };
          const path = Array.isArray(rec.path) ? rec.path.join('.') : '';
          const msg = typeof rec.message === 'string' ? rec.message : '';
          return path && msg ? `${path}: ${msg}` : msg;
        })
        .filter(Boolean);
      if (issues.length > 0) {
        return `${base || 'invalid input'} (${issues.join(', ')})`;
      }
    }

    if (base) {
      return base;
    }
  }

  return `Request failed with status ${status}`;
}
