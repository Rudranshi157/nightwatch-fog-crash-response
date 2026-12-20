import React, { useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';

import {
  ActionButton,
  NaitraText,
  StatusBanner,
  TextInputField,
} from '../../components';
import { requestPhoneOtp, verifyPhoneOtp } from '../../services/api/authApi';
import {
  completeSignIn,
  signOutAndClearUserState,
} from '../../services/auth/authSession';
import type { AuthSessionMeta } from '../../services/auth/authStorage';
import { syncFcmRegistration } from '../../services/notifications/fcmService';
import { colors, radii, spacing } from '../../theme';
import type { LanguageCode } from '../../types/reporting';

export interface AuthSessionModalProps {
  visible: boolean;
  session: AuthSessionMeta | null;
  onSessionChanged: (session: AuthSessionMeta | null) => void;
  onClose: () => void;
  lang: LanguageCode;
}

export const AuthSessionModal: React.FC<AuthSessionModalProps> = ({
  visible,
  session,
  onSessionChanged,
  onClose,
  lang,
}) => {
  const isHi = lang === 'hi';
  const [phoneInput, setPhoneInput] = useState('');
  const [otpInput, setOtpInput] = useState('');
  const [otpRequested, setOtpRequested] = useState(false);
  const [busy, setBusy] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  const handleClose = () => {
    setOtpInput('');
    setOtpRequested(false);
    setStatusNote(null);
    onClose();
  };

  const handleChangePhone = () => {
    setOtpRequested(false);
    setOtpInput('');
    setStatusNote(null);
  };

  const handleRequestOtp = async () => {
    const cleaned = phoneInput.trim();
    if (cleaned.length < 10) {
      setStatusNote(
        isHi ? 'कृपया मान्य फ़ोन नंबर दर्ज करें।' : 'Enter a valid 10+ digit phone number.',
      );
      return;
    }
    setBusy(true);
    setStatusNote(null);
    try {
      const res = await requestPhoneOtp(cleaned);
      if (res.ok) {
        setOtpRequested(true);
        setStatusNote(isHi ? 'OTP भेजा गया।' : 'OTP sent to your phone.');
      } else {
        setStatusNote(res.message);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtp = async () => {
    const cleanedPhone = phoneInput.trim();
    const cleanedOtp = otpInput.trim();
    if (!cleanedOtp) {
      setStatusNote(isHi ? 'कृपया OTP दर्ज करें।' : 'Enter the OTP code.');
      return;
    }
    setBusy(true);
    setStatusNote(null);
    try {
      const res = await verifyPhoneOtp(cleanedPhone, cleanedOtp);
      if (!res.ok) {
        setStatusNote(res.message);
        return;
      }
      const { maskedPhone } = await completeSignIn(
        cleanedPhone,
        res.data.accessToken,
      );
      const fcm = await syncFcmRegistration({ promptPermission: true });
      const nextSession: AuthSessionMeta = {
        maskedPhone,
        deviceId: fcm.state === 'synced' ? fcm.deviceId : undefined,
        authenticatedAtIso: new Date().toISOString(),
      };
      onSessionChanged(nextSession);
      setPhoneInput('');
      setOtpInput('');
      setOtpRequested(false);
      onClose();
    } catch {
      setStatusNote(
        isHi
          ? 'सत्र सहेजा नहीं जा सका। कृपया ब्राउज़र संग्रहण की अनुमति जांचें।'
          : 'Could not save your session locally. Please check browser storage settings and try again.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = async () => {
    setBusy(true);
    setStatusNote(null);
    try {
      await signOutAndClearUserState();
      onSessionChanged(null);
      onClose();
    } catch {
      setStatusNote(
        isHi
          ? 'साइन आउट के दौरान त्रुटि हुई। कृपया पुनः प्रयास करें।'
          : 'Could not complete sign out cleanly. Please try again.',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={handleClose}>
      <Pressable style={styles.overlay} onPress={handleClose}>
        <Pressable
          style={styles.card}
          onPress={(e) => e.stopPropagation()}
          accessibilityViewIsModal
        >
          <NaitraText variant="headlineMd" color={colors.onSurface} lang={lang}>
            {session
              ? isHi
                ? 'नागरिक खाता'
                : 'Citizen Account'
              : isHi
                ? 'फ़ोन से साइन इन करें'
                : 'Citizen Sign In'}
          </NaitraText>

          <NaitraText variant="bodyMd" color={colors.onSurfaceVariant} lang={lang}>
            {isHi
              ? 'आपातकालीन SOS बिना साइन इन के हमेशा उपलब्ध है। साइन इन से अलर्ट के लिए आपका डिवाइस जुड़ता है।'
              : 'Emergency SOS always works without signing in. Sign in to associate this device for nearby highway alerts.'}
          </NaitraText>

          {statusNote ? (
            <StatusBanner
              tone="warning"
              iconName="info-outline"
              title={statusNote}
              lang={lang}
            />
          ) : null}

          {session ? (
            <View style={styles.section}>
              <NaitraText variant="monoMd" color={colors.onSurface}>
                {`${isHi ? 'फ़ोन:' : 'Phone:'} ${session.maskedPhone}`}
              </NaitraText>
              <ActionButton
                testID="auth-sign-out-btn"
                label={isHi ? 'साइन आउट और डेटा साफ़ करें' : 'Sign Out & Clear Local Data'}
                onPress={() => {
                  void handleSignOut();
                }}
                disabled={busy}
                variant="destructive"
                fullWidth
                lang={lang}
              />
            </View>
          ) : (
            <View style={styles.section}>
              <TextInputField
                inputTestID="auth-phone-input"
                label={isHi ? 'मोबाइल नंबर' : 'Phone number'}
                placeholder="+91 98XXXXXXXX"
                keyboardType="phone-pad"
                value={phoneInput}
                onChangeText={setPhoneInput}
                lang={lang}
              />

              {otpRequested ? (
                <TextInputField
                  inputTestID="auth-otp-input"
                  label={isHi ? 'OTP कोड' : 'OTP code'}
                  placeholder="123456"
                  keyboardType="number-pad"
                  value={otpInput}
                  onChangeText={setOtpInput}
                  lang={lang}
                />
              ) : null}

              <ActionButton
                testID="auth-submit-btn"
                label={
                  otpRequested
                    ? isHi
                      ? 'OTP सत्यापित करें'
                      : 'Verify OTP & Sign In'
                    : isHi
                      ? 'OTP भेजें'
                      : 'Request OTP'
                }
                onPress={() => {
                  if (otpRequested) {
                    void handleVerifyOtp();
                  } else {
                    void handleRequestOtp();
                  }
                }}
                disabled={busy}
                variant="primary"
                fullWidth
                lang={lang}
              />

              {otpRequested ? (
                <View style={styles.secondaryActions}>
                  <ActionButton
                    testID="auth-resend-btn"
                    label={isHi ? 'OTP पुनः भेजें' : 'Resend OTP'}
                    onPress={() => {
                      void handleRequestOtp();
                    }}
                    disabled={busy}
                    variant="secondary"
                    fullWidth
                    lang={lang}
                  />
                  <ActionButton
                    testID="auth-change-phone-btn"
                    label={isHi ? 'फ़ोन नंबर बदलें' : 'Change Phone Number'}
                    onPress={handleChangePhone}
                    disabled={busy}
                    variant="secondary"
                    fullWidth
                    lang={lang}
                  />
                </View>
              ) : null}
            </View>
          )}

          <ActionButton
            testID="auth-close-btn"
            label={isHi ? 'बंद करें' : 'Close'}
            onPress={handleClose}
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
  section: {
    gap: spacing.gutterMd,
  },
  secondaryActions: {
    gap: spacing.gutterSm,
  },
});
