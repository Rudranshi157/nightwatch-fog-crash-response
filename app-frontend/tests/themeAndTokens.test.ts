import { colors, radii, spacing, touchTargets, typography } from '../src/theme';
import { PRIMARY_ROUTE_NAMES } from '../src/types/navigation';

describe('FR-01 Design System Tokens & Screen Scope', () => {
  it('defines exact NAITRA bright Minimalist Tech palette from Stitch exports', () => {
    expect(colors.surface).toBe('#F8FAFC');
    expect(colors.onSurface).toBe('#0F172A');
    expect(colors.surfaceContainerLow).toBe('#FFFFFF');
    expect(colors.surfaceContainer).toBe('#F1F5F9');
    expect(colors.surfaceContainerHigh).toBe('#E2E8F0');
    expect(colors.primary).toBe('#0055D4');
    expect(colors.emergency).toBe('#DC2626');
    expect(colors.success).toBe('#16A34A');
    expect(colors.warning).toBe('#D97706');
  });

  it('enforces 8dp grid spacing, radii, and accessible touch targets', () => {
    expect(spacing.pageMargin).toBe(16);
    expect(spacing.gutterLg).toBe(16);
    expect(radii.md).toBe(8);
    expect(radii.xl).toBe(16);
    expect(touchTargets.minimum).toBeGreaterThanOrEqual(48);
    expect(touchTargets.primary).toBeGreaterThanOrEqual(56);
    expect(typography.displayLg.fontSize).toBe(36);
    expect(typography.headlineLg.fontSize).toBe(24);
  });

  it('restricts primary navigation routes to the four specified citizen screens', () => {
    expect(PRIMARY_ROUTE_NAMES).toEqual([
      'EmergencyHome',
      'DetailedEyewitnessReporting',
      'QuickVictimSOS',
      'SubmissionResult',
    ]);
  });
});
