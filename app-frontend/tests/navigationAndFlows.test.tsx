import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import * as Location from 'expo-location';
import React from 'react';
import { Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { RootNavigator } from '../src/navigation/RootNavigator';
import { loadPendingSubmissions } from '../src/services/storage/submissionQueue';
import { useReportingStore } from '../src/store/useReportingStore';
import { useTransientUiStore } from '../src/store/useTransientUiStore';

const INITIAL_METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const renderApp = () =>
  render(
    <SafeAreaProvider initialMetrics={INITIAL_METRICS}>
      <RootNavigator />
    </SafeAreaProvider>,
  );

describe('FR-01 to FR-04 Screen Flows, Queued SOS & Eyewitness Submission', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    jest.clearAllMocks();
    useReportingStore.getState().discardEyewitnessDraft();
    useReportingStore.getState().discardSosDraft();
    useReportingStore.getState().setLanguage('en');
    useReportingStore.getState().setNearbyLocationConsent(false);
    useReportingStore.getState().setLastSubmission(null);
    useTransientUiStore.getState().resetTransientCapture();
    useTransientUiStore.getState().setGpsState('ready');
    useTransientUiStore.getState().setConnectivityState('online');
  });

  it('switches Emergency Home between English and Hindi', async () => {
    const { getByTestId, getByText } = await renderApp();

    expect(getByText('Emergency?')).toBeTruthy();
    await fireEvent.press(getByTestId('lang-hi-button'));
    expect(getByText('आपातकाल?')).toBeTruthy();

    await fireEvent.press(getByTestId('lang-en-button'));
    expect(getByText('Emergency?')).toBeTruthy();
  });

  it('submits Quick Victim SOS immediately even when GPS is denied, queues locally, and returns home', async () => {
    (
      Location.getForegroundPermissionsAsync as jest.Mock
    ).mockResolvedValue({
      status: 'denied',
      canAskAgain: false,
      granted: false,
    });
    (
      Location.requestForegroundPermissionsAsync as jest.Mock
    ).mockResolvedValue({
      status: 'denied',
      canAskAgain: false,
      granted: false,
    });

    const { getByTestId, getByText } = await renderApp();

    await fireEvent.press(getByTestId('home-sos-button'));
    await waitFor(() => {
      expect(getByText('Need Immediate Help?')).toBeTruthy();
    });

    await fireEvent.press(getByTestId('sos-send-now-btn'));

    await waitFor(() => {
      expect(getByTestId('result-heading')).toBeTruthy();
    });
    expect(getByTestId('result-mode-value').props.children).toBe(
      'Quick Victim SOS',
    );
    expect(getByText('QUEUED_LOCALLY')).toBeTruthy();
    expect(getByTestId('result-report-id').props.children).toBe(
      'Pending server',
    );

    const queued = await loadPendingSubmissions();
    expect(queued).toHaveLength(1);
    expect(queued[0].payload.reportType).toBe('sos');

    await fireEvent.press(getByTestId('result-return-home-btn'));
    await waitFor(() => {
      expect(getByText('Emergency?')).toBeTruthy();
    });
  });

  it('prevents accidental loss of in-progress eyewitness draft on back and submits from review', async () => {
    const { getByTestId, getByText, queryByText } = await renderApp();

    await fireEvent.press(getByTestId('home-eyewitness-button'));
    expect(getByTestId('eyewitness-step-counter')).toBeTruthy();

    // Answer Q1 via quick chip -> advances to Q2
    await fireEvent.press(getByTestId('eyewitness-chip-0'));
    expect(
      getByText('Which highway or expressway are you on?'),
    ).toBeTruthy();

    // Press header back -> discard dialog intercepts
    await fireEvent.press(getByTestId('header-back-button'));
    expect(getByText('In-progress report')).toBeTruthy();

    // Save draft & exit -> returns home with resume badge
    await fireEvent.press(getByTestId('dialog-save-exit'));
    await waitFor(() => {
      expect(getByText('Emergency?')).toBeTruthy();
    });
    expect(queryByText('Resume draft • 2/12')).toBeTruthy();

    // Re-enter eyewitness -> restores Q2, open Review, and submit
    await fireEvent.press(getByTestId('home-eyewitness-button'));
    expect(
      getByText('Which highway or expressway are you on?'),
    ).toBeTruthy();

    await fireEvent.press(getByTestId('eyewitness-stop-review-btn'));
    expect(getByTestId('eyewitness-review-view')).toBeTruthy();

    await fireEvent.press(getByTestId('eyewitness-submit-final-btn'));
    await waitFor(() => {
      expect(getByTestId('result-heading')).toBeTruthy();
    });
    expect(getByTestId('result-mode-value').props.children).toBe(
      'Eyewitness Report',
    );
  });

  it('commits final Web Speech transcript on Done Listening, preserves it on Next, and ignores stale callbacks', async () => {
    const originalOS = Platform.OS;
    const g = globalThis as unknown as {
      SpeechRecognition?: unknown;
      webkitSpeechRecognition?: unknown;
    };
    const origRec = g.SpeechRecognition;
    const origWebkit = g.webkitSpeechRecognition;

    const instances: {
      onresult: ((e: unknown) => void) | null;
      onerror: ((e: unknown) => void) | null;
      onend: (() => void) | null;
      start: jest.Mock;
      stop: jest.Mock;
      abort: jest.Mock;
    }[] = [];

    try {
      const { getByTestId, getByText } = await renderApp();
      await fireEvent.press(getByTestId('home-eyewitness-button'));

      (Platform as { OS: string }).OS = 'web';
      g.webkitSpeechRecognition = jest.fn(() => {
        const inst = {
          lang: '',
          continuous: false,
          interimResults: false,
          maxAlternatives: 1,
          onresult: null as ((e: unknown) => void) | null,
          onerror: null as ((e: unknown) => void) | null,
          onend: null as (() => void) | null,
          start: jest.fn(),
          stop: jest.fn(() => {
            inst.onend?.();
          }),
          abort: jest.fn(),
        };
        instances.push(inst);
        return inst;
      });

      // Start listening on Q1
      await fireEvent.press(getByTestId('eyewitness-mic-btn'));
      expect(getByText('Done Listening')).toBeTruthy();
      expect(instances).toHaveLength(1);

      // Final transcript arrives -> saved to Q1 without auto-advancing
      await act(async () => {
        instances[0].onresult?.({
          results: {
            length: 1,
            0: { isFinal: true, 0: { transcript: 'Yes I am safe' }, length: 1 },
          },
        });
      });
      expect(useReportingStore.getState().eyewitnessDraft.answers[0]).toBe(
        'Yes I am safe',
      );
      expect(useReportingStore.getState().eyewitnessDraft.currentQuestionIndex).toBe(0);

      // Tap Done Listening -> stops recognition, displays saved answer
      await fireEvent.press(getByTestId('eyewitness-mic-btn'));
      expect(getByText('Tap to Speak')).toBeTruthy();
      expect(getByTestId('eyewitness-transcript-text').props.children).toBe(
        'Yes I am safe',
      );

      // Tap Next -> advances to Q2 while preserving Q1 answer
      await fireEvent.press(getByTestId('eyewitness-next-btn'));
      expect(
        getByText('Which highway or expressway are you on?'),
      ).toBeTruthy();
      expect(useReportingStore.getState().eyewitnessDraft.answers[0]).toBe(
        'Yes I am safe',
      );
      expect(useReportingStore.getState().eyewitnessDraft.currentQuestionIndex).toBe(1);

      // Start listening on Q2, then immediately navigate Next -> stale callback on Q2 must not overwrite Q3
      await fireEvent.press(getByTestId('eyewitness-mic-btn'));
      expect(instances).toHaveLength(2);
      await fireEvent.press(getByTestId('eyewitness-next-btn'));
      expect(useReportingStore.getState().eyewitnessDraft.currentQuestionIndex).toBe(2);

      // Stale onresult / onend from Q2's aborted session must be ignored
      await act(async () => {
        instances[1].onresult?.({
          results: {
            length: 1,
            0: { isFinal: true, 0: { transcript: 'Stale Yamuna Expressway' }, length: 1 },
          },
        });
        instances[1].onend?.();
      });
      expect(useReportingStore.getState().eyewitnessDraft.answers[1]).toBeUndefined();
      expect(useReportingStore.getState().eyewitnessDraft.answers[2]).toBeUndefined();
    } finally {
      (Platform as { OS: string }).OS = originalOS;
      g.SpeechRecognition = origRec;
      g.webkitSpeechRecognition = origWebkit;
    }
  });

  it('recognizes live and final Web Speech in Quick Victim SOS, stops cleanly, and ignores stale callbacks after exit', async () => {
    const originalOS = Platform.OS;
    const g = globalThis as unknown as {
      SpeechRecognition?: unknown;
      webkitSpeechRecognition?: unknown;
    };
    const origRec = g.SpeechRecognition;
    const origWebkit = g.webkitSpeechRecognition;

    const instances: {
      lang: string;
      onresult: ((e: unknown) => void) | null;
      onerror: ((e: unknown) => void) | null;
      onend: (() => void) | null;
      start: jest.Mock;
      stop: jest.Mock;
      abort: jest.Mock;
    }[] = [];

    try {
      const { getByTestId, getByText } = await renderApp();
      await waitFor(() => {
        expect(getByTestId('home-sos-button')).toBeTruthy();
      });
      await fireEvent.press(getByTestId('home-sos-button'));
      await waitFor(() => {
        expect(getByText('Need Immediate Help?')).toBeTruthy();
      });

      (Platform as { OS: string }).OS = 'web';
      g.webkitSpeechRecognition = jest.fn(() => {
        const inst = {
          lang: '',
          continuous: false,
          interimResults: false,
          maxAlternatives: 1,
          onresult: null as ((e: unknown) => void) | null,
          onerror: null as ((e: unknown) => void) | null,
          onend: null as (() => void) | null,
          start: jest.fn(),
          stop: jest.fn(() => {
            inst.onend?.();
          }),
          abort: jest.fn(),
        };
        instances.push(inst);
        return inst;
      });

      await fireEvent.press(getByTestId('sos-mic-btn'));
      expect(getByText('Done Listening')).toBeTruthy();
      expect(instances).toHaveLength(1);
      expect(instances[0].lang).toBe('en-IN');

      // Live interim transcript
      await act(async () => {
        instances[0].onresult?.({
          results: {
            length: 1,
            0: { isFinal: false, 0: { transcript: 'Trapped inside car' }, length: 1 },
          },
        });
      });
      expect(getByTestId('sos-voice-status').props.children).toBe(
        'Trapped inside car',
      );

      // Final transcript saved to sosDraft.voiceTranscript
      await act(async () => {
        instances[0].onresult?.({
          results: {
            length: 1,
            0: { isFinal: true, 0: { transcript: 'Trapped inside car near KM 42' }, length: 1 },
          },
        });
      });
      expect(useReportingStore.getState().sosDraft.voiceTranscript).toBe(
        'Trapped inside car near KM 42',
      );
      expect(getByTestId('sos-voice-note-input').props.value).toBe(
        'Trapped inside car near KM 42',
      );

      // Tap Done Listening -> stops recognition
      await fireEvent.press(getByTestId('sos-mic-btn'));
      expect(instances[0].stop).toHaveBeenCalledTimes(1);

      // Start another session, then discard & exit -> stale callbacks must not update store
      await fireEvent.press(getByTestId('sos-mic-btn'));
      expect(instances).toHaveLength(2);
      (Platform as { OS: string }).OS = originalOS;
      await fireEvent.press(getByTestId('header-back-button'));
      await fireEvent.press(getByTestId('dialog-discard-exit'));
      await waitFor(() => {
        expect(getByText('Emergency?')).toBeTruthy();
      });

      await act(async () => {
        instances[1].onresult?.({
          results: {
            length: 1,
            0: { isFinal: true, 0: { transcript: 'Stale SOS note' }, length: 1 },
          },
        });
        instances[1].onend?.();
      });
      expect(useReportingStore.getState().sosDraft.voiceTranscript).toBe('');
    } finally {
      (Platform as { OS: string }).OS = originalOS;
      g.SpeechRecognition = origRec;
      g.webkitSpeechRecognition = origWebkit;
    }
  });

  it('requires explicit location consent for nearby alerts, supports decline, grant with locationConsent=true, and revoke', async () => {
    const originalFetch = globalThis.fetch;
    process.env.EXPO_PUBLIC_API_BASE_URL = 'https://naitra-api.example.org';

    (Location.getForegroundPermissionsAsync as jest.Mock).mockResolvedValue({
      status: 'granted',
      canAskAgain: true,
      granted: true,
    });
    (Location.hasServicesEnabledAsync as jest.Mock).mockResolvedValue(true);
    (Location.getCurrentPositionAsync as jest.Mock).mockResolvedValue({
      coords: { latitude: 28.636, longitude: 77.2, accuracy: 12 },
      timestamp: Date.now(),
    });

    const fetchMock = jest.fn(async (url: string) => {
      if (url.includes('/incidents')) {
        return {
          ok: true,
          status: 200,
          text: async () =>
            JSON.stringify([
              { incidentId: 'INC-CONSENT-1', severity: 'HIGH', verified: true },
            ]),
        };
      }
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ ok: true }),
      };
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    try {
      const { getByTestId, queryByTestId } = await renderApp();
      await waitFor(() => {
        expect(getByTestId('home-location-consent-prompt')).toBeTruthy();
      });

      // Consent defaults to false -> never calls /incidents automatically
      expect(
        fetchMock.mock.calls.some((c) => String(c[0]).includes('/incidents')),
      ).toBe(false);

      // Decline -> stays off, shows clear opt-in message, no /incidents call
      await fireEvent.press(getByTestId('home-location-consent-decline-btn'));
      expect(useReportingStore.getState().nearbyLocationConsent).toBe(false);
      expect(getByTestId('home-location-consent-msg').props.children).toContain(
        'Location sharing for nearby alerts is off',
      );
      expect(
        fetchMock.mock.calls.some((c) => String(c[0]).includes('/incidents')),
      ).toBe(false);

      // Grant -> persists consent, requests /incidents with locationConsent=true, renders alert
      await fireEvent.press(getByTestId('home-location-consent-grant-btn'));
      await waitFor(() => {
        expect(getByTestId('nearby-incident-INC-CONSENT-1')).toBeTruthy();
      });
      expect(useReportingStore.getState().nearbyLocationConsent).toBe(true);
      const incidentCalls = fetchMock.mock.calls
        .map((c) => String(c[0]))
        .filter((u) => u.includes('/incidents'));
      expect(incidentCalls.length).toBeGreaterThanOrEqual(1);
      expect(incidentCalls[0]).toContain('locationConsent=true');

      // Revoke -> clears incidents, resets consent, and stops requesting /incidents
      const callsBeforeRevoke = incidentCalls.length;
      await fireEvent.press(getByTestId('home-location-consent-revoke-btn'));
      expect(useReportingStore.getState().nearbyLocationConsent).toBe(false);
      expect(queryByTestId('nearby-incident-INC-CONSENT-1')).toBeNull();
      expect(getByTestId('home-location-consent-prompt')).toBeTruthy();
      const callsAfterRevoke = fetchMock.mock.calls
        .map((c) => String(c[0]))
        .filter((u) => u.includes('/incidents')).length;
      expect(callsAfterRevoke).toBe(callsBeforeRevoke);
    } finally {
      globalThis.fetch = originalFetch;
      delete process.env.EXPO_PUBLIC_API_BASE_URL;
    }
  });
});
