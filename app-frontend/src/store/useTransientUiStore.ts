import { create } from 'zustand';

import type { ForegroundLocationReading } from '../services/location/foregroundLocation';
import type { ConnectivityState, GpsPermissionState } from '../types/reporting';

/**
 * Ephemeral UI-only state kept strictly separate from persisted reporting domain state.
 * Never persisted across process death.
 */
export interface TransientUiState {
  gpsState: GpsPermissionState;
  locationReading: ForegroundLocationReading | null;
  connectivityState: ConnectivityState;
  isEyewitnessListening: boolean;
  isSosMicRecording: boolean;
  isSubmitting: boolean;
  pendingNotificationIncidentId: string | null;

  toggleGpsState: () => void;
  setGpsState: (gpsState: GpsPermissionState) => void;
  setLocationReading: (reading: ForegroundLocationReading | null) => void;
  toggleConnectivityState: () => void;
  setConnectivityState: (connectivityState: ConnectivityState) => void;
  setEyewitnessListening: (listening: boolean) => void;
  setSosMicRecording: (recording: boolean) => void;
  setIsSubmitting: (submitting: boolean) => void;
  setPendingNotificationIncidentId: (id: string | null) => void;
  resetTransientCapture: () => void;
}

export const useTransientUiStore = create<TransientUiState>((set) => ({
  gpsState: 'ready',
  locationReading: null,
  connectivityState: 'online',
  isEyewitnessListening: false,
  isSosMicRecording: false,
  isSubmitting: false,
  pendingNotificationIncidentId: null,

  toggleGpsState: () =>
    set((state) => ({
      gpsState: state.gpsState === 'ready' ? 'denied' : 'ready',
    })),

  setGpsState: (gpsState) => set({ gpsState }),

  setLocationReading: (locationReading) =>
    set({
      locationReading,
      gpsState: locationReading?.status === 'ready' ? 'ready' : 'denied',
    }),

  toggleConnectivityState: () =>
    set((state) => ({
      connectivityState:
        state.connectivityState === 'online' ? 'offline' : 'online',
    })),

  setConnectivityState: (connectivityState) => set({ connectivityState }),

  setEyewitnessListening: (isEyewitnessListening) =>
    set({ isEyewitnessListening }),

  setSosMicRecording: (isSosMicRecording) => set({ isSosMicRecording }),

  setIsSubmitting: (isSubmitting) => set({ isSubmitting }),

  setPendingNotificationIncidentId: (pendingNotificationIncidentId) =>
    set({ pendingNotificationIncidentId }),

  resetTransientCapture: () =>
    set({
      isEyewitnessListening: false,
      isSosMicRecording: false,
      isSubmitting: false,
    }),
}));
