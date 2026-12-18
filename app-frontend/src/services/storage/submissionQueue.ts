import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';

import type { ReportsApiAdapter } from '../../types/api';
import type { ReportPayload, SubmissionSnapshot } from '../../types/reporting';
import { validateReportPayload } from '../../utils/reportValidation';
import { submitReportToApi } from '../api/reportsApi';

export const PENDING_SUBMISSIONS_KEY = 'naitra-pending-submissions-v1';

export interface QueuedSubmissionRecord {
  idempotencyKey: string;
  payload: ReportPayload;
  status: 'queued' | 'failed';
  retryCount: number;
  locationLabel: string;
  answeredCount: number;
  createdAtIso: string;
  lastAttemptAtIso: string;
  lastError?: string;
}

export function createIdempotencyKey(): string {
  return Crypto.randomUUID();
}

export async function loadPendingSubmissions(): Promise<
  QueuedSubmissionRecord[]
> {
  try {
    const raw = await AsyncStorage.getItem(PENDING_SUBMISSIONS_KEY);
    if (!raw) {
      return [];
    }
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as QueuedSubmissionRecord[]) : [];
  } catch {
    return [];
  }
}

async function savePendingSubmissions(
  items: QueuedSubmissionRecord[],
): Promise<void> {
  try {
    await AsyncStorage.setItem(PENDING_SUBMISSIONS_KEY, JSON.stringify(items));
  } catch {
    // Do not crash SOS flow if storage write fails
  }
}

async function upsertQueuedRecord(
  record: QueuedSubmissionRecord,
): Promise<void> {
  const existing = await loadPendingSubmissions();
  const idx = existing.findIndex(
    (item) => item.idempotencyKey === record.idempotencyKey,
  );
  if (idx >= 0) {
    existing[idx] = record;
  } else {
    existing.push(record);
  }
  await savePendingSubmissions(existing);
}

async function removeQueuedRecord(idempotencyKey: string): Promise<void> {
  const existing = await loadPendingSubmissions();
  const filtered = existing.filter(
    (item) => item.idempotencyKey !== idempotencyKey,
  );
  if (filtered.length !== existing.length) {
    await savePendingSubmissions(filtered);
  }
}

function buildQueuedSnapshot(
  record: QueuedSubmissionRecord,
): SubmissionSnapshot {
  return {
    idempotencyKey: record.idempotencyKey,
    status: record.status,
    mode: record.payload.reportType,
    answeredCount: record.answeredCount,
    locationLabel: record.locationLabel,
    timestampIso: record.payload.clientTimestampIso,
    retryCount: record.retryCount,
    errorMessage: record.lastError,
    backendStatusLabel:
      record.status === 'failed' ? 'FAILED' : 'QUEUED_LOCALLY',
  };
}

export interface SubmitOrQueueOptions {
  payload: ReportPayload;
  locationLabel: string;
  answeredCount: number;
  forceOffline?: boolean;
  apiAdapter?: ReportsApiAdapter;
}

