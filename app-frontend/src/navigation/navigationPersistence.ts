import AsyncStorage from '@react-native-async-storage/async-storage';
import type { InitialState } from '@react-navigation/native';

import { PRIMARY_ROUTE_NAMES, type PrimaryRouteName } from '../types/navigation';

export const NAVIGATION_STATE_STORAGE_KEY = 'naitra-navigation-state-v1';

const VALID_ROUTE_SET = new Set<string>(PRIMARY_ROUTE_NAMES);

export function isValidNavigationState(
  candidate: unknown,
): candidate is InitialState {
  if (!candidate || typeof candidate !== 'object') {
    return false;
  }

  const state = candidate as { routes?: unknown; index?: unknown };
  if (!Array.isArray(state.routes) || state.routes.length === 0) {
    return false;
  }

  if (
    typeof state.index !== 'number' ||
    state.index < 0 ||
    state.index >= state.routes.length
  ) {
    return false;
  }

  return state.routes.every((route) => {
    if (!route || typeof route !== 'object') {
      return false;
    }
    const r = route as { name?: unknown; params?: unknown };
    if (typeof r.name !== 'string' || !VALID_ROUTE_SET.has(r.name)) {
      return false;
    }
    if ((r.name as PrimaryRouteName) === 'SubmissionResult') {
      const params = r.params as { snapshot?: unknown } | undefined;
      return Boolean(params && typeof params.snapshot === 'object');
    }
    return true;
  });
}

export async function loadPersistedNavigationState(): Promise<
  InitialState | undefined
> {
  try {
    const raw = await AsyncStorage.getItem(NAVIGATION_STATE_STORAGE_KEY);
    if (!raw) {
      return undefined;
    }
    const parsed: unknown = JSON.parse(raw);
    return isValidNavigationState(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

export async function savePersistedNavigationState(
  state: unknown,
): Promise<void> {
  if (!isValidNavigationState(state)) {
    return;
  }
  try {
    await AsyncStorage.setItem(
      NAVIGATION_STATE_STORAGE_KEY,
      JSON.stringify(state),
    );
  } catch {
    // Persistence failure must never block emergency navigation
  }
}

export async function clearPersistedNavigationState(): Promise<void> {
  try {
    await AsyncStorage.removeItem(NAVIGATION_STATE_STORAGE_KEY);
  } catch {
    // Ignore storage cleanup errors
  }
}
