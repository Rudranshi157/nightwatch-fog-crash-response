import React from 'react';
import { StyleSheet, View, type ViewProps } from 'react-native';

import { colors, radii, spacing } from '../theme';

export type SurfaceCardVariant = 'elevated' | 'action';

export interface SurfaceCardProps extends ViewProps {
  variant?: SurfaceCardVariant;
  accentPrimaryLeft?: boolean;
  padding?: 'md' | 'lg' | 'xl';
}

export const SurfaceCard: React.FC<SurfaceCardProps> = ({
  variant = 'elevated',
  accentPrimaryLeft = false,
  padding = 'lg',
  style,
  children,
  ...rest
}) => {
  const paddingValue =
    padding === 'xl'
      ? spacing.gutterXl
      : padding === 'md'
        ? spacing.gutterMd
        : spacing.gutterLg;

  return (
    <View
      style={[
        styles.base,
        variant === 'elevated' ? styles.elevated : styles.action,
        accentPrimaryLeft && styles.accentLeft,
        { padding: paddingValue },
        style,
      ]}
      {...rest}
    >
      {children}
    </View>
  );
};

const styles = StyleSheet.create({
  base: {
    borderRadius: radii.lg,
    borderWidth: 1,
    gap: spacing.gutterMd,
  },
  elevated: {
    backgroundColor: colors.surfaceContainerLow,
    borderColor: colors.outlineVariant,
    shadowColor: colors.onSurface,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 1,
  },
  action: {
    backgroundColor: colors.surfaceContainer,
    borderColor: colors.outlineVariant,
  },
  accentLeft: {
    borderColor: colors.outlineVariant,
    borderLeftWidth: 4,
    borderLeftColor: colors.primary,
  },
});
