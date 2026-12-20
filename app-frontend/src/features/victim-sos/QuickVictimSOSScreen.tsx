import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { RecordingPresets, useAudioRecorder } from 'expo-audio';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, BackHandler, Platform, Pressable, StyleSheet, View } from 'react-native';

import {
  ActionButton,
  AppHeader,
  DiscardDraftDialog,
  LocationRationaleDialog,
  NaitraText,
  ScreenShell,
  SelectableChip,
  StatusChip,
  SurfaceCard,
  TextInputField,
} from '../../components';
import { SOS_MANUAL_LOCATION_CHIPS } from '../../constants/eyewitnessQuestions';
import { STRINGS } from '../../constants/strings';
import {
  buildLocationPayload,
  captureForegroundLocation,
  checkForegroundLocationStatus,
  formatCoordinatesLabel,
} from '../../services/location/foregroundLocation';
import {
  ensureMicrophonePermission,
  startWebSpeechRecognition,
  transcribeRecordedAudio,
  type WebSpeechSession,
} from '../../services/speech/speechAdapter';
import {
  createIdempotencyKey,
  submitOrQueueReport,
} from '../../services/storage/submissionQueue';
import {
  hasSosDraftProgress,
  useReportingStore,
} from '../../store/useReportingStore';
import { useTransientUiStore } from '../../store/useTransientUiStore';
import { colors, radii, spacing, touchTargets } from '../../theme';
import type { RootStackParamList } from '../../types/navigation';
import type { ReportPayload } from '../../types/reporting';
import { sanitizeShortText } from '../../utils/reportValidation';

export type QuickVictimSOSProps = NativeStackScreenProps<
  RootStackParamList,
  'QuickVictimSOS'
>;

