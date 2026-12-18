import { apiRequest } from '../src/services/api/apiClient';
import { fetchFogConditions } from '../src/services/api/fogApi';
import { checkBackendHealth } from '../src/services/api/healthApi';
import {
  fetchIncidentById,
  fetchNearbyIncidents,
} from '../src/services/api/incidentsApi';
import {
  mapReportPayloadToBackend,
  submitReportToApi,
} from '../src/services/api/reportsApi';
import { fetchResponderReadiness } from '../src/services/api/respondersApi';
import type { ReportPayload } from '../src/types/reporting';

describe('Express Backend Route Integration', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    process.env.EXPO_PUBLIC_API_BASE_URL = 'https://naitra-api.example.org';
    process.env.EXPO_PUBLIC_API_KEY = 'test-api-key-123';
    jest.clearAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    delete process.env.EXPO_PUBLIC_API_BASE_URL;
    delete process.env.EXPO_PUBLIC_API_KEY;
  });

  it('sends x-api-key on authenticated requests and parses backend { error, details }', async () => {
    let capturedHeaders: Record<string, string> | undefined;
    globalThis.fetch = jest.fn(async (_url, init) => {
      capturedHeaders = init?.headers as Record<string, string>;
      return {
        ok: false,
        status: 400,
        text: async () =>
          JSON.stringify({
            error: 'invalid input',
            details: [{ path: ['lat'], message: 'Required' }],
          }),
      };
    }) as unknown as typeof fetch;

    const res = await apiRequest('/reports', { method: 'POST', body: {} });
    expect(capturedHeaders?.['x-api-key']).toBe('test-api-key-123');
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.message).toContain('invalid input');
      expect(res.message).toContain('lat: Required');
    }
  });

  it('checks GET /health without auth header and returns version/storage/ai', async () => {
    let capturedHeaders: Record<string, string> | undefined;
    globalThis.fetch = jest.fn(async (_url, init) => {
      capturedHeaders = init?.headers as Record<string, string>;
      return {
        ok: true,
        status: 200,
        text: async () =>
          JSON.stringify({
            status: 'ok',
            version: '1.0.0',
            storage: 'memory',
            ai: 'fallback-only',
          }),
      };
    }) as unknown as typeof fetch;

    const health = await checkBackendHealth();
    expect(capturedHeaders?.['x-api-key']).toBeUndefined();
    expect(health).toEqual({
      reachable: true,
      message: 'ok',
      version: '1.0.0',
      storage: 'memory',
      ai: 'fallback-only',
    });
  });

  it('maps QUICK_SOS and DETAILED_EYEWITNESS payloads to the new ReportSchema with clientSessionId and extractedFacts', async () => {
    const sosPayload: ReportPayload = {
      idempotencyKey: '00000000-0000-4000-8000-000000000001',
      reportType: 'sos',
      language: 'en',
      clientTimestampIso: '2026-12-19T00:00:00.000Z',
      location: {
        source: 'gps_and_manual',
        latitude: 28.3611,
        longitude: 76.9372,
        accuracyMeters: 12,
        manualText: 'KM 142 • Kherki Daula Toll',
      },
      sosOptionalDetails: {
        trapped: 'Yes',
        injured: 'Yes',
        hasVoiceNote: true,
        voiceTranscript: 'Car hit divider near KM 142',
      },
    };

    const mappedSos = mapReportPayloadToBackend(sosPayload, '******3210');
    expect(mappedSos).toMatchObject({
      source: 'VOICE_SOS',
      reportingMode: 'QUICK_SOS',
      reporterType: 'VICTIM',
      inputMethod: 'VOICE',
      language: 'en-IN',
      lat: 28.3611,
      lon: 76.9372,
      kmMarker: 142,
      originalTranscript: 'Car hit divider near KM 142',
      clientSessionId: '00000000-0000-4000-8000-000000000001',
      reporterId: '******3210',
      location: {
        addressText: 'KM 142 • Kherki Daula Toll',
        gpsGranted: true,
        accuracyMeters: 12,
        precision: 'GPS',
      },
      extractedFacts: {
        trapped: true,
        injuries: true,
        ambulanceNeeded: true,
        severitySelfReport: 'CRITICAL',
      },
    });

    const eyePayload: ReportPayload = {
      idempotencyKey: '00000000-0000-4000-8000-000000000002',
      reportType: 'eyewitness',
      language: 'hi',
      clientTimestampIso: '2026-12-19T00:05:00.000Z',
      location: {
        source: 'gps',
        latitude: 28.4,
        longitude: 77.0,
      },
      eyewitnessAnswers: {
        'highway-name': 'NH-48 (Delhi-Jaipur)',
        'traffic-direction': 'Northbound / Towards City',
        'vehicle-count': '2 vehicles',
        'fire-fuel': 'Smoke / Fire visible',
        'lanes-blocked': 'All lanes blocked',
        'visibility-fog': 'Dense fog (< 20m)',
      },
    };

    const mappedEye = mapReportPayloadToBackend(eyePayload);
    expect(mappedEye).toMatchObject({
      source: 'VOICE_EYEWITNESS',
      reportingMode: 'DETAILED_EYEWITNESS',
      reporterType: 'EYEWITNESS',
      inputMethod: 'HYBRID',
      language: 'hi-IN',
      direction: 'NORTHBOUND',
      answersCompleted: 6,
      totalQuestions: 12,
      clientSessionId: '00000000-0000-4000-8000-000000000002',
      extractedFacts: {
        vehicleCount: 2,
        fire: true,
        fireOrSmoke: true,
        trafficBlocked: true,
        fogVisibility: 'Dense fog (< 20m)',
      },
    });

    globalThis.fetch = jest.fn(async () => ({
      ok: true,
      status: 202,
      text: async () =>
        JSON.stringify({ reportId: 'RPT-abc123', deduplicated: false }),
    })) as unknown as typeof fetch;

    const result = await submitReportToApi(eyePayload);
    expect(result).toEqual({
      ok: true,
      reportId: 'RPT-abc123',
      incidentId: undefined,
      backendStatus: undefined,
      deduplicated: false,
    });
  });

  it('submits QUICK_SOS without GPS using null lat/lon and KM_MARKER precision, and handles deduplicated 200', async () => {
    let sentBody: Record<string, unknown> | undefined;
    globalThis.fetch = jest.fn(async (_url, init) => {
      sentBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return {
        ok: true,
        status: 200,
        text: async () =>
          JSON.stringify({
            reportId: 'RPT-dup-1',
            incidentId: 'INC-9',
            deduplicated: true,
          }),
      };
    }) as unknown as typeof fetch;

    const noGpsPayload: ReportPayload = {
      idempotencyKey: '00000000-0000-4000-8000-000000000003',
      reportType: 'sos',
      language: 'en',
      clientTimestampIso: '2026-12-19T00:00:00.000Z',
      location: { source: 'manual', manualText: 'KM 142' },
    };

    const result = await submitReportToApi(noGpsPayload);
    expect(sentBody?.lat).toBeNull();
    expect(sentBody?.lon).toBeNull();
    expect(sentBody?.kmMarker).toBe(142);
    expect(sentBody?.location).toMatchObject({
      addressText: 'KM 142',
      gpsGranted: false,
      precision: 'KM_MARKER',
    });
    expect(result).toEqual({
      ok: true,
      reportId: 'RPT-dup-1',
      incidentId: 'INC-9',
      backendStatus: undefined,
      deduplicated: true,
    });
  });

  it('normalizes GET /incidents and GET /incidents/:id with hasVictimSOS, locationUnknown, and reporterBreakdown', async () => {
    globalThis.fetch = jest
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: async () =>
          JSON.stringify([
            {
              incidentId: 'INC-1',
              status: 'DISPATCHED',
              severity: 'HIGH',
              reportCount: 3,
              confidenceLevel: 'HIGH',
              locationUnknown: false,
              hasVictimSOS: true,
              reporterBreakdown: { VICTIM: 1, EYEWITNESS: 2 },
              location: { lat: 28.36, lon: 76.93, kmMarker: 142, highway: 'NH-48' },
              safeSpeedKmph: 35,
              upstreamWarningZone: 'KM 138-142',
              planReady: true,
              updatedAt: '2026-12-19T01:00:00.000Z',
            },
          ]),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: async () =>
          JSON.stringify({
            incidentId: 'INC-1',
            status: 'DISPATCHED',
            severity: 'HIGH',
            locationUnknown: true,
            hasVictimSOS: true,
            reporterBreakdown: { VICTIM: 1 },
            safeSpeedKmph: null,
            location: null,
            reports: [
              {
                reportId: 'RPT-1',
                text: 'Quick Victim SOS triggered (minimal info)',
                source: 'VOICE_SOS',
                reportingMode: 'QUICK_SOS',
                reporterType: 'VICTIM',
              },
            ],
          }),
      }) as unknown as typeof fetch;

    const listRes = await fetchNearbyIncidents({ latitude: 28.36, longitude: 76.93 });
    expect(listRes.ok).toBe(true);
    if (listRes.ok) {
      expect(listRes.incidents[0].id).toBe('INC-1');
      expect(listRes.incidents[0].verified).toBe(false);
      expect(listRes.incidents[0].hasVictimSOS).toBe(true);
      expect(listRes.incidents[0].locationUnknown).toBe(false);
      expect(listRes.incidents[0].reporterBreakdown).toEqual({
        VICTIM: 1,
        EYEWITNESS: 2,
      });
      expect(listRes.incidents[0].highway).toBe('NH-48 • KM 142');
      expect(listRes.incidents[0].summary).toContain('Victim SOS active');
    }

    const detailRes = await fetchIncidentById('INC-1');
    expect(detailRes.ok).toBe(true);
    if (detailRes.ok) {
      expect(detailRes.incident.locationUnknown).toBe(true);
      expect(detailRes.incident.reports).toEqual([
        expect.objectContaining({
          reportId: 'RPT-1',
          reportingMode: 'QUICK_SOS',
          reporterType: 'VICTIM',
        }),
      ]);
    }
  });

  it('fetches and sorts GET /fog readings lowest visibility first', async () => {
    globalThis.fetch = jest.fn(async () => ({
      ok: true,
      status: 200,
      text: async () =>
        JSON.stringify([
          { segmentId: 'SEG-2', name: 'Manesar Stretch', visibilityMeters: 250 },
          { segmentId: 'SEG-1', name: 'Kherki Daula', visibilityMeters: 40 },
        ]),
    })) as unknown as typeof fetch;

    const res = await fetchFogConditions();
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.segments.map((s) => s.segmentId)).toEqual(['SEG-1', 'SEG-2']);
      expect(res.segments[0].visibilityMeters).toBe(40);
    }
  });

  it('aggregates read-only GET /responders readiness counts by type', async () => {
    globalThis.fetch = jest.fn(async () => ({
      ok: true,
      status: 200,
      text: async () =>
        JSON.stringify([
          { unitId: 'AMB-1', type: 'AMBULANCE', status: 'AVAILABLE' },
          { unitId: 'AMB-2', type: 'AMBULANCE', status: 'EN_ROUTE' },
          { unitId: 'POL-1', type: 'POLICE', status: 'AVAILABLE' },
        ]),
    })) as unknown as typeof fetch;

    const res = await fetchResponderReadiness();
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.summary).toEqual({
        total: 3,
        available: 2,
        enRoute: 1,
        byType: {
          AMBULANCE: { total: 2, available: 1 },
          POLICE: { total: 1, available: 1 },
        },
      });
    }
  });
});
