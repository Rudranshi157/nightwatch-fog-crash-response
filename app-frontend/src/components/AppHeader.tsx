import React from 'react';
import { StyleSheet, View } from 'react-native';

import { colors, radii, spacing } from '../theme';
import type { ConnectivityState, GpsPermissionState, LanguageCode } from '../types/reporting';
import { ActionButton } from './ActionButton';
import { LanguageSelector } from './LanguageSelector';
import { NaitraLogo } from './NaitraLogo';
import { NaitraText } from './NaitraText';
import { StatusChip } from './StatusChip';

export interface AppHeaderProps {
  variant: 'home' | 'tactical' | 'result';
  language: LanguageCode;
  onSelectLanguage?: (lang: LanguageCode) => void;
  onToggleLanguage?: () => void;
  onBackPress?: () => void;
  backAccessibilityLabel?: string;
  gpsState?: GpsPermissionState;
  gpsLabel?: string;
  onToggleGps?: () => void;
  connectivityState?: ConnectivityState;
  connectivityLabel?: string;
  onToggleConnectivity?: () => void;
  brandTitle?: string;
  brandSubtitle?: string;
  compactLangLabel?: string;
}

export const AppHeader: React.FC<AppHeaderProps> = ({
  variant,
  language,
  onSelectLanguage,
  onToggleLanguage,
  onBackPress,
  backAccessibilityLabel = 'Back to Emergency Home',
  gpsState,
  gpsLabel,
  onToggleGps,
  connectivityState = 'online',
  connectivityLabel,
  onToggleConnectivity,
  brandTitle = 'NAITRA',
  brandSubtitle = 'HIGHWAY SOS',
  compactLangLabel,
}) => {
  if (variant === 'home') {
    return (
      <View style={styles.homeHeader}>
        <View style={styles.brandGroup}>
          <NaitraLogo />
          <View style={styles.brandTextCol}>
            <NaitraText variant="titleMd" color={colors.onSurface}>
              {brandTitle}
            </NaitraText>
            <NaitraText variant="monoSm" color={colors.onSurfaceVariant}>
              {brandSubtitle}
            </NaitraText>
          </View>
        </View>

        <LanguageSelector
          variant="segmented"
          language={language}
          onSelectLanguage={onSelectLanguage}
        />
      </View>
    );
  }

  return (
    <View
      style={[
        styles.tacticalHeader,
        variant === 'tactical' && styles.tacticalBorder,
      ]}
    >
      <View style={styles.leftGroup}>
        {onBackPress ? (
          <ActionButton
            variant="icon"
            iconName="arrow-back"
            onPress={onBackPress}
            accessibilityLabel={backAccessibilityLabel}
            testID="header-back-button"
          />
        ) : null}
        <NaitraText variant="titleMd" color={colors.onSurface}>
          {brandTitle}
        </NaitraText>
      </View>

      <View style={styles.rightChips}>
        {gpsState && gpsLabel ? (
          <StatusChip
            testID="header-gps-chip"
            label={gpsLabel}
            tone={gpsState === 'ready' ? 'success' : 'warning'}
            iconName={gpsState === 'ready' ? 'my-location' : 'location-off'}
            onPress={onToggleGps}
            lang={language}
          />
        ) : null}

        {connectivityLabel ? (
          <StatusChip
            testID="header-net-chip"
            label={connectivityLabel}
            tone={connectivityState === 'offline' ? 'warning' : 'neutral'}
            iconName={connectivityState === 'offline' ? 'cloud-off' : 'wifi'}
            onPress={onToggleConnectivity}
            pill={variant === 'result'}
            lang={language}
          />
        ) : null}

        <LanguageSelector
          variant="compact"
          language={language}
          onToggleLanguage={onToggleLanguage}
          compactLabel={compactLangLabel}
        />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  homeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.gutterSm,
    paddingHorizontal: spacing.gutterMd,
    paddingVertical: spacing.gutterSm,
    borderRadius: radii.xl,
    backgroundColor: colors.surfaceContainerLow,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    shadowColor: colors.onSurface,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 1,
  },
  brandGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.gutterSm,
  },
  brandTextCol: {
    gap: 2,
  },
  tacticalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.gutterSm,
  },
  tacticalBorder: {
    paddingBottom: spacing.gutterSm,
    borderBottomWidth: 1,
    borderBottomColor: colors.outlineVariant,
  },
  leftGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.gutterSm,
  },
  rightChips: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
    gap: spacing.gutterXs,
    flexShrink: 1,
  },
});
