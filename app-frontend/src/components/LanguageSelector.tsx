import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { colors, radii, spacing, touchTargets } from '../theme';
import type { LanguageCode } from '../types/reporting';
import { NaitraText } from './NaitraText';

export interface LanguageSelectorProps {
  language: LanguageCode;
  onSelectLanguage?: (lang: LanguageCode) => void;
  onToggleLanguage?: () => void;
  variant?: 'segmented' | 'compact';
  compactLabel?: string;
}

export const LanguageSelector: React.FC<LanguageSelectorProps> = ({
  language,
  onSelectLanguage,
  onToggleLanguage,
  variant = 'segmented',
  compactLabel,
}) => {
  if (variant === 'compact') {
    const label = compactLabel ?? (language === 'en' ? 'हिन्दी' : 'EN (IN)');
    return (
      <Pressable
        testID="language-toggle-compact"
        accessibilityRole="button"
        accessibilityLabel={`Switch language to ${label}`}
        onPress={onToggleLanguage}
        style={({ pressed }) => [
          styles.compactButton,
          pressed && styles.pressed,
        ]}
      >
        <NaitraText
          variant="labelSm"
          color={colors.onPrimaryContainer}
          lang={language === 'en' ? 'hi' : 'en'}
        >
          {label}
        </NaitraText>
      </Pressable>
    );
  }

  return (
    <View
      style={styles.segmentedContainer}
      accessibilityRole="radiogroup"
      accessibilityLabel="Language selector"
    >
      <Pressable
        testID="lang-en-button"
        accessibilityRole="radio"
        accessibilityState={{ checked: language === 'en', selected: language === 'en' }}
        onPress={() => onSelectLanguage?.('en')}
        style={({ pressed }) => [
          styles.segmentButton,
          language === 'en' && styles.segmentButtonActive,
          pressed && styles.pressed,
        ]}
      >
        <NaitraText
          variant="monoSm"
          color={language === 'en' ? colors.surface : colors.onSurfaceVariant}
        >
          EN (IN)
        </NaitraText>
      </Pressable>

      <Pressable
        testID="lang-hi-button"
        accessibilityRole="radio"
        accessibilityState={{ checked: language === 'hi', selected: language === 'hi' }}
        onPress={() => onSelectLanguage?.('hi')}
        style={({ pressed }) => [
          styles.segmentButton,
          language === 'hi' && styles.segmentButtonActive,
          pressed && styles.pressed,
        ]}
      >
        <NaitraText
          variant="labelSm"
          color={language === 'hi' ? colors.surface : colors.onSurfaceVariant}
          lang="hi"
        >
          हिन्दी
        </NaitraText>
      </Pressable>
    </View>
  );
};

const styles = StyleSheet.create({
  segmentedContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radii.full,
    backgroundColor: colors.surfaceContainer,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    padding: 2,
    gap: 2,
  },
  segmentButton: {
    minHeight: touchTargets.chipCompact,
    paddingHorizontal: spacing.gutterSm,
    borderRadius: radii.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentButtonActive: {
    backgroundColor: colors.onSurface,
  },
  compactButton: {
    minHeight: touchTargets.chipCompact,
    paddingHorizontal: spacing.gutterMd,
    borderRadius: radii.full,
    backgroundColor: colors.primaryContainer,
    borderWidth: 1,
    borderColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.88,
  },
});