export async function submitOrQueueReport({
  payload,
  locationLabel,
  answeredCount,
  forceOffline = false,
  apiAdapter = { submitReport: submitReportToApi },
}: SubmitOrQueueOptions): Promise<SubmissionSnapshot> {
  const validation = validateReportPayload(payload);
  const nowIso = new Date().toISOString();

  if (!validation.valid) {
    return {
      idempotencyKey: payload.idempotencyKey,
      status: 'failed',
      mode: payload.reportType,
      answeredCount,
      locationLabel,
      timestampIso: payload.clientTimestampIso,
      retryCount: 0,
      errorMessage: validation.errors.join(' '),
      backendStatusLabel: 'FAILED',
    };
  }

  if (forceOffline) {
    const queuedRecord: QueuedSubmissionRecord = {
      idempotencyKey: payload.idempotencyKey,
      payload,
      status: 'queued',
      retryCount: 0,
      locationLabel,
      answeredCount,
      createdAtIso: nowIso,
      lastAttemptAtIso: nowIso,
      lastError: 'Device is offline.',
    };
    await upsertQueuedRecord(queuedRecord);
    return buildQueuedSnapshot(queuedRecord);
  }

  const result = await apiAdapter.submitReport(payload);

  if (result.ok) {
    await removeQueuedRecord(payload.idempotencyKey);
    return {
      idempotencyKey: payload.idempotencyKey,
      status: 'submitted',
      mode: payload.reportType,
      answeredCount,
      locationLabel,
      timestampIso: payload.clientTimestampIso,
      retryCount: 0,
      reportId: result.reportId,
      incidentId: result.incidentId,
      backendStatusLabel: 'PENDING_APPROVAL',
    };
  }

  if (result.retryable) {
    const queuedRecord: QueuedSubmissionRecord = {
      idempotencyKey: payload.idempotencyKey,
      payload,
      status: 'queued',
      retryCount: 0,
      locationLabel,
      answeredCount,
      createdAtIso: nowIso,
      lastAttemptAtIso: nowIso,
      lastError: result.message,
    };
    await upsertQueuedRecord(queuedRecord);
    return buildQueuedSnapshot(queuedRecord);
  }

  const failedRecord: QueuedSubmissionRecord = {
    idempotencyKey: payload.idempotencyKey,
    payload,
    status: 'failed',
    retryCount: 0,
    locationLabel,
    answeredCount,
    createdAtIso: nowIso,
    lastAttemptAtIso: nowIso,
    lastError: result.message,
  };
  await upsertQueuedRecord(failedRecord);
  return buildQueuedSnapshot(failedRecord);
}

export async function retryQueuedSubmission(
  idempotencyKey: string,
  options: {
    forceOffline?: boolean;
    apiAdapter?: ReportsApiAdapter;
  } = {},
): Promise<SubmissionSnapshot | null> {
  const queue = await loadPendingSubmissions();
  const record = queue.find((item) => item.idempotencyKey === idempotencyKey);
  if (!record) {
    return null;
  }

  const nextRetryCount = record.retryCount + 1;
  const nowIso = new Date().toISOString();

  if (options.forceOffline) {
    const updated: QueuedSubmissionRecord = {
      ...record,
      status: 'queued',
      retryCount: nextRetryCount,
      lastAttemptAtIso: nowIso,
      lastError: 'Device is offline.',
    };
    await upsertQueuedRecord(updated);
    return buildQueuedSnapshot(updated);
  }

  const adapter = options.apiAdapter ?? { submitReport: submitReportToApi };
  const result = await adapter.submitReport(record.payload);

  if (result.ok) {
    await removeQueuedRecord(idempotencyKey);
    return {
      idempotencyKey: record.idempotencyKey,
      status: 'submitted',
      mode: record.payload.reportType,
      answeredCount: record.answeredCount,
      locationLabel: record.locationLabel,
      timestampIso: record.payload.clientTimestampIso,
      retryCount: nextRetryCount,
      reportId: result.reportId,
      incidentId: result.incidentId,
      backendStatusLabel: 'PENDING_APPROVAL',
    };
  }

  const updated: QueuedSubmissionRecord = {
    ...record,
    status: result.retryable ? 'queued' : 'failed',
    retryCount: nextRetryCount,
    lastAttemptAtIso: nowIso,
    lastError: result.message,
  };
  await upsertQueuedRecord(updated);
  return buildQueuedSnapshot(updated);
}

export async function flushPendingSubmissions(
  options: {
    forceOffline?: boolean;
    apiAdapter?: ReportsApiAdapter;
  } = {},
): Promise<{ flushedCount: number; remainingCount: number }> {
  if (options.forceOffline) {
    const queue = await loadPendingSubmissions();
    return { flushedCount: 0, remainingCount: queue.length };
  }

  const queue = await loadPendingSubmissions();
  let flushedCount = 0;

  for (const record of queue) {
    if (record.status !== 'queued') {
      continue;
    }
    const snapshot = await retryQueuedSubmission(record.idempotencyKey, options);
    if (snapshot?.status === 'submitted') {
      flushedCount += 1;
    }
  }

  const remaining = await loadPendingSubmissions();
  return {
    flushedCount,
    remainingCount: remaining.length,
  };
}
