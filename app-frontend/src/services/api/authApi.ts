import { apiRequest } from './apiClient';

export interface RequestOtpResponse {
  otpSent?: boolean;
  message?: string;
}

export interface VerifyOtpResponse {
  token?: string;
  accessToken?: string;
  message?: string;
}

export type AuthContractResult<T> =
  | { ok: true; data: T }
  | {
      ok: false;
      reason: 'not_configured' | 'missing_contract' | 'rejected' | 'network';
      message: string;
    };

export async function requestPhoneOtp(
  phoneNumber: string,
): Promise<AuthContractResult<RequestOtpResponse>> {
  const res = await apiRequest<RequestOtpResponse>('/auth/request-otp', {
    method: 'POST',
    authenticated: false,
    body: { phoneNumber },
  });

  if (res.ok) {
    return { ok: true, data: res.data };
  }
  if (res.reason === 'not_configured') {
    return { ok: false, reason: 'not_configured', message: res.message };
  }
  if (res.status === 404 || res.status === 405 || res.status === 501) {
    return {
      ok: false,
      reason: 'missing_contract',
      message: 'Authentication endpoint not yet implemented on backend.',
    };
  }
  if (res.status === 503) {
    return { ok: false, reason: 'not_configured', message: res.message };
  }
  if (res.status && res.status >= 400 && res.status < 500) {
    return { ok: false, reason: 'rejected', message: res.message };
  }
  return { ok: false, reason: 'network', message: res.message };
}

export async function verifyPhoneOtp(
  phoneNumber: string,
  otpCode: string,
): Promise<AuthContractResult<{ accessToken: string }>> {
  const res = await apiRequest<VerifyOtpResponse>('/auth/verify-otp', {
    method: 'POST',
    authenticated: false,
    body: { phoneNumber, otp: otpCode },
  });

  if (!res.ok) {
    if (res.reason === 'not_configured') {
      return { ok: false, reason: 'not_configured', message: res.message };
    }
    if (res.status === 404 || res.status === 405 || res.status === 501) {
      return {
        ok: false,
        reason: 'missing_contract',
        message: 'Authentication verification endpoint not yet implemented on backend.',
      };
    }
    if (res.status === 503) {
      return { ok: false, reason: 'not_configured', message: res.message };
    }
    if (res.status && res.status >= 400 && res.status < 500) {
      return { ok: false, reason: 'rejected', message: res.message };
    }
    return { ok: false, reason: 'network', message: res.message };
  }

  const token = res.data.accessToken ?? res.data.token;
  if (!token) {
    return {
      ok: false,
      reason: 'missing_contract',
      message: 'Backend response did not include an access token.',
    };
  }

  return { ok: true, data: { accessToken: token } };
}

export async function logoutFromBackend(): Promise<void> {
  await apiRequest<unknown>('/auth/logout', {
    method: 'POST',
  });
}
