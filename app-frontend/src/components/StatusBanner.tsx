import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import { colors, radii, spacing } from '../theme';
import type { LanguageCode } from '../types/reporting';
import { ActionButton } from './ActionButton';
import { NaitraText } from './NaitraText';

export interface StatusBannerProps {
  title: string;
  subtitle?: string;
  tone?: 'warning' | 'info' | 'emergency';
  iconName?: keyof typeof MaterialIcons.glyphMap;
  actionLabel?: string;
  onActionPress?: () => void;
  lang?: LanguageCode;
  testID?: string;
}

const BANNER_TONES = {
  warning: {
    bg: colors.warningContainer,
    fg: colors.onWarningContainer,
    border: colors.warning,
  },
  info: {
    bg: colors.primaryContainer,
    fg: colors.onPrimaryContainer,
    border: colors.primary,
  },
  emergency: {
    bg: colors.emergencyContainer,
    fg: colors.onEmergencyContainer,
    border: colors.emergency,
  },
} as const;

export const StatusBanner: React.FC<StatusBannerProps> = ({
  title,
  subtitle,
  tone = 'warning',
  iconName = 'cloud-off',
  actionLabel,
  onActionPress,
  lang = 'en',
  testID,
}) => {
  const palette = BANNER_TONES[tone];

  return (
    <View
      testID={testID}
      accessibilityRole="alert"
      style={[
        styles.banner,
        {
          backgroundColor: palette.bg,
          borderColor: palette.border,
        },
      ]}
    >
      <View style={styles.leftRow}>
        <MaterialIcons
          name={iconName}
          size={20}
          color={palette.fg}
          style={styles.icon}
        />
        <View style={styles.textCol}>
          <NaitraText variant="titleMd" color={palette.fg} lang={lang}>
            {title}
          </NaitraText>
          {subtitle ? (
            <NaitraText variant="monoSm" color={palette.fg} lang={lang} tabularNums>
              {subtitle}
            </NaitraText>
          ) : null}
        </View>
      </View>

      {actionLabel && onActionPress ? (
        <ActionButton
          label={actionLabel}
          onPress={onActionPress}
          variant={tone === 'warning' ? 'warning' : 'primary'}
          compact
          lang={lang}
          testID={testID ? `${testID}-action` : undefined}
        />
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  banner: {
    borderRadius: radii.xl,
    borderWidth: 1,
    padding: spacing.gutterLg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.gutterMd,
  },
  leftRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.gutterMd,
  },
  icon: {
    marginTop: 2,
  },
  textCol: {
    flex: 1,
    gap: spacing.gutterXs,
  },
});
