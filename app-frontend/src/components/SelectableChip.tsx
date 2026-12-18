import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import React from 'react';
import { Pressable, StyleSheet, type ViewStyle } from 'react-native';

import { colors, radii, spacing, touchTargets } from '../theme';
import type { LanguageCode } from '../types/reporting';
import { NaitraText } from './NaitraText';

export interface SelectableChipProps {
  label: string;
  selected: boolean;
  onPress: () => void;
  variant?: 'choice' | 'compact' | 'binary';
  mono?: boolean;
  lang?: LanguageCode;
  style?: ViewStyle;
  testID?: string;
}

export const SelectableChip: React.FC<SelectableChipProps> = ({
  label,
  selected,
  onPress,
  variant = 'choice',
  mono = false,
  lang = 'en',
  style,
  testID,
}) => {
  if (variant === 'choice') {
    return (
      <Pressable
        testID={testID}
        onPress={onPress}
        accessibilityRole="button"
        accessibilityState={{ selected }}
        accessibilityLabel={label}
        style={({ pressed }) => [
          styles.choiceChip,
          selected ? styles.choiceSelected : styles.choiceUnselected,
          pressed && styles.pressed,
          style,
        ]}
      >
        <NaitraText
          variant="titleMd"
          color={selected ? colors.onPrimary : colors.onSurface}
          lang={lang}
          style={styles.choiceText}
        >
          {label}
        </NaitraText>
        {selected ? (
          <MaterialIcons name="check-circle" size={20} color={colors.onPrimary} />
        ) : null}
      </Pressable>
    );
  }

  const isBinary = variant === 'binary';

  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.gridChip,
        {
          minHeight: isBinary ? touchTargets.primary : touchTargets.minimum,
        },
        selected ? styles.gridSelected : styles.gridUnselected,
        pressed && styles.pressed,
        style,
      ]}
    >
      <NaitraText
        variant={mono ? 'monoSm' : isBinary ? 'labelLg' : 'labelSm'}
        color={selected ? colors.onPrimaryContainer : colors.onSurface}
        lang={lang}
        numberOfLines={2}
        style={styles.gridText}
      >
        {label}
      </NaitraText>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  choiceChip: {
    width: '100%',
    minHeight: touchTargets.primary,
    paddingHorizontal: spacing.gutterLg,
    paddingVertical: spacing.gutterMd,
    borderRadius: radii.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.gutterSm,
  },
  choiceSelected: {
    backgroundColor: colors.primary,
    borderWidth: 2,
    borderColor: colors.primary,
  },
  choiceUnselected: {
    backgroundColor: colors.surfaceContainerLow,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
  },
  choiceText: {
    flex: 1,
  },
  gridChip: {
    paddingHorizontal: spacing.gutterSm,
    paddingVertical: spacing.gutterXs,
    borderRadius: radii.xl,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gridSelected: {
    backgroundColor: colors.primaryContainer,
    borderColor: colors.primary,
  },
  gridUnselected: {
    backgroundColor: colors.surfaceContainer,
    borderColor: colors.outlineVariant,
  },
  gridText: {
    textAlign: 'center',
  },
  pressed: {
    opacity: 0.88,
  },
});
