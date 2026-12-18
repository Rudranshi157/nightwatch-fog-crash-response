import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import React from 'react';
import { Pressable, StyleSheet, View, type ViewStyle } from 'react-native';

import { colors, radii, spacing, touchTargets } from '../theme';
import type { LanguageCode } from '../types/reporting';
import { NaitraText } from './NaitraText';

export type ActionButtonVariant =
  | 'primary'
  | 'destructive'
  | 'secondary'
  | 'warning'
  | 'icon';

export interface ActionButtonProps {
  label?: string;
  onPress: () => void;
  variant?: ActionButtonVariant;
  iconName?: keyof typeof MaterialIcons.glyphMap;
  disabled?: boolean;
  compact?: boolean;
  fullWidth?: boolean;
  lang?: LanguageCode;
  accessibilityLabel?: string;
  style?: ViewStyle;
  testID?: string;
}

export const ActionButton: React.FC<ActionButtonProps> = ({
  label,
  onPress,
  variant = 'primary',
  iconName,
  disabled = false,
  compact = false,
  fullWidth = false,
  lang = 'en',
  accessibilityLabel,
  style,
  testID,
}) => {
  if (variant === 'icon') {
    return (
      <Pressable
        testID={testID}
        onPress={onPress}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? label ?? 'Action'}
        accessibilityState={{ disabled }}
        style={({ pressed }) => [
          styles.iconButton,
          disabled && styles.disabled,
          pressed && !disabled && styles.pressedScale,
          style,
        ]}
      >
        {iconName ? (
          <MaterialIcons name={iconName} size={22} color={colors.onSurface} />
        ) : null}
      </Pressable>
    );
  }

  const variantStyles = {
    primary: {
      bg: colors.primary,
      fg: colors.onPrimary,
      border: colors.primaryContainer,
    },
    destructive: {
      bg: colors.emergency,
      fg: colors.onEmergency,
      border: colors.emergencyContainer,
    },
    secondary: {
      bg: colors.surfaceContainerLow,
      fg: colors.onSurface,
      border: colors.outlineVariant,
    },
    warning: {
      bg: colors.warning,
      fg: colors.onWarning,
      border: colors.warning,
    },
  }[variant];

  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        styles.buttonBase,
        compact ? styles.buttonCompact : styles.buttonStandard,
        fullWidth && styles.fullWidth,
        {
          backgroundColor: variantStyles.bg,
          borderColor: variantStyles.border,
        },
        disabled && styles.disabled,
        pressed && !disabled && styles.pressedScale,
        style,
      ]}
    >
      {iconName ? (
        <MaterialIcons
          name={iconName}
          size={compact ? 18 : 22}
          color={variantStyles.fg}
        />
      ) : null}
      {label ? (
        <NaitraText
          variant={compact ? 'labelSm' : 'labelLg'}
          color={variantStyles.fg}
          lang={lang}
          numberOfLines={2}
          style={styles.buttonText}
        >
          {label}
        </NaitraText>
      ) : null}
    </Pressable>
  );
};

export interface HeroActionCardProps {
  title: string;
  subtitle: string;
  badgeText?: string;
  variant: 'emergency' | 'primary';
  iconName: keyof typeof MaterialIcons.glyphMap;
  onPress: () => void;
  lang?: LanguageCode;
  testID?: string;
}

export const HeroActionCard: React.FC<HeroActionCardProps> = ({
  title,
  subtitle,
  badgeText,
  variant,
  iconName,
  onPress,
  lang = 'en',
  testID,
}) => {
  const isEmergency = variant === 'emergency';
  const bg = isEmergency ? colors.emergency : colors.primary;
  const fg = isEmergency ? colors.onEmergency : colors.onPrimary;
  const border = isEmergency ? colors.emergency : colors.primary;
  const iconBoxBg = colors.heroIconOverlay;
  const iconBoxFg = fg;
  const iconBoxBorder = isEmergency
    ? colors.onEmergencyBorder
    : colors.onPrimaryBorder;

  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${subtitle}`}
      style={({ pressed }) => [
        styles.heroCard,
        {
          minHeight: isEmergency
            ? touchTargets.sosHero
            : touchTargets.eyewitnessHero,
          backgroundColor: bg,
          borderColor: border,
        },
        pressed && styles.pressedScale,
      ]}
    >
      <View style={styles.heroTextCol}>
        <NaitraText
          variant={isEmergency ? 'headlineLg' : 'titleLg'}
          color={fg}
          lang={lang}
        >
          {title}
        </NaitraText>
        <NaitraText variant="bodyMd" color={fg} lang={lang}>
          {subtitle}
        </NaitraText>
        {badgeText ? (
          <View style={styles.heroBadge}>
            <NaitraText variant="monoSm" color={iconBoxFg} lang={lang}>
              {badgeText}
            </NaitraText>
          </View>
        ) : null}
      </View>

      <View
        style={[
          styles.heroIconBox,
          {
            backgroundColor: iconBoxBg,
            borderColor: iconBoxBorder,
          },
        ]}
        accessible={false}
        importantForAccessibility="no-hide-descendants"
      >
        <MaterialIcons name={iconName} size={28} color={iconBoxFg} />
      </View>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  iconButton: {
    minWidth: touchTargets.minimum,
    minHeight: touchTargets.minimum,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceContainerLow,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonBase: {
    borderRadius: radii.lg,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.gutterSm,
  },
  buttonStandard: {
    minHeight: touchTargets.primary,
    paddingHorizontal: spacing.gutterLg,
    paddingVertical: spacing.gutterMd,
  },
  buttonCompact: {
    minHeight: touchTargets.chipCompact,
    paddingHorizontal: spacing.gutterMd,
    paddingVertical: spacing.gutterXs,
    borderRadius: radii.md,
  },
  fullWidth: {
    width: '100%',
  },
  buttonText: {
    textAlign: 'center',
  },
  disabled: {
    opacity: 0.4,
  },
  pressedScale: {
    opacity: 0.92,
    transform: [{ scale: 0.98 }],
  },
  heroCard: {
    width: '100%',
    borderRadius: radii.lg,
    borderWidth: 1,
    padding: spacing.gutterXl,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.gutterMd,
  },
  heroTextCol: {
    flex: 1,
    gap: spacing.gutterXs,
  },
  heroBadge: {
    alignSelf: 'flex-start',
    marginTop: spacing.gutterXs,
    paddingHorizontal: spacing.gutterSm,
    paddingVertical: 2,
    borderRadius: radii.sm,
    backgroundColor: colors.primaryContainer,
  },
  heroIconBox: {
    width: 56,
    height: 56,
    borderRadius: radii.lg,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
