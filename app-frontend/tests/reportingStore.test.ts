import {
  hasEyewitnessDraftProgress,
  hasSosDraftProgress,
  useReportingStore,
} from '../src/store/useReportingStore';
import { useTransientUiStore } from '../src/store/useTransientUiStore';

describe('FR-02 Reporting State vs Transient UI State', () => {
  beforeEach(() => {
    useReportingStore.getState().discardEyewitnessDraft();
    useReportingStore.getState().discardSosDraft();
    useReportingStore.getState().setLanguage('en');
    useReportingStore.getState().setLastSubmission(null);
    useTransientUiStore.getState().resetTransientCapture();
    useTransientUiStore.getState().setGpsState('ready');
    useTransientUiStore.getState().setConnectivityState('online');
  });

  it('preserves eyewitness draft answers and step index independently from transient mic state', () => {
    const reporting = useReportingStore.getState();
    expect(hasEyewitnessDraftProgress(reporting.eyewitnessDraft)).toBe(false);

    useTransientUiStore.getState().setEyewitnessListening(true);
    reporting.setEyewitnessAnswer(0, 'Yes, I am safe');
    reporting.setEyewitnessQuestionIndex(1);

    const updatedReporting = useReportingStore.getState();
    expect(hasEyewitnessDraftProgress(updatedReporting.eyewitnessDraft)).toBe(true);
    expect(updatedReporting.eyewitnessDraft.answers[0]).toBe('Yes, I am safe');
    expect(updatedReporting.eyewitnessDraft.currentQuestionIndex).toBe(1);

    // Resetting transient UI state must not erase reporting draft answers
    useTransientUiStore.getState().resetTransientCapture();
    expect(useTransientUiStore.getState().isEyewitnessListening).toBe(false);
    expect(useReportingStore.getState().eyewitnessDraft.answers[0]).toBe(
      'Yes, I am safe',
    );
  });

  it('tracks SOS optional draft progress and supports clean discard', () => {
    const reporting = useReportingStore.getState();
    expect(hasSosDraftProgress(reporting.sosDraft)).toBe(false);

    reporting.toggleSosManualLocation('KM 142');
    reporting.toggleSosOptionalAnswer('injuredAnswer', 'Yes');

    expect(hasSosDraftProgress(useReportingStore.getState().sosDraft)).toBe(true);
    expect(useReportingStore.getState().sosDraft.selectedManualLocation).toBe('KM 142');

    reporting.discardSosDraft();
    expect(hasSosDraftProgress(useReportingStore.getState().sosDraft)).toBe(false);
  });
});