export const QuickVictimSOSScreen: React.FC<QuickVictimSOSProps> = ({
  navigation,
}) => {
  // Persisted reporting domain state
  const language = useReportingStore((s) => s.language);
  const toggleLanguage = useReportingStore((s) => s.toggleLanguage);
  const sosDraft = useReportingStore((s) => s.sosDraft);
  const toggleManualLocation = useReportingStore(
    (s) => s.toggleSosManualLocation,
  );
  const setCustomLocationText = useReportingStore(
    (s) => s.setSosCustomLocationText,
  );
  const toggleOptionalAnswer = useReportingStore(
    (s) => s.toggleSosOptionalAnswer,
  );
  const setSosVoiceNote = useReportingStore((s) => s.setSosVoiceNote);
  const setSosVoiceTranscript = useReportingStore(
    (s) => s.setSosVoiceTranscript,
  );
  const discardSosDraft = useReportingStore((s) => s.discardSosDraft);
  const setLastSubmission = useReportingStore((s) => s.setLastSubmission);

  // Separate transient UI state
  const gpsState = useTransientUiStore((s) => s.gpsState);
  const locationReading = useTransientUiStore((s) => s.locationReading);
  const setLocationReading = useTransientUiStore((s) => s.setLocationReading);
  const connectivityState = useTransientUiStore((s) => s.connectivityState);
  const toggleConnectivityState = useTransientUiStore(
    (s) => s.toggleConnectivityState,
  );
  const isMicRecording = useTransientUiStore((s) => s.isSosMicRecording);
  const setMicRecording = useTransientUiStore((s) => s.setSosMicRecording);
  const isSubmitting = useTransientUiStore((s) => s.isSubmitting);
  const setIsSubmitting = useTransientUiStore((s) => s.setIsSubmitting);
  const resetTransientCapture = useTransientUiStore(
    (s) => s.resetTransientCapture,
  );

  // Screen-local transient dialog state
  const [discardDialogVisible, setDiscardDialogVisible] = useState(false);
  const [liveTranscript, setLiveTranscript] = useState('');
  const [voiceFeedback, setVoiceFeedback] = useState<string | null>(null);
  const [rationaleMode, setRationaleMode] = useState<
    'rationale' | 'permanently_denied' | 'services_disabled' | null
  >(null);

  const audioRecorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const webSpeechSessionRef = useRef<WebSpeechSession | null>(null);
  const activeSpeechSessionIdRef = useRef(0);
  const allowExitRef = useRef(false);
  const pendingBackActionRef = useRef<(() => void) | null>(null);

  const t = STRINGS[language];

  const abortWebSpeech = useCallback(() => {
    activeSpeechSessionIdRef.current += 1;
    webSpeechSessionRef.current?.abort();
    webSpeechSessionRef.current = null;
    setLiveTranscript('');
  }, []);

  useFocusEffect(
    useCallback(() => {
      allowExitRef.current = false;
      void checkForegroundLocationStatus().then((reading) => {
        setLocationReading(reading);
      });
      return () => {
        abortWebSpeech();
        resetTransientCapture();
      };
    }, [abortWebSpeech, resetTransientCapture, setLocationReading]),
  );

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState !== 'active') {
        abortWebSpeech();
        resetTransientCapture();
      }
    });
    return () => subscription.remove();
  }, [abortWebSpeech, resetTransientCapture]);

  useEffect(() => {
    const unsubscribe = navigation.addListener('beforeRemove', (event) => {
      if (allowExitRef.current || !hasSosDraftProgress(sosDraft)) {
        return;
      }

      event.preventDefault();
      pendingBackActionRef.current = () =>
        navigation.dispatch(event.data.action);
      setDiscardDialogVisible(true);
    });

    return unsubscribe;
  }, [navigation, sosDraft]);

  useFocusEffect(
    useCallback(() => {
      const onHardwareBack = () => {
        if (discardDialogVisible) {
          setDiscardDialogVisible(false);
          return true;
        }
        if (hasSosDraftProgress(sosDraft)) {
          pendingBackActionRef.current = () => navigation.goBack();
          setDiscardDialogVisible(true);
          return true;
        }
        return false;
      };

      const sub = BackHandler.addEventListener(
        'hardwareBackPress',
        onHardwareBack,
      );
      return () => sub.remove();
    }, [discardDialogVisible, navigation, sosDraft]),
  );

  const handleKeepEditing = () => {
    pendingBackActionRef.current = null;
    setDiscardDialogVisible(false);
  };

  const handleSaveAndExit = () => {
    allowExitRef.current = true;
    setDiscardDialogVisible(false);
    abortWebSpeech();
    resetTransientCapture();
    if (pendingBackActionRef.current) {
      pendingBackActionRef.current();
      pendingBackActionRef.current = null;
    } else {
      navigation.goBack();
    }
  };

  const handleDiscardAndExit = () => {
    allowExitRef.current = true;
    discardSosDraft();
    setDiscardDialogVisible(false);
    abortWebSpeech();
    resetTransientCapture();
    if (pendingBackActionRef.current) {
      pendingBackActionRef.current();
      pendingBackActionRef.current = null;
    } else {
      navigation.goBack();
    }
  };

  const handleGpsChipPress = async () => {
    if (!locationReading || locationReading.status === 'denied') {
      setRationaleMode('rationale');
      return;
    }
    if (locationReading.status === 'permanently_denied') {
      setRationaleMode('permanently_denied');
      return;
    }
    if (locationReading.status === 'services_disabled') {
      setRationaleMode('services_disabled');
      return;
    }
    const reading = await captureForegroundLocation();
    setLocationReading(reading);
  };

  const handleAllowLocationFromRationale = async () => {
    setRationaleMode(null);
    const reading = await captureForegroundLocation();
    setLocationReading(reading);
    if (reading.status === 'permanently_denied') {
      setRationaleMode('permanently_denied');
    } else if (reading.status === 'services_disabled') {
      setRationaleMode('services_disabled');
    }
  };

  const handleToggleVoiceNote = async () => {
    if (Platform.OS === 'web') {
      if (!isMicRecording) {
        setVoiceFeedback(null);
        setLiveTranscript('');
        const sessionId = ++activeSpeechSessionIdRef.current;
        const session = await startWebSpeechRecognition({
          language,
          onInterimResult: (text) => {
            if (activeSpeechSessionIdRef.current !== sessionId) return;
            setLiveTranscript(text);
          },
          onFinalResult: (transcript) => {
            if (activeSpeechSessionIdRef.current !== sessionId) return;
            const cleaned = sanitizeShortText(transcript);
            if (cleaned) {
              setSosVoiceTranscript(cleaned);
              setSosVoiceNote(true);
            }
            setVoiceFeedback(null);
          },
          onError: (message) => {
            if (activeSpeechSessionIdRef.current !== sessionId) return;
            setVoiceFeedback(message);
          },
          onEnd: () => {
            if (activeSpeechSessionIdRef.current !== sessionId) return;
            webSpeechSessionRef.current = null;
            setMicRecording(false);
            setLiveTranscript('');
          },
        });
        if (session && activeSpeechSessionIdRef.current === sessionId) {
          webSpeechSessionRef.current = session;
          setMicRecording(true);
          setSosVoiceNote(true);
        } else {
          session?.abort();
          if (activeSpeechSessionIdRef.current === sessionId) {
            setMicRecording(false);
          }
        }
        return;
      }

      webSpeechSessionRef.current?.stop();
      return;
    }

    if (!isMicRecording) {
      setVoiceFeedback(null);
      const perm = await ensureMicrophonePermission(language);
      if (!perm.granted) {
        setVoiceFeedback(perm.message);
        return;
      }
      try {
        await audioRecorder.prepareToRecordAsync();
        audioRecorder.record();
        setMicRecording(true);
        setSosVoiceNote(true);
      } catch {
        setVoiceFeedback(t.sos.q3Sub);
      }
      return;
    }

    setMicRecording(false);
    try {
      await audioRecorder.stop();
    } catch {
      // Recorder may already be stopped
    }

    const stt = await transcribeRecordedAudio(audioRecorder.uri, language);
    if (stt.ok && stt.transcript) {
      setSosVoiceTranscript(stt.transcript);
      setVoiceFeedback(null);
    } else {
      setVoiceFeedback(stt.message);
    }
  };

  // Immediate SOS submission: zero confirmation modal, zero prerequisite questions,
  // never blocked by denied GPS, denied mic, or offline state.
  const handleSendSosNow = async () => {
    if (isSubmitting) {
      return;
    }

    const activeSpokenFallback =
      !sosDraft.voiceTranscript && isMicRecording && liveTranscript.trim().length > 0
        ? sanitizeShortText(liveTranscript, 240)
        : '';
    abortWebSpeech();
    setMicRecording(false);

    setIsSubmitting(true);
    try {
      const reading =
        locationReading?.status === 'ready'
          ? locationReading
          : await captureForegroundLocation(1500);
      setLocationReading(reading);

      const combinedManualLocation = [
        sosDraft.selectedManualLocation,
        sanitizeShortText(sosDraft.customLocationText, 200),
      ]
        .filter((part) => part.length > 0)
        .join(' • ');

      const locationPayload = buildLocationPayload(
        reading,
        combinedManualLocation,
      );

      const sanitizedTranscript =
        sanitizeShortText(sosDraft.voiceTranscript, 240) || activeSpokenFallback;
      const answeredCount =
        (sosDraft.trappedAnswer ? 1 : 0) +
        (sosDraft.injuredAnswer ? 1 : 0) +
        (sosDraft.hasVoiceNote || sanitizedTranscript.length > 0 ? 1 : 0) +
        (combinedManualLocation.length > 0 ? 1 : 0);

      const coordLabel = formatCoordinatesLabel(reading);
      const locationLabel =
        combinedManualLocation ||
        coordLabel ||
        (reading.status === 'ready' ? t.sos.gpsLocked : t.sos.gpsDenied);

      const payload: ReportPayload = {
        idempotencyKey: createIdempotencyKey(),
        reportType: 'sos',
        language,
        clientTimestampIso: new Date().toISOString(),
        location: locationPayload,
        sosOptionalDetails: {
          trapped: sosDraft.trappedAnswer,
          injured: sosDraft.injuredAnswer,
          hasVoiceNote: sosDraft.hasVoiceNote || sanitizedTranscript.length > 0,
          voiceTranscript:
            sanitizedTranscript.length > 0 ? sanitizedTranscript : undefined,
        },
      };

      const snapshot = await submitOrQueueReport({
        payload,
        locationLabel,
        answeredCount,
        forceOffline: connectivityState === 'offline',
      });

      allowExitRef.current = true;
      resetTransientCapture();
      setLastSubmission(snapshot);
      discardSosDraft();
      navigation.replace('SubmissionResult', { snapshot });
    } finally {
      setIsSubmitting(false);
    }
  };

  const coordLabel = locationReading
    ? formatCoordinatesLabel(locationReading)
    : '';

  return (
    <ScreenShell>
      <AppHeader
        variant="tactical"
        language={language}
        onToggleLanguage={toggleLanguage}
        onBackPress={() => navigation.goBack()}
        backAccessibilityLabel={t.common.backToHomeA11y}
        connectivityState={connectivityState}
        connectivityLabel={
          connectivityState === 'offline' ? t.common.offline : t.common.online
        }
        onToggleConnectivity={toggleConnectivityState}
        brandTitle={t.common.brand}
        compactLangLabel={t.common.switchLangLabel}
      />

      {/* Immediate SOS Hero Section */}
      <View style={styles.sosHeroSection}>
        <NaitraText
          variant="displayLgMobile"
          color={colors.onSurface}
          lang={language}
        >
          {t.sos.heading}
        </NaitraText>

        <Pressable
          testID="sos-send-now-btn"
          disabled={isSubmitting}
          onPress={() => {
            void handleSendSosNow();
          }}
          accessibilityRole="button"
          accessibilityLabel={t.sos.sendSos}
          accessibilityState={{ disabled: isSubmitting }}
          style={({ pressed }) => [
            styles.sendSosButton,
            isSubmitting && styles.submittingOpacity,
            pressed && !isSubmitting && styles.pressedScale,
          ]}
        >
          <MaterialIcons name="sos" size={30} color={colors.onEmergency} />
          <NaitraText
            variant="headlineMd"
            color={colors.onEmergency}
            lang={language}
          >
            {isSubmitting ? t.sos.sendingSos : t.sos.sendSos}
          </NaitraText>
        </Pressable>

        <NaitraText
          variant="bodyMd"
          color={colors.onSurfaceVariant}
          lang={language}
          style={styles.centerText}
        >
          {t.sos.instantNote}
        </NaitraText>
      </View>

      {/* GPS Status & Manual Location Fallback */}
      <SurfaceCard variant="elevated" padding="lg">
        <View style={styles.gpsHeaderRow}>
          <StatusChip
            testID="sos-gps-pill"
            label={gpsState === 'ready' ? t.sos.gpsLocked : t.sos.gpsDenied}
            tone={gpsState === 'ready' ? 'success' : 'warning'}
            iconName={gpsState === 'ready' ? 'my-location' : 'location-off'}
            onPress={() => {
              void handleGpsChipPress();
            }}
            mono={false}
            lang={language}
          />
          <NaitraText
            variant="labelSm"
            color={colors.onSurfaceVariant}
            lang={language}
          >
            {gpsState === 'ready' ? t.sos.gpsHintOk : t.sos.gpsHintDenied}
          </NaitraText>
        </View>

        {gpsState === 'ready' ? (
          <View style={styles.gpsInfoBox} testID="sos-gps-ok-box">
            <NaitraText
              variant="titleMd"
              color={colors.onSurface}
              lang={language}
            >
              {coordLabel || t.sos.gpsPendingValue}
            </NaitraText>
            <NaitraText
              variant="monoSm"
              color={colors.onSurfaceVariant}
              lang={language}
            >
              {t.sos.gpsPendingSub}
            </NaitraText>
          </View>
        ) : (
          <View testID="sos-gps-denied-box">
            <NaitraText
              variant="bodyMd"
              color={colors.onWarningContainer}
              lang={language}
            >
              {t.sos.gpsDeniedMsg}
            </NaitraText>
          </View>
        )}

        <View style={styles.manualLocDivider}>
          <NaitraText
            variant="labelSm"
            color={colors.onSurfaceVariant}
            lang={language}
          >
            {t.sos.kmLabel}
          </NaitraText>

          <View style={styles.gridThree}>
            {SOS_MANUAL_LOCATION_CHIPS.kmMarkers.map((km) => (
              <View key={km} style={styles.gridItemThree}>
                <SelectableChip
                  testID={`sos-loc-${km.replace(/\s+/g, '-')}`}
                  label={km}
                  selected={sosDraft.selectedManualLocation === km}
                  onPress={() => toggleManualLocation(km)}
                  variant="compact"
                  mono
                />
              </View>
            ))}
          </View>

          <View style={styles.gridTwo}>
            {SOS_MANUAL_LOCATION_CHIPS.tollPlazas.map((plaza) => (
              <View key={plaza} style={styles.gridItemTwo}>
                <SelectableChip
                  testID={`sos-loc-${plaza.replace(/\s+/g, '-')}`}
                  label={plaza}
                  selected={sosDraft.selectedManualLocation === plaza}
                  onPress={() => toggleManualLocation(plaza)}
                  variant="compact"
                />
              </View>
            ))}
          </View>

          <TextInputField
            inputTestID="sos-custom-location-input"
            label={t.sos.customLocLabel}
            placeholder={t.sos.customLocPlaceholder}
            value={sosDraft.customLocationText}
            onChangeText={setCustomLocationText}
            lang={language}
          />
        </View>
      </SurfaceCard>

      {/* Optional Quick Details (3 cards, zero blocking) */}
      <View style={styles.optionalSection}>
        <NaitraText
          variant="labelSm"
          color={colors.onSurfaceVariant}
          lang={language}
        >
          {t.sos.optHeading}
        </NaitraText>

        {/* Optional Q1: Trapped? */}
        <SurfaceCard variant="elevated" padding="lg">
          <NaitraText variant="titleMd" color={colors.onSurface} lang={language}>
            {t.sos.q1}
          </NaitraText>
          <View style={styles.gridTwo}>
            <View style={styles.gridItemTwo}>
              <SelectableChip
                testID="sos-trapped-yes"
                label={t.sos.yes}
                selected={sosDraft.trappedAnswer === 'Yes'}
                onPress={() => toggleOptionalAnswer('trappedAnswer', 'Yes')}
                variant="binary"
                lang={language}
              />
            </View>
            <View style={styles.gridItemTwo}>
              <SelectableChip
                testID="sos-trapped-no"
                label={t.sos.no}
                selected={sosDraft.trappedAnswer === 'No'}
                onPress={() => toggleOptionalAnswer('trappedAnswer', 'No')}
                variant="binary"
                lang={language}
              />
            </View>
          </View>
        </SurfaceCard>

        {/* Optional Q2: Injured? */}
        <SurfaceCard variant="elevated" padding="lg">
          <NaitraText variant="titleMd" color={colors.onSurface} lang={language}>
            {t.sos.q2}
          </NaitraText>
          <View style={styles.gridTwo}>
            <View style={styles.gridItemTwo}>
              <SelectableChip
                testID="sos-injured-yes"
                label={t.sos.yes}
                selected={sosDraft.injuredAnswer === 'Yes'}
                onPress={() => toggleOptionalAnswer('injuredAnswer', 'Yes')}
                variant="binary"
                lang={language}
              />
            </View>
            <View style={styles.gridItemTwo}>
              <SelectableChip
                testID="sos-injured-no"
                label={t.sos.no}
                selected={sosDraft.injuredAnswer === 'No'}
                onPress={() => toggleOptionalAnswer('injuredAnswer', 'No')}
                variant="binary"
                lang={language}
              />
            </View>
          </View>
        </SurfaceCard>

        {/* Optional Q3: Voice / Short Note */}
        <SurfaceCard variant="elevated" padding="lg">
          <View style={styles.voiceRow}>
            <View style={styles.voiceTextCol}>
              <NaitraText
                variant="titleMd"
                color={colors.onSurface}
                lang={language}
              >
                {t.sos.q3}
              </NaitraText>
              <NaitraText
                testID="sos-voice-status"
                variant="bodyMd"
                color={colors.onSurfaceVariant}
                lang={language}
              >
                {isMicRecording
                  ? liveTranscript ||
                    (language === 'hi'
                      ? 'सुन रहे हैं... बोलना पूरा होने पर रोकें।'
                      : 'Listening... tap Done Listening when finished.')
                  : (voiceFeedback ?? t.sos.q3Sub)}
              </NaitraText>
            </View>
            <ActionButton
              testID="sos-mic-btn"
              label={
                isMicRecording
                  ? language === 'hi'
                    ? 'बोलना पूरा हुआ'
                    : 'Done Listening'
                  : t.sos.speak
              }
              iconName={isMicRecording ? 'stop' : 'mic'}
              onPress={() => {
                void handleToggleVoiceNote();
              }}
              variant={isMicRecording ? 'destructive' : 'primary'}
              lang={language}
            />
          </View>

          <TextInputField
            inputTestID="sos-voice-note-input"
            label={t.sos.q3}
            placeholder={t.sos.q3Placeholder}
            value={sosDraft.voiceTranscript}
            onChangeText={setSosVoiceTranscript}
            lang={language}
          />
        </SurfaceCard>
      </View>

      <DiscardDraftDialog
        visible={discardDialogVisible}
        title={t.sos.discardTitle}
        message={t.sos.discardMessage}
        keepEditingLabel={t.sos.keepEditing}
        saveAndExitLabel={t.sos.saveAndExit}
        discardAndExitLabel={t.sos.discardAndExit}
        onKeepEditing={handleKeepEditing}
        onSaveAndExit={handleSaveAndExit}
        onDiscardAndExit={handleDiscardAndExit}
        lang={language}
      />

      <LocationRationaleDialog
        visible={rationaleMode !== null}
        mode={rationaleMode ?? 'rationale'}
        onAllowLocation={() => {
          void handleAllowLocationFromRationale();
        }}
        onDismiss={() => setRationaleMode(null)}
        lang={language}
      />
    </ScreenShell>
  );
};

