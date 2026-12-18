import * as Network from 'expo-network';

import { useTransientUiStore } from '../../store/useTransientUiStore';
import { flushPendingSubmissions } from '../storage/submissionQueue';

export function startNetworkMonitoring(): () => void {
  let active = true;

  const handleNetworkState = (state: Network.NetworkState) => {
    if (!active) {
      return;
    }
    const isOnline =
      state.isConnected !== false && state.isInternetReachable !== false;
    useTransientUiStore
      .getState()
      .setConnectivityState(isOnline ? 'online' : 'offline');

    if (isOnline) {
      void flushPendingSubmissions({ forceOffline: false });
    }
  };

  void Network.getNetworkStateAsync()
    .then(handleNetworkState)
    .catch(() => {
      // Keep default online assumption if network API fails
    });

  const subscription = Network.addNetworkStateListener(handleNetworkState);

  return () => {
    active = false;
    subscription.remove();
  };
}
