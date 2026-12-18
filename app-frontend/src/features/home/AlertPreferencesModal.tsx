import React, { useState } from 'react';
import { Modal, Pressable, StyleSheet, Switch, View } from 'react-native';

import { ActionButton, NaitraText, StatusBanner } from '../../components';
import {
  requestNotificationPermission,
  syncAlertPreferences,
  syncFcmRegistration,
} from '../../services/notifications/fcmService';
import { colors, radii, spacing } from '../../theme';
import type { LanguageCode } from '../../types/reporting';

export interface AlertPreferencesModalProps {
  visible: boolean;
  onClose: () => void;
  lang: LanguageCode;
}

export const AlertPreferencesModal: React.FC<AlertPreferencesModalProps> = ({
  visible,
  onClose,
  lang,
}) => {
  const isHi = lang === 'hi';
  const [pushEnabled, setPushEnabled] = useState(true);
  const [smsConsent, setSmsConsent] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      if (pushEnabled) {
        await requestNotificationPermission();
        await syncFcmRegistration({ promptPermission: true });
      }
      const res = await syncAlertPreferences({
        pushAlertsEnabled: pushEnabled,
        smsAlertsEnabled: smsConsent,
      });
      setFeedback(res.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.overlay} onPress={onClose}>
        <Pressable
          style={styles.card}
          onPress={(e) => e.stopPropagation()}
          accessibilityViewIsModal
        >
          <NaitraText variant="headlineMd" color={colors.onSurface} lang={lang}>
            {isHi ? 'अलर्ट और SMS प्राथमिकताएं' : 'Alert & SMS Preferences'}
          </NaitraText>

          <NaitraText variant="bodyMd" color={colors.onSurfaceVariant} lang={lang}>
            {isHi
              ? 'पुश सूचनाएं (FCM) और बैकएंड SMS अलर्ट अलग-अलग नियंत्रित होते हैं। SMS केवल सहमति और भारत DLT नियमों के तहत सर्वर से भेजा जाता है।'
              : 'Push alerts (FCM) and backend SMS fallback are controlled separately. SMS is sent exclusively by the backend where consent and DLT policy permit.'}
          </NaitraText>

          {feedback ? (
            <StatusBanner
              tone="info"
              iconName="info-outline"
              title={feedback}
              lang={lang}
            />
          ) : null}

          <View style={styles.toggleRow}>
            <View style={styles.toggleText}>
              <NaitraText variant="titleMd" color={colors.onSurface} lang={lang}>
                {isHi ? 'पुश सूचनाएं (FCM)' : 'Push Alerts (FCM)'}
              </NaitraText>
              <NaitraText variant="bodyMd" color={colors.onSurfaceVariant} lang={lang}>
                {isHi ? 'निकटवर्ती राजमार्ग दुर्घटना अलर्ट' : 'Nearby highway accident push alerts'}
              </NaitraText>
            </View>
            <Switch
              testID="prefs-push-switch"
              value={pushEnabled}
              onValueChange={setPushEnabled}
              trackColor={{ false: colors.outlineVariant, true: colors.primary }}
              thumbColor={colors.surfaceContainerLow}
            />
          </View>

          <View style={styles.toggleRow}>
            <View style={styles.toggleText}>
              <NaitraText variant="titleMd" color={colors.onSurface} lang={lang}>
                {isHi ? 'SMS फ़ॉलबैक सहमति' : 'Optional SMS Fallback Consent'}
              </NaitraText>
              <NaitraText variant="bodyMd" color={colors.onSurfaceVariant} lang={lang}>
                {isHi
                  ? 'बैकएंड-प्रबंधित SMS (पुश अनुमति से अलग)'
                  : 'Backend-managed SMS channel (separate from push permission)'}
              </NaitraText>
            </View>
            <Switch
              testID="prefs-sms-switch"
              value={smsConsent}
              onValueChange={setSmsConsent}
              trackColor={{ false: colors.outlineVariant, true: colors.primary }}
              thumbColor={colors.surfaceContainerLow}
            />
          </View>

          <ActionButton
            testID="prefs-save-btn"
            label={isHi ? 'प्राथमिकताएं सहेजें' : 'Save Preferences'}
            onPress={() => {
              void handleSave();
            }}
            disabled={saving}
            variant="primary"
            fullWidth
            lang={lang}
          />
          <ActionButton
            testID="prefs-close-btn"
            label={isHi ? 'बंद करें' : 'Close'}
            onPress={onClose}
            variant="secondary"
            fullWidth
            lang={lang}
          />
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
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.gutterMd,
    paddingVertical: spacing.gutterXs,
  },
  toggleText: {
    flex: 1,
    gap: 2,
  },
});
