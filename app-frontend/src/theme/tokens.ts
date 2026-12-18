/**
 * Centralized design tokens extracted from the Stitch Minimalist Tech (Bright) exports:
 * - design-reference/variants/emergency_home_minimalist_tech/code.html
 * - design-reference/variants/detailed_eyewitness_reporting_minimalist_tech/code.html
 * - design-reference/variants/quick_victim_sos_minimalist_tech/code.html
 * - design-reference/variants/submission_result_minimalist_tech/code.html
 */

export const colors = {
  surface: '#F8FAFC',
  onSurface: '#0F172A',
  onSurfaceVariant: '#475569',
  surfaceContainerLow: '#FFFFFF',
  surfaceContainer: '#F1F5F9',
  surfaceContainerHigh: '#E2E8F0',
  outline: '#94A3B8',
  outlineVariant: '#CBD5E1',

  primary: '#0055D4',
  onPrimary: '#FFFFFF',
  primaryContainer: '#DBEAFE',
  onPrimaryContainer: '#1E3A8A',

  emergency: '#DC2626',
  onEmergency: '#FFFFFF',
  emergencyContainer: '#FEE2E2',
  onEmergencyContainer: '#991B1B',

  success: '#16A34A',
  onSuccess: '#FFFFFF',
  successContainer: '#DCFCE7',
  onSuccessContainer: '#14532D',

  warning: '#D97706',
  onWarning: '#FFFFFF',
  warningContainer: '#FEF3C7',
  onWarningContainer: '#78350F',

  onEmergencyBorder: 'rgba(255, 255, 255, 0.30)',
  onPrimaryBorder: 'rgba(255, 255, 255, 0.30)',
  heroIconOverlay: 'rgba(255, 255, 255, 0.18)',
  backdrop: 'rgba(15, 23, 42, 0.55)',
} as const;

export const spacing = {
  gutterXs: 4,
  gutterSm: 8,
  gutterMd: 12,
  gutterLg: 16,
  gutterXl: 24,
  section: 32,
  pageMargin: 16,
} as const;

export const radii = {
  sm: 4,
  default: 8,
  md: 8,
  lg: 12,
  xl: 16,
  full: 9999,
} as const;

export const touchTargets = {
  chipCompact: 36,
  minimum: 48,
  primary: 56,
  sendSosHero: 88,
  eyewitnessHero: 116,
  sosHero: 132,
} as const;

export const motion = {
  stateChangeMs: 100,
  surfaceEnterMs: 180,
  surfaceExitMs: 120,
} as const;

export const fontFamilies = {
  headline: 'Outfit_700Bold',
  headlineSemiBold: 'Outfit_600SemiBold',
  bodyRegular: 'Inter_400Regular',
  bodySemiBold: 'Inter_600SemiBold',
  bodyBold: 'Inter_700Bold',
  monoMedium: 'JetBrainsMono_500Medium',
  monoSemiBold: 'JetBrainsMono_600SemiBold',
  devanagariRegular: 'NotoSansDevanagari_400Regular',
  devanagariSemiBold: 'NotoSansDevanagari_600SemiBold',
  devanagariBold: 'NotoSansDevanagari_700Bold',
} as const;

export type TypographyTokenName =
  | 'displayLg'
  | 'displayLgMobile'
  | 'headlineLg'
  | 'headlineMd'
  | 'titleLg'
  | 'titleMd'
  | 'bodyLg'
  | 'bodyMd'
  | 'labelLg'
  | 'labelSm'
  | 'monoMd'
  | 'monoSm';

export interface TypographyStyle {
  fontFamily: string;
  fontSize: number;
  lineHeight: number;
  letterSpacing: number;
  fontWeight: '400' | '500' | '600' | '700';
}

export const typography: Record<TypographyTokenName, TypographyStyle> = {
  displayLg: {
    fontFamily: fontFamilies.headline,
    fontSize: 36,
    lineHeight: 40,
    letterSpacing: -0.75,
    fontWeight: '700',
  },
  displayLgMobile: {
    fontFamily: fontFamilies.headline,
    fontSize: 32,
    lineHeight: 36,
    letterSpacing: -0.5,
    fontWeight: '700',
  },
  headlineLg: {
    fontFamily: fontFamilies.headline,
    fontSize: 24,
    lineHeight: 30,
    letterSpacing: -0.4,
    fontWeight: '700',
  },
  headlineMd: {
    fontFamily: fontFamilies.headline,
    fontSize: 22,
    lineHeight: 28,
    letterSpacing: -0.25,
    fontWeight: '700',
  },
  titleLg: {
    fontFamily: fontFamilies.headline,
    fontSize: 18,
    lineHeight: 24,
    letterSpacing: -0.15,
    fontWeight: '700',
  },
  titleMd: {
    fontFamily: fontFamilies.bodySemiBold,
    fontSize: 16,
    lineHeight: 22,
    letterSpacing: 0,
    fontWeight: '600',
  },
  bodyLg: {
    fontFamily: fontFamilies.bodyRegular,
    fontSize: 16,
    lineHeight: 24,
    letterSpacing: 0,
    fontWeight: '400',
  },
  bodyMd: {
    fontFamily: fontFamilies.bodyRegular,
    fontSize: 14,
    lineHeight: 20,
    letterSpacing: 0.1,
    fontWeight: '400',
  },
  labelLg: {
    fontFamily: fontFamilies.bodyBold,
    fontSize: 15,
    lineHeight: 20,
    letterSpacing: 0.3,
    fontWeight: '700',
  },
  labelSm: {
    fontFamily: fontFamilies.bodyBold,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.4,
    fontWeight: '700',
  },
  monoMd: {
    fontFamily: fontFamilies.monoSemiBold,
    fontSize: 14,
    lineHeight: 20,
    letterSpacing: 0,
    fontWeight: '600',
  },
  monoSm: {
    fontFamily: fontFamilies.monoMedium,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.3,
    fontWeight: '500',
  },
};

export const theme = {
  colors,
  spacing,
  radii,
  touchTargets,
  motion,
  fontFamilies,
  typography,
} as const;
