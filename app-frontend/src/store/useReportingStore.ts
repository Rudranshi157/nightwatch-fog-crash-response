import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { EYEWITNESS_QUESTIONS } from '../constants/eyewitnessQuestions';
import type {
  BinaryAnswer,
  EyewitnessDraftState,
  LanguageCode,
  SosDraftState,
  SubmissionSnapshot,
} from '../types/reporting';

export const REPORTING_STORAGE_KEY = 'naitra-reporting-state-v1';

const createEmptyEyewitnessDraft = (): EyewitnessDraftState => ({
  currentQuestionIndex: 0,
  answers: {},
  isReviewOpen: false,
  updatedAt: null,
});

const createEmptySosDraft = (): SosDraftState => ({
  selectedManualLocation: '',
  customLocationText: '',
  trappedAnswer: undefined,
  injuredAnswer: undefined,
  hasVoiceNote: false,
  voiceTranscript: '',
  updatedAt: null,
});

export const hasEyewitnessDraftProgress = (draft: EyewitnessDraftState): boolean =>
  Object.keys(draft.answers).length > 0 ||
  draft.currentQuestionIndex > 0 ||
  draft.isReviewOpen;

export const hasSosDraftProgress = (draft: SosDraftState): boolean =>
  draft.selectedManualLocation.length > 0 ||
  draft.customLocationText.trim().length > 0 ||
  draft.trappedAnswer !== undefined ||
  draft.injuredAnswer !== undefined ||
  draft.hasVoiceNote ||
  draft.voiceTranscript.trim().length > 0;

export interface ReportingStoreState {
  language: LanguageCode;
  nearbyLocationConsent: boolean;
  eyewitnessDraft: EyewitnessDraftState;
  sosDraft: SosDraftState;
  lastSubmission: SubmissionSnapshot | null;
  hasHydrated: boolean;

  setHasHydrated: (hydrated: boolean) => void;
  setLanguage: (lang: LanguageCode) => void;
  toggleLanguage: () => void;
  setNearbyLocationConsent: (consent: boolean) => void;

  // Eyewitness draft actions
  setEyewitnessQuestionIndex: (index: number) => void;
  setEyewitnessAnswer: (index: number, answer: string) => void;
  setEyewitnessReviewOpen: (open: boolean) => void;
  discardEyewitnessDraft: () => void;

  // Quick SOS optional draft actions
  toggleSosManualLocation: (locationLabel: string) => void;
  setSosCustomLocationText: (text: string) => void;
  toggleSosOptionalAnswer: (
    field: 'trappedAnswer' | 'injuredAnswer',
    value: BinaryAnswer,
  ) => void;
  setSosVoiceNote: (hasVoiceNote: boolean) => void;
  setSosVoiceTranscript: (text: string) => void;
  discardSosDraft: () => void;

  // Submission handoff
  setLastSubmission: (snapshot: SubmissionSnapshot | null) => void;
}

const clampQuestionIndex = (index: number): number =>
  Math.max(0, Math.min(index, EYEWITNESS_QUESTIONS.length - 1));

export const useReportingStore = create<ReportingStoreState>()(
  persist(
    (set) => ({
      language: 'en',
      nearbyLocationConsent: false,
      eyewitnessDraft: createEmptyEyewitnessDraft(),
      sosDraft: createEmptySosDraft(),
      lastSubmission: null,
      hasHydrated: false,

      setHasHydrated: (hasHydrated) => set({ hasHydrated }),

      setLanguage: (language) => set({ language }),

      toggleLanguage: () =>
        set((state) => ({
          language: state.language === 'en' ? 'hi' : 'en',
        })),

      setNearbyLocationConsent: (nearbyLocationConsent) =>
        set({ nearbyLocationConsent }),

      setEyewitnessQuestionIndex: (index) =>
        set((state) => ({
          eyewitnessDraft: {
            ...state.eyewitnessDraft,
            currentQuestionIndex: clampQuestionIndex(index),
            updatedAt: new Date().toISOString(),
          },
        })),

      setEyewitnessAnswer: (index, answer) =>
        set((state) => ({
          eyewitnessDraft: {
            ...state.eyewitnessDraft,
            answers: {
              ...state.eyewitnessDraft.answers,
              [clampQuestionIndex(index)]: answer,
            },
            updatedAt: new Date().toISOString(),
          },
        })),

      setEyewitnessReviewOpen: (isReviewOpen) =>
        set((state) => ({
          eyewitnessDraft: {
            ...state.eyewitnessDraft,
            isReviewOpen,
            updatedAt: new Date().toISOString(),
          },
        })),

      discardEyewitnessDraft: () =>
        set({
          eyewitnessDraft: createEmptyEyewitnessDraft(),
        }),

      toggleSosManualLocation: (locationLabel) =>
        set((state) => ({
          sosDraft: {
            ...state.sosDraft,
            selectedManualLocation:
              state.sosDraft.selectedManualLocation === locationLabel
                ? ''
                : locationLabel,
            updatedAt: new Date().toISOString(),
          },
        })),

      setSosCustomLocationText: (customLocationText) =>
        set((state) => ({
          sosDraft: {
            ...state.sosDraft,
            customLocationText,
            updatedAt: new Date().toISOString(),
          },
        })),

      toggleSosOptionalAnswer: (field, value) =>
        set((state) => ({
          sosDraft: {
            ...state.sosDraft,
            [field]: state.sosDraft[field] === value ? undefined : value,
            updatedAt: new Date().toISOString(),
          },
        })),

      setSosVoiceNote: (hasVoiceNote) =>
        set((state) => ({
          sosDraft: {
            ...state.sosDraft,
            hasVoiceNote,
            updatedAt: new Date().toISOString(),
          },
        })),

      setSosVoiceTranscript: (voiceTranscript) =>
        set((state) => ({
          sosDraft: {
            ...state.sosDraft,
            voiceTranscript,
            hasVoiceNote: voiceTranscript.trim().length > 0 || state.sosDraft.hasVoiceNote,
            updatedAt: new Date().toISOString(),
          },
        })),

      discardSosDraft: () =>
        set({
          sosDraft: createEmptySosDraft(),
        }),

      setLastSubmission: (lastSubmission) => set({ lastSubmission }),
    }),
    {
      name: REPORTING_STORAGE_KEY,
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({
        language: state.language,
        nearbyLocationConsent: state.nearbyLocationConsent,
        eyewitnessDraft: state.eyewitnessDraft,
        sosDraft: state.sosDraft,
        lastSubmission: state.lastSubmission,
      }),
      onRehydrateStorage: () => (state) => {
        state?.setHasHydrated(true);
      },
    },
  ),
);
