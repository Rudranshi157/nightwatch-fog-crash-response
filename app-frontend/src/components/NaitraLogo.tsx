import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { colors, radii } from '../theme';

export interface NaitraLogoProps {
  size?: number;
}

export const NaitraLogo: React.FC<NaitraLogoProps> = ({ size = 40 }) => (
  <View
    style={[styles.badge, { width: size, height: size }]}
    accessible={false}
    importantForAccessibility="no-hide-descendants"
  >
    <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
      <Path
        d="M12 2.5L4.5 5.8V11.6C4.5 16.6 7.7 21.1 12 22.5C16.3 21.1 19.5 16.6 19.5 11.6V5.8L12 2.5Z"
        stroke={colors.onSurface}
        strokeWidth={1.5}
        strokeLinejoin="round"
      />
      <Circle cx={12} cy={12} r={2.25} fill={colors.emergency} />
      <Path
        d="M8.5 8.8C9.4 7.9 10.6 7.4 12 7.4C13.4 7.4 14.6 7.9 15.5 8.8"
        stroke={colors.primary}
        strokeWidth={1.5}
        strokeLinecap="round"
      />
    </Svg>
  </View>
);

const styles = StyleSheet.create({
  badge: {
    borderRadius: radii.md,
    backgroundColor: colors.surfaceContainer,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
