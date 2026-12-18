import React from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';

import { colors, radii, spacing } from '../theme';
import type { LanguageCode } from '../types/reporting';
import { ActionButton } from './ActionButton';
import { NaitraText } from './NaitraText';

export interface DiscardDraftDialogProps {
  visible: boolean;
  title: string;
  message: string;
  keepEditingLabel: string;
  saveAndExitLabel: string;
  discardAndExitLabel: string;
  onKeepEditing: () => void;
  onSaveAndExit: () => void;
  onDiscardAndExit: () => void;
  lang?: LanguageCode;
}

export const DiscardDraftDialog: React.FC<DiscardDraftDialogProps> = ({
  visible,
  title,
  message,
  keepEditingLabel,
  saveAndExitLabel,
  discardAndExitLabel,
  onKeepEditing,
  onSaveAndExit,
  onDiscardAndExit,
  lang = 'en',
}) => (
  <Modal
    visible={visible}
    transparent
    animationType="fade"
    onRequestClose={onKeepEditing}
  >
    <Pressable style={styles.overlay} onPress={onKeepEditing}>
      <Pressable
        style={styles.dialogCard}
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
            testID="dialog-keep-editing"
            label={keepEditingLabel}
            onPress={onKeepEditing}
            variant="primary"
            fullWidth
            lang={lang}
          />
          <ActionButton
            testID="dialog-save-exit"
            label={saveAndExitLabel}
            onPress={onSaveAndExit}
            variant="secondary"
            fullWidth
            lang={lang}
          />
          <ActionButton
            testID="dialog-discard-exit"
            label={discardAndExitLabel}
            onPress={onDiscardAndExit}
            variant="destructive"
            fullWidth
            lang={lang}
          />
        </View>
      </Pressable>
    </Pressable>
  </Modal>
);

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: colors.backdrop,
    justifyContent: 'center',
    padding: spacing.gutterLg,
  },
  dialogCard: {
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
