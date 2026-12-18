import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  clearPersistedNavigationState,
  isValidNavigationState,
  loadPersistedNavigationState,
  savePersistedNavigationState,
} from '../src/navigation/navigationPersistence';

describe('FR-02 Navigation State Persistence', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  it('accepts valid 4-screen navigation state and rejects unknown routes', () => {
    expect(
      isValidNavigationState({
        index: 1,
        routes: [
          { name: 'EmergencyHome' },
          { name: 'DetailedEyewitnessReporting' },
        ],
      }),
    ).toBe(true);

    expect(
      isValidNavigationState({
        index: 0,
        routes: [{ name: 'OperatorDashboard' }],
      }),
    ).toBe(false);

    expect(
      isValidNavigationState({
        index: 0,
        routes: [{ name: 'SubmissionResult' }],
      }),
    ).toBe(false);
  });

  it('persists and restores navigation state across process recreation', async () => {
    const state = {
      index: 1,
      routes: [{ name: 'EmergencyHome' }, { name: 'QuickVictimSOS' }],
    };

    await savePersistedNavigationState(state);
    const restored = await loadPersistedNavigationState();
    expect(restored).toEqual(state);

    await clearPersistedNavigationState();
    expect(await loadPersistedNavigationState()).toBeUndefined();
  });
});
