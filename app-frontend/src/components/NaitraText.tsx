import React from 'react';
import { Text, type TextProps } from 'react-native';

import {
  colors,
  fontFamilies,
  typography,
  type TypographyTokenName,
} from '../theme';
import type { LanguageCode } from '../types/reporting';

export interface NaitraTextProps extends TextProps {
  variant?: TypographyTokenName;
  color?: string;
  lang?: LanguageCode;
  tabularNums?: boolean;
}

const resolveDevanagariFamily = (variant: TypographyTokenName): string => {
  switch (variant) {
    case 'displayLg':
    case 'displayLgMobile':
    case 'headlineLg':
    case 'headlineMd':
    case 'titleLg':
    case 'labelLg':
    case 'labelSm':
      return fontFamilies.devanagariBold;
    case 'titleMd':
    case 'monoMd':
      return fontFamilies.devanagariSemiBold;
    default:
      return fontFamilies.devanagariRegular;
  }
};

export const NaitraText: React.FC<NaitraTextProps> = ({
  variant = 'bodyMd',
  color = colors.onSurface,
  lang = 'en',
  tabularNums = false,
  style,
  children,
  ...rest
}) => {
  const tokenStyle = typography[variant];
  const isMono = variant === 'monoMd' || variant === 'monoSm';
  const fontFamily =
    lang === 'hi' && !isMono
      ? resolveDevanagariFamily(variant)
      : tokenStyle.fontFamily;

  return (
    <Text
      style={[
        {
          fontFamily,
          fontSize: tokenStyle.fontSize,
          lineHeight: tokenStyle.lineHeight,
          letterSpacing: tokenStyle.letterSpacing,
          color,
          fontVariant: tabularNums ? ['tabular-nums'] : undefined,
        },
        style,
      ]}
      {...rest}
    >
      {children}
    </Text>
  );
};
