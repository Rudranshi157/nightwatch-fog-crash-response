import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { colors, radii, spacing, touchTargets } from '../theme';
import type { LanguageCode } from '../types/reporting';
import { NaitraText } from './NaitraText';

export type StatusChipTone = 'success' | 'warning' | 'primary' | 'neutral' | 'emergency';

export interface StatusChipProps {
  label: string;
  tone?: StatusChipTone;
  iconName?: keyof typeof MaterialIcons.glyphMap;
  onPress?: () => void;
  accessibilityLabel?: string;
  pill?: boolean;
  mono?: boolean;
  uppercase?: boolean;
  lang?: LanguageCode;
  testID?: string;
}

const TONE_MAP: Record<
  StatusChipTone,
  { bg: string; fg: string; border: string }
> = {
  success: {
    bg: colors.successContainer,
    fg: colors.onSuccessContainer,
    border: colors.success,
  },
  warning: {
    bg: colors.warningContainer,
    fg: colors.onWarningContainer,
    border: colors.warning,
  },
  primary: {
    bg: colors.primaryContainer,
    fg: colors.onPrimaryContainer,
    border: colors.primary,
  },
  neutral: {
    bg: colors.surfaceContainer,
    fg: colors.onSurfaceVariant,
    border: colors.outlineVariant,
  },
  emergency: {
    bg: colors.emergencyContainer,
    fg: colors.onEmergencyContainer,
    border: colors.emergency,
  },
};

export const StatusChip: React.FC<StatusChipProps> = ({
  label,
  tone = 'neutral',
  iconName,
  onPress,
  accessibilityLabel,
  pill = true,
  mono = true,
  uppercase = false,
  lang = 'en',
  testID,
}) => {
  const palette = TONE_MAP[tone];
  const content = (
    <View
      style={[
        styles.base,
        {
          backgroundColor: palette.bg,
          borderColor: palette.border,
          borderRadius: pill ? radii.full : radii.md,
        },
      ]}
    >
      {iconName ? (
        <MaterialIcons name={iconName} size={15} color={palette.fg} />
      ) : null}
      <NaitraText
        variant={mono ? 'monoSm' : 'labelSm'}
        color={palette.fg}
        lang={lang}
        style={uppercase ? styles.uppercase : undefined}
      >
        {label}
      </NaitraText>
    </View>
  );

  if (onPress) {
    return (
      <Pressable
        testID={testID}
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? label}
        style={({ pressed }) => pressed && styles.pressed}
      >
        {content}
      </Pressable>
    );
  }

  return (
    <View testID={testID} accessibilityLabel={accessibilityLabel ?? label}>
      {content}
    </View>
  );
};

const styles = StyleSheet.create({
  base: {
    minHeight: touchTargets.chipCompact,
    paddingHorizontal: spacing.gutterSm,
    paddingVertical: spacing.gutterXs,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.gutterXs,
  },
  uppercase: {
    textTransform: 'uppercase',
  },
  pressed: {
    opacity: 0.85,
  },
});