const styles = StyleSheet.create({
  sosHeroSection: {
    gap: spacing.gutterMd,
  },
  sendSosButton: {
    width: '100%',
    minHeight: touchTargets.sendSosHero,
    borderRadius: radii.xl,
    backgroundColor: colors.emergency,
    borderWidth: 1,
    borderColor: colors.emergency,
    paddingHorizontal: spacing.gutterXl,
    paddingVertical: spacing.gutterLg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.gutterMd,
  },
  submittingOpacity: {
    opacity: 0.7,
  },
  pressedScale: {
    opacity: 0.92,
    transform: [{ scale: 0.98 }],
  },
  centerText: {
    textAlign: 'center',
  },
  gpsHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.gutterSm,
  },
  gpsInfoBox: {
    gap: 2,
  },
  manualLocDivider: {
    gap: spacing.gutterSm,
    paddingTop: spacing.gutterSm,
    borderTopWidth: 1,
    borderTopColor: colors.outlineVariant,
  },
  gridThree: {
    flexDirection: 'row',
    gap: spacing.gutterSm,
  },
  gridItemThree: {
    flex: 1,
  },
  gridTwo: {
    flexDirection: 'row',
    gap: spacing.gutterSm,
  },
  gridItemTwo: {
    flex: 1,
  },
  optionalSection: {
    gap: spacing.gutterMd,
    paddingBottom: spacing.gutterLg,
  },
  voiceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.gutterMd,
  },
  voiceTextCol: {
    flex: 1,
    gap: spacing.gutterXs,
  },
});
