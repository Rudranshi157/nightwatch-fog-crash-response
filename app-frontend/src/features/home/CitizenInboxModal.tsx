import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { ActionButton, NaitraText, StatusBanner, StatusChip } from '../../components';
import {
  fetchSimulatedCitizenInbox,
  type CitizenNotificationItem,
} from '../../services/api/notificationsApi';
import { colors, radii, spacing } from '../../theme';
import type { LanguageCode } from '../../types/reporting';

export interface CitizenInboxModalProps {
  visible: boolean;
  defaultRecipientId?: string;
  onClose: () => void;
  lang: LanguageCode;
}

const DEMO_CITIZEN_IDS = ['DEV-SIM-KM41', 'DEV-SIM-KM44', 'DEV-SIM-KM60'];

export const CitizenInboxModal: React.FC<CitizenInboxModalProps> = ({
  visible,
  defaultRecipientId,
  onClose,
  lang,
}) => {
  const isHi = lang === 'hi';
  const [recipientId, setRecipientId] = useState(defaultRecipientId || 'DEV-SIM-KM41');
  const [items, setItems] = useState<CitizenNotificationItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadInbox = useCallback(async (targetId: string) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetchSimulatedCitizenInbox(targetId);
      if (res.ok) {
        setItems(res.notifications);
      } else {
        setItems([]);
        setErrorMsg(res.message);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!visible) return;
    let active = true;
    const target = defaultRecipientId || recipientId;
    void fetchSimulatedCitizenInbox(target).then((res) => {
      if (!active) return;
      if (res.ok) {
        setItems(res.notifications);
        setErrorMsg(null);
      } else {
        setItems([]);
        setErrorMsg(res.message);
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [visible, defaultRecipientId, recipientId]);

  const citizenChoices = defaultRecipientId && !DEMO_CITIZEN_IDS.includes(defaultRecipientId)
    ? [defaultRecipientId, ...DEMO_CITIZEN_IDS]
    : DEMO_CITIZEN_IDS;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.overlay} onPress={onClose}>
        <Pressable
          style={styles.card}
          onPress={(e) => e.stopPropagation()}
          accessibilityViewIsModal
        >
          <View style={styles.headerRow}>
            <NaitraText variant="headlineMd" color={colors.onSurface} lang={lang}>
              {isHi ? 'सिम्युलेटेड अलर्ट इनबॉक्स' : 'Citizen Alert Inbox'}
            </NaitraText>
            <StatusChip label="SIMULATED" tone="warning" mono lang={lang} />
          </View>

          <View style={styles.chipsRow}>
            {citizenChoices.map((id) => (
              <StatusChip
                key={id}
                testID={`citizen-inbox-select-${id}`}
                label={id}
                tone={recipientId === id ? 'primary' : 'neutral'}
                mono
                onPress={() => {
                  setRecipientId(id);
                  void loadInbox(id);
                }}
                lang={lang}
              />
            ))}
          </View>

          {errorMsg ? (
            <StatusBanner tone="warning" iconName="info-outline" title={errorMsg} lang={lang} />
          ) : null}

          <ScrollView style={styles.listScroll} contentContainerStyle={styles.listContent}>
            {loading ? (
              <ActivityIndicator size="small" color={colors.primary} />
            ) : items.length === 0 ? (
              <NaitraText variant="bodyMd" color={colors.onSurfaceVariant} lang={lang}>
                {isHi
                  ? 'इस सिम्युलेटेड नागरिक के लिए अभी कोई अलर्ट नहीं है।'
                  : 'No simulated alerts for this citizen recipient yet.'}
              </NaitraText>
            ) : (
              items.map((n) => (
                <View
                  key={n.notificationId}
                  testID={`citizen-inbox-item-${n.notificationId}`}
                  style={styles.itemCard}
                >
                  <View style={styles.itemHeader}>
                    <NaitraText variant="titleMd" color={colors.onSurface} lang={lang}>
                      {n.title}
                    </NaitraText>
                    <StatusChip
                      label={n.status}
                      tone={n.status === 'DELIVERED' ? 'success' : 'emergency'}
                      mono
                      lang={lang}
                    />
                  </View>
                  <NaitraText variant="bodyMd" color={colors.onSurface} lang={lang}>
                    {n.message}
                  </NaitraText>
                  <View style={styles.metaGrid}>
                    <NaitraText variant="monoSm" color={colors.onSurfaceVariant}>
                      {`Location: ${n.kmMarker != null ? `KM ${n.kmMarker}` : 'Highway'} ${n.direction ?? ''}`}
                    </NaitraText>
                    {n.distanceKm != null ? (
                      <NaitraText variant="monoSm" color={colors.onSurfaceVariant}>
                        {`Distance: ~${n.distanceKm.toFixed(1)} km`}
                      </NaitraText>
                    ) : null}
                    {n.safeSpeedKmph != null ? (
                      <NaitraText variant="monoSm" color={colors.primary}>
                        {`Recommended Speed: ${n.safeSpeedKmph} km/h`}
                      </NaitraText>
                    ) : null}
                  </View>
                  {n.safetyInstructions ? (
                    <NaitraText variant="bodyMd" color={colors.onSurfaceVariant} lang={lang}>
                      {n.safetyInstructions}
                    </NaitraText>
                  ) : null}
                </View>
              ))
            )}
          </ScrollView>

          <ActionButton
            testID="citizen-inbox-close-btn"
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
    maxHeight: '85%',
    borderRadius: radii.xl,
    backgroundColor: colors.surfaceContainerLow,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    padding: spacing.gutterXl,
    gap: spacing.gutterMd,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.gutterSm,
  },
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.gutterXs,
  },
  listScroll: {
    maxHeight: 320,
  },
  listContent: {
    gap: spacing.gutterSm,
  },
  itemCard: {
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    backgroundColor: colors.surface,
    padding: spacing.gutterMd,
    gap: spacing.gutterXs,
  },
  itemHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.gutterXs,
  },
  metaGrid: {
    gap: 2,
    marginTop: 2,
  },
});
