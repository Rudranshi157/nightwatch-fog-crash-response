import React from 'react';
import { Linking, Modal, Pressable, StyleSheet, View } from 'react-native';

import { colors, radii, spacing } from '../theme';
import type { LanguageCode } from '../types/reporting';
import { ActionButton } from './ActionButton';
import { NaitraText } from './NaitraText';

export interface LocationRationaleDialogProps {
  visible: boolean;
  mode: 'rationale' | 'permanently_denied' | 'services_disabled';
  onAllowLocation: () => void;
  onDismiss: () => void;
  lang?: LanguageCode;
}

export const LocationRationaleDialog: React.FC<LocationRationaleDialogProps> = ({
  visible,
  mode,
  onAllowLocation,
  onDismiss,
  lang = 'en',
}) => {
  const isHi = lang === 'hi';

  const title =
    mode === 'permanently_denied'
      ? isHi
        ? 'स्थान अनुमति बंद है'
        : 'Location Permission Disabled'
      : mode === 'services_disabled'
        ? isHi
          ? 'डिवाइस GPS बंद है'
          : 'Device Location Services Off'
        : isHi
          ? 'सटीक स्थान साझा करें'
          : 'Share Highway Location';

  const message =
    mode === 'permanently_denied'
      ? isHi
        ? 'Android सेटिंग्स से Naitra को स्थान अनुमति दें ताकि आपातकालीन रिपोर्ट में GPS जुड़ सके। आप बिना GPS के भी मैन्युअल स्थान चुन सकते हैं।'
        : 'Enable location permission for Naitra in Android Settings so responders can see your highway coordinates. You can still submit reports manually without GPS.'
      : mode === 'services_disabled'
        ? isHi
          ? 'कृपया फ़ोन की Location/GPS सेवा चालू करें, या नीचे मैन्युअल राजमार्ग विवरण उपयोग करें।'
          : 'Turn on device Location/GPS in Settings for coordinates, or continue using manual highway markers.'
        : isHi
          ? 'Naitra केवल आपके रिपोर्ट या SOS भेजते समय ही अग्रभूमि (foreground) स्थान का उपयोग करता है—कोई बैकग्राउंड ट्रैकिंग नहीं होती।'
          : 'Naitra only accesses foreground location when you report an accident or tap SOS—never in the background.';

  const primaryLabel =
    mode === 'rationale'
      ? isHi
        ? 'स्थान की अनुमति दें'
        : 'Allow Foreground Location'
      : isHi
        ? 'सेटिंग्स खोलें'
        : 'Open Android Settings';

  const secondaryLabel = isHi ? 'अभी नहीं (मैन्युअल उपयोग करें)' : 'Not Now (Use Manual Fallback)';

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onDismiss}>
      <Pressable style={styles.overlay} onPress={onDismiss}>
        <Pressable
          style={styles.card}
          onPress={(e) => e.stopPropagation()}
          accessibilityViewIsModal
        >
          <NaitraText variant="headlineMd" color={colors.onSurface} lang={lang}>
            {title}
          </NaitraText>
          <NaitraText variant="bodyMd" color={colors.onSurfaceVariant} lang={lang}>
            {message}
          </NaitraText>

          <View style={styles.actions}>
            <ActionButton
              testID="location-rationale-primary"
              label={primaryLabel}
              onPress={() => {
                if (mode === 'rationale') {
                  onAllowLocation();
                } else {
                  void Linking.openSettings();
                  onDismiss();
                }
              }}
              variant="primary"
              fullWidth
              lang={lang}
            />
            <ActionButton
              testID="location-rationale-dismiss"
              label={secondaryLabel}
              onPress={onDismiss}
              variant="secondary"
              fullWidth
              lang={lang}
            />
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: colors.backdrop,
    justifyContent: 'center',
    padding: spacing.gutterLg,
  },
  card: {
    borderRadius: radii.xl,
    backgroundColor: colors.surfaceContainerLow,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    padding: spacing.gutterXl,
    gap: spacing.gutterMd,
  },
  actions: {
    marginTop: spacing.gutterSm,
    gap: spacing.gutterSm,
  },
});
