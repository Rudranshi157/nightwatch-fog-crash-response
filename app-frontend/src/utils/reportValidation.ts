import type { ReportPayload } from '../types/reporting';

export interface ValidationResult {
  valid: boolean;
  errors: string[];
}

export function sanitizeShortText(value: string, maxLength = 300): string {
  const withoutControls = value.replace(/[\u0000-\u001F\u007F]/g, ' ');
  return withoutControls.trim().slice(0, maxLength);
}

/**
 * Validates only fields strictly required by the backend report contract.
 * Never blocks submission because optional eyewitness answers, optional SOS details,
 * GPS coordinates, or microphone transcripts are missing.
 */
export function validateReportPayload(payload: ReportPayload): ValidationResult {
  const errors: string[] = [];

  if (!payload.idempotencyKey || payload.idempotencyKey.trim().length < 8) {
    errors.push('Missing stable idempotency key.');
  }

  if (payload.reportType !== 'sos' && payload.reportType !== 'eyewitness') {
    errors.push('Invalid report type.');
  }

  if (
    !payload.clientTimestampIso ||
    Number.isNaN(Date.parse(payload.clientTimestampIso))
  ) {
    errors.push('Invalid client timestamp.');
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}
