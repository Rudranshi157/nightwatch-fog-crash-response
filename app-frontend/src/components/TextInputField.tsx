import React, { forwardRef, useState, type ComponentRef } from 'react';
import { StyleSheet, TextInput, View, type TextInputProps } from 'react-native';

import { colors, fontFamilies, radii, spacing, touchTargets, typography } from '../theme';
import type { LanguageCode } from '../types/reporting';
import { ActionButton } from './ActionButton';
import { NaitraText } from './NaitraText';

export interface TextInputFieldProps extends TextInputProps {
  label: string;
  lang?: LanguageCode;
  actionLabel?: string;
  onActionPress?: () => void;
  inputTestID?: string;
  actionTestID?: string;
}

export const TextInputField = forwardRef<
  ComponentRef<typeof TextInput>,
  TextInputFieldProps
>(
  (
    {
      label,
      lang = 'en',
      actionLabel,
      onActionPress,
      inputTestID,
      actionTestID,
      style,
      onFocus,
      onBlur,
      ...rest
    },
    ref,
  ) => {
    const [focused, setFocused] = useState(false);

    return (
      <View style={styles.wrapper}>
        <NaitraText
          variant="monoSm"
          color={colors.onSurfaceVariant}
          lang={lang}
          style={styles.label}
        >
          {label}
        </NaitraText>

        <View style={styles.row}>
          <TextInput
            ref={ref}
            testID={inputTestID}
            placeholderTextColor={colors.onSurfaceVariant}
            selectionColor={colors.primary}
            onFocus={(e) => {
              setFocused(true);
              onFocus?.(e);
            }}
            onBlur={(e) => {
              setFocused(false);
              onBlur?.(e);
            }}
            style={[
              styles.input,
              {
                fontFamily:
                  lang === 'hi'
                    ? fontFamilies.devanagariRegular
                    : typography.bodyLg.fontFamily,
              },
              focused && styles.inputFocused,
              style,
            ]}
            {...rest}
          />
          {actionLabel && onActionPress ? (
            <ActionButton
              label={actionLabel}
              onPress={onActionPress}
              variant="primary"
              lang={lang}
              testID={actionTestID}
            />
          ) : null}
        </View>
      </View>
    );
  },
);

TextInputField.displayName = 'TextInputField';

const styles = StyleSheet.create({
  wrapper: {
    width: '100%',
    gap: spacing.gutterXs,
  },
  label: {
    textTransform: 'uppercase',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.gutterSm,
  },
  input: {
    flex: 1,
    minHeight: touchTargets.primary,
    paddingHorizontal: spacing.gutterLg,
    paddingVertical: spacing.gutterMd,
    borderRadius: radii.xl,
    backgroundColor: colors.surfaceContainerLow,
    color: colors.onSurface,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    fontSize: typography.bodyLg.fontSize,
    lineHeight: typography.bodyLg.lineHeight,
  },
  inputFocused: {
    borderWidth: 2,
    borderColor: colors.primary,
  },
});
