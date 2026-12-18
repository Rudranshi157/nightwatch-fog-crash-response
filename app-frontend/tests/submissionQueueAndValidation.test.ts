import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  createIdempotencyKey,
  flushPendingSubmissions,
  loadPendingSubmissions,
  retryQueuedSubmission,
  submitOrQueueReport,
} from '../src/services/storage/submissionQueue';
import type { ReportsApiAdapter } from '../src/types/api';
import type { ReportPayload } from '../src/types/reporting';
import {
  sanitizeShortText,
  validateReportPayload,
} from '../src/utils/reportValidation';

const makePayload = (
  overrides: Partial<ReportPayload> = {},
): ReportPayload => ({
  idempotencyKey: createIdempotencyKey(),
  reportType: 'sos',
  language: 'en',
  clientTimestampIso: new Date().toISOString(),
  location: { source: 'unavailable' },
  ...overrides,
});

describe('FR-03 & FR-04 Validation, Offline Queue & Idempotent Retry', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  it('validates minimal required metadata and never blocks when optional answers or GPS are missing', () => {
    const sosWithoutOptionalOrGps = makePayload({
      reportType: 'sos',
      location: { source: 'unavailable' },
      sosOptionalDetails: { hasVoiceNote: false },
    });
    expect(validateReportPayload(sosWithoutOptionalOrGps).valid).toBe(true);

    const eyewitnessEmptyAnswers = makePayload({
      reportType: 'eyewitness',
      eyewitnessAnswers: {},
    });
    expect(validateReportPayload(eyewitnessEmptyAnswers).valid).toBe(true);
    expect(sanitizeShortText('  hello\u0000world  ')).toBe('hello world');
  });

  it('queues offline SOS locally and retries with the exact same idempotencyKey without duplicates', async () => {
    const payload = makePayload();

    const queued = await submitOrQueueReport({
      payload,
      locationLabel: 'KM 142',
      answeredCount: 0,
      forceOffline: true,
    });

    expect(queued.status).toBe('queued');
    expect(queued.reportId).toBeUndefined();
    expect(queued.idempotencyKey).toBe(payload.idempotencyKey);

    const storedAfterQueue = await loadPendingSubmissions();
    expect(storedAfterQueue).toHaveLength(1);
    expect(storedAfterQueue[0].idempotencyKey).toBe(payload.idempotencyKey);

    const seenKeys: string[] = [];
    const mockSuccessApi: ReportsApiAdapter = {
      submitReport: async (p) => {
        seenKeys.push(p.idempotencyKey);
        return {
          ok: true,
          reportId: 'NT-RPT-101',
          incidentId: 'INC-101',
        };
      },
    };

    const retried = await retryQueuedSubmission(payload.idempotencyKey, {
      apiAdapter: mockSuccessApi,
    });

    expect(retried?.status).toBe('submitted');
    expect(retried?.reportId).toBe('NT-RPT-101');
    expect(retried?.incidentId).toBe('INC-101');
    expect(retried?.retryCount).toBe(1);
    expect(seenKeys).toEqual([payload.idempotencyKey]);
    expect(await loadPendingSubmissions()).toHaveLength(0);
  });

  it('marks non-retryable 4xx rejections as failed instead of fabricating success', async () => {
    const payload = makePayload({ reportType: 'eyewitness' });
    const mockRejectApi: ReportsApiAdapter = {
      submitReport: async () => ({
        ok: false,
        reason: 'rejected',
        retryable: false,
        statusCode: 400,
        message: 'Invalid payload schema',
      }),
    };

    const result = await submitOrQueueReport({
      payload,
      locationLabel: 'GPS Unavailable',
      answeredCount: 2,
      apiAdapter: mockRejectApi,
    });

    expect(result.status).toBe('failed');
    expect(result.backendStatusLabel).toBe('FAILED');
    expect(result.errorMessage).toBe('Invalid payload schema');
    expect(result.reportId).toBeUndefined();
  });

  it('flushes multiple queued submissions safely when connectivity returns', async () => {
    const p1 = makePayload({ reportType: 'sos' });
    const p2 = makePayload({ reportType: 'eyewitness' });

    await submitOrQueueReport({
      payload: p1,
      locationLabel: 'KM 140',
      answeredCount: 0,
      forceOffline: true,
    });
    await submitOrQueueReport({
      payload: p2,
      locationLabel: 'NH-48',
      answeredCount: 3,
      forceOffline: true,
    });

    const flushResult = await flushPendingSubmissions({
      apiAdapter: {
        submitReport: async () => ({
          ok: true,
          reportId: 'RPT-FLUSHED',
        }),
      },
    });

    expect(flushResult.flushedCount).toBe(2);
    expect(flushResult.remainingCount).toBe(0);
  });
});
