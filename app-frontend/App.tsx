import {
  Inter_400Regular,
  Inter_600SemiBold,
  Inter_700Bold,
} from '@expo-google-fonts/inter';
import {
  JetBrainsMono_500Medium,
  JetBrainsMono_600SemiBold,
} from '@expo-google-fonts/jetbrains-mono';
import {
  NotoSansDevanagari_400Regular,
  NotoSansDevanagari_600SemiBold,
  NotoSansDevanagari_700Bold,
} from '@expo-google-fonts/noto-sans-devanagari';
import {
  Outfit_600SemiBold,
  Outfit_700Bold,
} from '@expo-google-fonts/outfit';
import type { InitialState } from '@react-navigation/native';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { loadPersistedNavigationState } from './src/navigation/navigationPersistence';
import { RootNavigator } from './src/navigation/RootNavigator';
import { startNetworkMonitoring } from './src/services/network/networkMonitor';
import {
  configureForegroundNotificationHandler,
  subscribeFcmLifecycle,
  syncFcmRegistration,
} from './src/services/notifications/fcmService';
import { useReportingStore } from './src/store/useReportingStore';
import { useTransientUiStore } from './src/store/useTransientUiStore';
import { colors } from './src/theme';

configureForegroundNotificationHandler();

export default function App() {
  const [fontsLoaded, fontError] = useFonts({
    Outfit_600SemiBold,
    Outfit_700Bold,
    Inter_400Regular,
    Inter_600SemiBold,
    Inter_700Bold,
    JetBrainsMono_500Medium,
    JetBrainsMono_600SemiBold,
    NotoSansDevanagari_400Regular,
    NotoSansDevanagari_600SemiBold,
    NotoSansDevanagari_700Bold,
  });

  const [storeHydrated, setStoreHydrated] = useState(() =>
    useReportingStore.persist.hasHydrated(),
  );
  const [navReady, setNavReady] = useState(false);
  const [fontGateReleased, setFontGateReleased] = useState(false);
  const [initialNavState, setInitialNavState] = useState<
    InitialState | undefined
  >(undefined);

  useEffect(() => {
    const unsubscribe = useReportingStore.persist.onFinishHydration(() => {
      setStoreHydrated(true);
    });
    if (useReportingStore.persist.hasHydrated()) {
      setStoreHydrated(true);
    }

    const safetyTimer = setTimeout(() => {
      setStoreHydrated(true);
      setFontGateReleased(true);
    }, 1500);

    return () => {
      unsubscribe();
      clearTimeout(safetyTimer);
    };
  }, []);

  useEffect(() => {
    let active = true;
    loadPersistedNavigationState()
      .then((state) => {
        if (active) {
          setInitialNavState(state);
        }
      })
      .finally(() => {
        if (active) {
          setNavReady(true);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const stopNetwork = startNetworkMonitoring();
    const stopFcm = subscribeFcmLifecycle({
      onIncidentTap: (incidentId) => {
        useTransientUiStore
          .getState()
          .setPendingNotificationIncidentId(incidentId);
      },
    });

    void syncFcmRegistration({ promptPermission: false });

    return () => {
      stopNetwork();
      stopFcm();
    };
  }, []);

  const isBootReady =
    navReady &&
    storeHydrated &&
    (fontsLoaded || Boolean(fontError) || fontGateReleased);

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      {isBootReady ? (
        <RootNavigator initialState={initialNavState} />
      ) : (
        <View style={styles.bootContainer}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      )}
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  bootContainer: {
    flex: 1,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
