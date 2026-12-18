import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import * as Location from 'expo-location';
import React from 'react';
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
});
