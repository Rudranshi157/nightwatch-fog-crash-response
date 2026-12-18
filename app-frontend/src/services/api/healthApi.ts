import { apiRequest } from './apiClient';

export interface BackendHealthResponse {
  status?: string;
  ok?: boolean;
  version?: string;
  storage?: string;
  ai?: string;
}

export interface BackendHealthResult {
  reachable: boolean;
  message: string;
  version?: string;
  storage?: string;
  ai?: string;
}

export async function checkBackendHealth(): Promise<BackendHealthResult> {
  const res = await apiRequest<BackendHealthResponse>('/health', {
    method: 'GET',
    authenticated: false,
    timeoutMs: 4000,
  });

  if (res.ok) {
    return {
      reachable: true,
      message: res.data.status ?? 'ok',
      version: res.data.version,
      storage: res.data.storage,
      ai: res.data.ai,
    };
  }
  return { reachable: false, message: res.message };
}
