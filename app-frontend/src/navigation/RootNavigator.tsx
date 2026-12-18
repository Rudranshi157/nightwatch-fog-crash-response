import {
  DefaultTheme,
  NavigationContainer,
  type InitialState,
  type Theme,
} from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import React from 'react';

import { DetailedEyewitnessReportingScreen } from '../features/eyewitness-report/DetailedEyewitnessReportingScreen';
import { EmergencyHomeScreen } from '../features/home/EmergencyHomeScreen';
import { SubmissionResultScreen } from '../features/submission-result/SubmissionResultScreen';
import { QuickVictimSOSScreen } from '../features/victim-sos/QuickVictimSOSScreen';
import { colors } from '../theme';
import type { RootStackParamList } from '../types/navigation';
import { savePersistedNavigationState } from './navigationPersistence';

const Stack = createNativeStackNavigator<RootStackParamList>();

const NAITRA_NAV_THEME: Theme = {
  ...DefaultTheme,
  dark: false,
  colors: {
    ...DefaultTheme.colors,
    primary: colors.primary,
    background: colors.surface,
    card: colors.surfaceContainerLow,
    text: colors.onSurface,
    border: colors.outlineVariant,
    notification: colors.emergency,
  },
};

export interface RootNavigatorProps {
  initialState?: InitialState;
}

export const RootNavigator: React.FC<RootNavigatorProps> = ({
  initialState,
}) => (
  <NavigationContainer
    theme={NAITRA_NAV_THEME}
    initialState={initialState}
    onStateChange={(state) => {
      void savePersistedNavigationState(state);
    }}
  >
    <Stack.Navigator
      initialRouteName="EmergencyHome"
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.surface },
        animation: 'slide_from_right',
      }}
    >
      <Stack.Screen name="EmergencyHome" component={EmergencyHomeScreen} />
      <Stack.Screen
        name="DetailedEyewitnessReporting"
        component={DetailedEyewitnessReportingScreen}
      />
      <Stack.Screen name="QuickVictimSOS" component={QuickVictimSOSScreen} />
      <Stack.Screen
        name="SubmissionResult"
        component={SubmissionResultScreen}
        options={{ gestureEnabled: false }}
      />
    </Stack.Navigator>
  </NavigationContainer>
);
