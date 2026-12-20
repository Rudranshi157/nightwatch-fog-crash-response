import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { RecordingPresets, useAudioRecorder } from 'expo-audio';
import React, { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import {
  Animated,
  AppState,
  BackHandler,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';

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
import { EYEWITNESS_QUESTIONS } from '../../constants/eyewitnessQuestions';
import { STRINGS } from '../../constants/strings';
import {
  buildLocationPayload,
  captureForegroundLocation,
  checkForegroundLocationStatus,
  formatCoordinatesLabel,
} from '../../services/location/foregroundLocation';
import {
  ensureMicrophonePermission,
  getSpeechUnavailableMessage,
  speakPrompt,
  startWebSpeechRecognition,
  stopSpeakingPrompt,
  transcribeRecordedAudio,
  type WebSpeechSession,
} from '../../services/speech/speechAdapter';
import {
  createIdempotencyKey,
  submitOrQueueReport,
} from '../../services/storage/submissionQueue';
import {
  hasEyewitnessDraftProgress,
  useReportingStore,
} from '../../store/useReportingStore';
import { useTransientUiStore } from '../../store/useTransientUiStore';
import { colors, radii, spacing, touchTargets } from '../../theme';
import type { RootStackParamList } from '../../types/navigation';
import type { ReportPayload } from '../../types/reporting';
import { sanitizeShortText } from '../../utils/reportValidation';

export type DetailedEyewitnessReportingProps = NativeStackScreenProps<
  RootStackParamList,
  'DetailedEyewitnessReporting'
>;

const WAVEFORM_BASE_HEIGHTS = [12, 24, 32, 20, 36, 24, 16];

export const DetailedEyewitnessReportingScreen: React.FC<
  DetailedEyewitnessReportingProps
> = ({ navigation }) => {
  // Persisted reporting domain state
  const language = useReportingStore((s) => s.language);
  const toggleLanguage = useReportingStore((s) => s.toggleLanguage);
  const draft = useReportingStore((s) => s.eyewitnessDraft);
  const setQuestionIndex = useReportingStore((s) => s.setEyewitnessQuestionIndex);
  const setAnswer = useReportingStore((s) => s.setEyewitnessAnswer);
  const setReviewOpen = useReportingStore((s) => s.setEyewitnessReviewOpen);
  const discardDraft = useReportingStore((s) => s.discardEyewitnessDraft);
  const setLastSubmission = useReportingStore((s) => s.setLastSubmission);

  // Separate transient UI state
  const gpsState = useTransientUiStore((s) => s.gpsState);
  const locationReading = useTransientUiStore((s) => s.locationReading);
  const setLocationReading = useTransientUiStore((s) => s.setLocationReading);
  const connectivityState = useTransientUiStore((s) => s.connectivityState);
  const toggleConnectivityState = useTransientUiStore(
    (s) => s.toggleConnectivityState,
  );
  const isListening = useTransientUiStore((s) => s.isEyewitnessListening);
  const setListening = useTransientUiStore((s) => s.setEyewitnessListening);
  const isSubmitting = useTransientUiStore((s) => s.isSubmitting);
  const setIsSubmitting = useTransientUiStore((s) => s.setIsSubmitting);
  const resetTransientCapture = useTransientUiStore(
    (s) => s.resetTransientCapture,
  );

  // Screen-local transient UI state
  const [manualInput, setManualInput] = useState('');
  const [liveTranscript, setLiveTranscript] = useState('');
  const [voiceFeedback, setVoiceFeedback] = useState<string | null>(null);
  const [discardDialogVisible, setDiscardDialogVisible] = useState(false);
  const [rationaleMode, setRationaleMode] = useState<
    'rationale' | 'permanently_denied' | 'services_disabled' | null
  >(null);
  const [isRepeatHighlighted, setIsRepeatHighlighted] = useState(false);

  const audioRecorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const webSpeechSessionRef = useRef<WebSpeechSession | null>(null);
  const activeSpeechSessionIdRef = useRef(0);
  const manualInputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const allowExitRef = useRef(false);
  const pendingBackActionRef = useRef<(() => void) | null>(null);
  const [waveValues] = useState(() =>
    WAVEFORM_BASE_HEIGHTS.map(() => new Animated.Value(0.45)),
  );

  const t = STRINGS[language];
  const currentIndex = draft.currentQuestionIndex;
  const currentQuestion = EYEWITNESS_QUESTIONS[currentIndex];
  const currentAnswer = draft.answers[currentIndex];
  const progressPercent = Math.round(
    ((currentIndex + 1) / EYEWITNESS_QUESTIONS.length) * 100,
  );
  const chips =
    language === 'hi' ? currentQuestion.chipsHi : currentQuestion.chipsEn;

  useFocusEffect(
    useCallback(() => {
      allowExitRef.current = false;
      void checkForegroundLocationStatus().then((reading) => {
        setLocationReading(reading);
      });
      return () => {
        activeSpeechSessionIdRef.current += 1;
        webSpeechSessionRef.current?.abort();
        webSpeechSessionRef.current = null;
        void stopSpeakingPrompt();
        resetTransientCapture();
      };
    }, [resetTransientCapture, setLocationReading]),
  );

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState !== 'active') {
        activeSpeechSessionIdRef.current += 1;
        webSpeechSessionRef.current?.abort();
        webSpeechSessionRef.current = null;
        void stopSpeakingPrompt();
        resetTransientCapture();
      }
    });
    return () => subscription.remove();
  }, [resetTransientCapture]);

  useEffect(() => {
    if (!isListening) {
      waveValues.forEach((val) => val.setValue(0.45));
      return;
    }

    const animations = waveValues.map((val, idx) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(idx * 65),
          Animated.timing(val, {
            toValue: 1,
            duration: 320,
            useNativeDriver: true,
          }),
          Animated.timing(val, {
            toValue: 0.3,
            duration: 320,
            useNativeDriver: true,
          }),
        ]),
      ),
    );

    animations.forEach((anim) => anim.start());
    return () => {
      animations.forEach((anim) => anim.stop());
    };
  }, [isListening, waveValues]);

  useEffect(() => {
    const unsubscribe = navigation.addListener('beforeRemove', (event) => {
      if (allowExitRef.current) {
        return;
      }

      if (draft.isReviewOpen) {
        event.preventDefault();
        setReviewOpen(false);
        return;
      }

      if (!hasEyewitnessDraftProgress(draft)) {
        return;
      }

      event.preventDefault();
      pendingBackActionRef.current = () =>
        navigation.dispatch(event.data.action);
      setDiscardDialogVisible(true);
    });

    return unsubscribe;
  }, [draft, navigation, setReviewOpen]);

  useFocusEffect(
    useCallback(() => {
      const onHardwareBack = () => {
        if (discardDialogVisible) {
          setDiscardDialogVisible(false);
          return true;
        }
        if (draft.isReviewOpen) {
          setReviewOpen(false);
          return true;
        }
        if (hasEyewitnessDraftProgress(draft)) {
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
    }, [discardDialogVisible, draft, navigation, setReviewOpen]),
  );

  const handleHeaderBack = () => {
    if (draft.isReviewOpen) {
      setReviewOpen(false);
      return;
    }
    navigation.goBack();
  };

  const handleKeepEditing = () => {
    pendingBackActionRef.current = null;
    setDiscardDialogVisible(false);
  };

  const handleSaveAndExit = () => {
    allowExitRef.current = true;
    setDiscardDialogVisible(false);
    void stopSpeakingPrompt();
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
    discardDraft();
    setManualInput('');
    setVoiceFeedback(null);
    setDiscardDialogVisible(false);
    void stopSpeakingPrompt();
    resetTransientCapture();
    if (pendingBackActionRef.current) {
      pendingBackActionRef.current();
      pendingBackActionRef.current = null;
    } else {
      navigation.goBack();
    }
  };

  const advanceOrOpenReview = () => {
    activeSpeechSessionIdRef.current += 1;
    webSpeechSessionRef.current?.abort();
    webSpeechSessionRef.current = null;
    setListening(false);
    setLiveTranscript('');
    setVoiceFeedback(null);
    void stopSpeakingPrompt();
    if (currentIndex < EYEWITNESS_QUESTIONS.length - 1) {
      setQuestionIndex(currentIndex + 1);
    } else {
      setReviewOpen(true);
    }
  };

  const handleSelectChip = (choice: string) => {
    setAnswer(currentIndex, choice);
    setManualInput('');
    advanceOrOpenReview();
  };

  const handleSaveManual = () => {
    const trimmed = sanitizeShortText(manualInput);
    if (trimmed.length > 0) {
      setAnswer(currentIndex, trimmed);
      setManualInput('');
    } else if (isListening && liveTranscript.trim().length > 0 && !currentAnswer) {
      const spoken = sanitizeShortText(liveTranscript);
      if (spoken.length > 0) {
        setAnswer(currentIndex, spoken);
      }
    }
    advanceOrOpenReview();
  };

  const handlePrevious = () => {
    if (currentIndex > 0) {
      activeSpeechSessionIdRef.current += 1;
      webSpeechSessionRef.current?.abort();
      webSpeechSessionRef.current = null;
      setListening(false);
      setManualInput('');
      setLiveTranscript('');
      setVoiceFeedback(null);
      void stopSpeakingPrompt();
      setQuestionIndex(currentIndex - 1);
    }
  };

  const handleDontKnow = () => {
    setAnswer(currentIndex, t.eyewitness.dontKnow);
    setManualInput('');
    advanceOrOpenReview();
  };

  const handleSkip = () => {
    setManualInput('');
    advanceOrOpenReview();
  };

  const handleToggleMic = async () => {
    if (Platform.OS === 'web') {
      if (!isListening) {
        setVoiceFeedback(null);
        setLiveTranscript('');
        const targetIndex = currentIndex;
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
              setAnswer(targetIndex, cleaned);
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
            setListening(false);
            setLiveTranscript('');
          },
        });
        if (session && activeSpeechSessionIdRef.current === sessionId) {
          webSpeechSessionRef.current = session;
          setListening(true);
        } else {
          session?.abort();
          if (activeSpeechSessionIdRef.current === sessionId) {
            setListening(false);
          }
        }
        return;
      }

      webSpeechSessionRef.current?.stop();
      return;
    }

    if (!isListening) {
      setVoiceFeedback(null);
      const perm = await ensureMicrophonePermission(language);
      if (!perm.granted) {
        setVoiceFeedback(perm.message);
        return;
      }

      try {
        await audioRecorder.prepareToRecordAsync();
        audioRecorder.record();
        setListening(true);
      } catch {
        setVoiceFeedback(getSpeechUnavailableMessage(language));
      }
      return;
    }

    setListening(false);
    try {
      await audioRecorder.stop();
    } catch {
      // Recorder may already be stopped
    }

    const stt = await transcribeRecordedAudio(audioRecorder.uri, language);
    if (stt.ok && stt.transcript) {
      setAnswer(currentIndex, stt.transcript);
      setVoiceFeedback(null);
    } else {
      setVoiceFeedback(stt.message);
    }
  };

  const handleRepeat = () => {
    setIsRepeatHighlighted(true);
    setTimeout(() => setIsRepeatHighlighted(false), 180);
    const spoken = language === 'hi' ? currentQuestion.hi : currentQuestion.en;
    void speakPrompt(spoken, language);
  };

  const handleEditTranscript = () => {
    if (currentAnswer) {
      setManualInput(currentAnswer);
    }
    manualInputRef.current?.focus();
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

  const handleSubmitReport = async () => {
    if (isSubmitting) {
      return;
    }

    setIsSubmitting(true);
    try {
      const reading =
        locationReading?.status === 'ready'
          ? locationReading
          : await captureForegroundLocation(1500);
      setLocationReading(reading);

      const eyewitnessAnswers: Record<string, string> = {};
      Object.entries(draft.answers).forEach(([idxStr, val]) => {
        const question = EYEWITNESS_QUESTIONS[Number(idxStr)];
        if (question && val.trim().length > 0) {
          eyewitnessAnswers[question.id] = sanitizeShortText(val);
        }
      });

      const locationPayload = buildLocationPayload(
        reading,
        eyewitnessAnswers['location-spot'] ?? eyewitnessAnswers['highway-name'],
      );
      const coordLabel = formatCoordinatesLabel(reading);
      const locationLabel =
        coordLabel ||
        eyewitnessAnswers['highway-name'] ||
        eyewitnessAnswers['location-spot'] ||
        (reading.status === 'ready'
          ? t.eyewitness.gpsOk
          : t.eyewitness.gpsDenied);

      const payload: ReportPayload = {
        idempotencyKey: createIdempotencyKey(),
        reportType: 'eyewitness',
        language,
        clientTimestampIso: new Date().toISOString(),
        location: locationPayload,
        eyewitnessAnswers,
      };

      const snapshot = await submitOrQueueReport({
        payload,
        locationLabel,
        answeredCount: Object.keys(eyewitnessAnswers).length,
        forceOffline: connectivityState === 'offline',
      });

      allowExitRef.current = true;
      void stopSpeakingPrompt();
      resetTransientCapture();
      setLastSubmission(snapshot);
      discardDraft();
      navigation.replace('SubmissionResult', { snapshot });
    } finally {
      setIsSubmitting(false);
    }
  };

  const answeredIndices = Object.keys(draft.answers)
    .map((key) => Number(key))
    .sort((a, b) => a - b);

  const transcriptDisplay = isListening
    ? liveTranscript ||
      (language === 'hi'
        ? 'सुन रहे हैं... रोकने के लिए फिर टैप करें।'
        : 'Listening... tap Stop when finished.')
    : (voiceFeedback ?? currentAnswer ?? t.eyewitness.transcriptIdle);

  return (
    <ScreenShell>
      <AppHeader
        variant="tactical"
        language={language}
        onToggleLanguage={toggleLanguage}
        onBackPress={handleHeaderBack}
        backAccessibilityLabel={t.common.backToHomeA11y}
        gpsState={gpsState}
        gpsLabel={
          gpsState === 'ready' ? t.eyewitness.gpsOk : t.eyewitness.gpsDenied
        }
        onToggleGps={() => {
          void handleGpsChipPress();
        }}
        connectivityState={connectivityState}
        connectivityLabel={
          connectivityState === 'offline' ? t.common.offline : t.common.online
        }
        onToggleConnectivity={toggleConnectivityState}
        brandTitle={t.common.brand}
        compactLangLabel={t.common.switchLangLabel}
      />

      {/* Telemetry Progress Header */}
      <View style={styles.progressSection}>
        <View style={styles.progressTopRow}>
          <StatusChip
            testID="eyewitness-step-counter"
            label={`${currentIndex + 1} ${t.eyewitness.of} ${EYEWITNESS_QUESTIONS.length}`}
            tone="primary"
            mono
          />
          <ActionButton
            testID="eyewitness-stop-review-btn"
            label={t.eyewitness.stopReview}
            onPress={() => {
              setListening(false);
              setReviewOpen(true);
            }}
            variant="secondary"
            compact
            lang={language}
          />
        </View>

        <View
          style={styles.progressTrack}
          accessibilityRole="progressbar"
          accessibilityValue={{
            min: 1,
            max: EYEWITNESS_QUESTIONS.length,
            now: currentIndex + 1,
          }}
        >
          <View
            style={[styles.progressFill, { width: `${progressPercent}%` }]}
          />
        </View>
      </View>

      {!draft.isReviewOpen ? (
        <View style={styles.wizardView} testID="eyewitness-wizard-view">
          {/* Spoken Question Card */}
          <SurfaceCard variant="elevated" accentPrimaryLeft padding="xl">
            <View style={styles.questionHeaderRow}>
              <StatusChip
                label={t.eyewitness.spokenPrompt}
                tone="primary"
                uppercase
                lang={language}
              />
              <ActionButton
                testID="eyewitness-repeat-btn"
                label={t.eyewitness.repeat}
                iconName="volume-up"
                onPress={handleRepeat}
                variant="secondary"
                compact
                lang={language}
              />
            </View>

            <NaitraText
              testID="eyewitness-question-text"
              variant="headlineLg"
              color={colors.onSurface}
              lang={language}
              style={isRepeatHighlighted ? styles.repeatPulse : undefined}
            >
              {language === 'hi' ? currentQuestion.hi : currentQuestion.en}
            </NaitraText>
          </SurfaceCard>

          {/* Voice / Microphone + Waveform + Live Transcript Module */}
          <SurfaceCard variant="elevated" padding="lg">
            <View style={styles.micRow}>
              <ActionButton
                testID="eyewitness-mic-btn"
                label={
                  isListening
                    ? language === 'hi'
                      ? 'बोलना पूरा हुआ'
                      : 'Done Listening'
                    : t.eyewitness.tapSpeak
                }
                iconName={isListening ? 'stop' : 'mic'}
                onPress={() => {
                  void handleToggleMic();
                }}
                variant={isListening ? 'destructive' : 'primary'}
                lang={language}
              />

              <View
                style={styles.waveformRow}
                accessibilityLabel="Audio waveform"
              >
                {WAVEFORM_BASE_HEIGHTS.map((height, idx) => (
                  <Animated.View
                    key={idx}
                    style={[
                      styles.waveBar,
                      {
                        height,
                        backgroundColor: isListening
                          ? colors.primary
                          : colors.primaryContainer,
                        transform: [{ scaleY: waveValues[idx] }],
                      },
                    ]}
                  />
                ))}
              </View>
            </View>

            <View style={styles.transcriptBox}>
              <View style={styles.transcriptTextCol}>
                <NaitraText
                  variant="monoSm"
                  color={colors.onSurfaceVariant}
                  lang={language}
                  style={styles.uppercase}
                >
                  {isListening
                    ? t.eyewitness.listening
                    : t.eyewitness.liveTranscript}
                </NaitraText>
                <NaitraText
                  testID="eyewitness-transcript-text"
                  variant="bodyMd"
                  color={colors.onSurface}
                  lang={language}
                >
                  {transcriptDisplay}
                </NaitraText>
              </View>

              <ActionButton
                testID="eyewitness-edit-btn"
                label={t.eyewitness.edit}
                iconName="edit"
                onPress={handleEditTranscript}
                variant="secondary"
                compact
                lang={language}
              />
            </View>
          </SurfaceCard>

          {/* Quick-Answer Chips */}
          <View style={styles.sectionBlock}>
            <NaitraText
              variant="monoSm"
              color={colors.onSurfaceVariant}
              lang={language}
              style={styles.uppercase}
            >
              {t.eyewitness.quickLabel}
            </NaitraText>
            <View style={styles.chipsList}>
              {chips.map((choice, idx) => (
                <SelectableChip
                  key={choice}
                  testID={`eyewitness-chip-${idx}`}
                  label={choice}
                  selected={currentAnswer === choice}
                  onPress={() => handleSelectChip(choice)}
                  lang={language}
                />
              ))}
            </View>
          </View>

          {/* Manual Text Input */}
          <TextInputField
            ref={manualInputRef}
            testID="eyewitness-manual-input-wrap"
            inputTestID="eyewitness-manual-input"
            actionTestID="eyewitness-next-btn"
            label={t.eyewitness.manualLabel}
            placeholder={t.eyewitness.manualPlaceholder}
            value={manualInput}
            onChangeText={setManualInput}
            returnKeyType="next"
            onSubmitEditing={handleSaveManual}
            actionLabel={t.eyewitness.next}
            onActionPress={handleSaveManual}
            lang={language}
          />

          {/* Bottom Wizard Controls */}
          <View style={styles.bottomControls}>
            <View style={styles.controlCol}>
              <ActionButton
                testID="eyewitness-prev-btn"
                label={t.eyewitness.prev}
                onPress={handlePrevious}
                variant="secondary"
                disabled={currentIndex === 0}
                fullWidth
                lang={language}
              />
            </View>
            <View style={styles.controlCol}>
              <ActionButton
                testID="eyewitness-dontknow-btn"
                label={t.eyewitness.dontKnow}
                onPress={handleDontKnow}
                variant="secondary"
                fullWidth
                lang={language}
              />
            </View>
            <View style={styles.controlCol}>
              <ActionButton
                testID="eyewitness-skip-btn"
                label={t.eyewitness.skip}
                onPress={handleSkip}
                variant="secondary"
                fullWidth
                lang={language}
              />
            </View>
          </View>
        </View>
      ) : (
        <View style={styles.reviewView} testID="eyewitness-review-view">
          <View style={styles.reviewHeader}>
            <NaitraText
              variant="headlineMd"
              color={colors.onSurface}
              lang={language}
            >
              {t.eyewitness.reviewHeading}
            </NaitraText>
            <NaitraText
              variant="bodyMd"
              color={colors.onSurfaceVariant}
              lang={language}
            >
              {t.eyewitness.reviewSub}
            </NaitraText>
            <NaitraText
              variant="monoSm"
              color={colors.onPrimaryContainer}
              lang={language}
            >
              {t.eyewitness.optionalNote}
            </NaitraText>

            <View style={styles.reviewList}>
              {answeredIndices.length === 0 ? (
                <SurfaceCard variant="elevated" padding="lg">
                  <NaitraText
                    variant="bodyMd"
                    color={colors.onSurfaceVariant}
                    lang={language}
                  >
                    {t.eyewitness.reviewEmpty}
                  </NaitraText>
                </SurfaceCard>
              ) : (
                answeredIndices.map((idx) => {
                  const q = EYEWITNESS_QUESTIONS[idx];
                  const qLabel = language === 'hi' ? q.hi : q.en;
                  return (
                    <Pressable
                      key={q.id}
                      testID={`review-item-${idx}`}
                      onPress={() => {
                        setQuestionIndex(idx);
                        setReviewOpen(false);
                      }}
                      style={({ pressed }) => [
                        styles.reviewItem,
                        pressed && styles.reviewItemPressed,
                      ]}
                    >
                      <View style={styles.reviewItemText}>
                        <NaitraText
                          variant="labelSm"
                          color={colors.onSurfaceVariant}
                          lang={language}
                        >
                          {`Q${idx + 1}: ${qLabel}`}
                        </NaitraText>
                        <NaitraText
                          variant="titleMd"
                          color={colors.onSurface}
                          lang={language}
                        >
                          {draft.answers[idx]}
                        </NaitraText>
                      </View>
                      <MaterialIcons
                        name="edit"
                        size={18}
                        color={colors.onSurfaceVariant}
                      />
                    </Pressable>
                  );
                })
              )}
            </View>
          </View>

          <View style={styles.reviewActions}>
            <ActionButton
              testID="eyewitness-submit-final-btn"
              label={
                isSubmitting
                  ? t.eyewitness.submittingFinal
                  : t.eyewitness.submitFinal
              }
              onPress={() => {
                void handleSubmitReport();
              }}
              disabled={isSubmitting}
              variant="primary"
              fullWidth
              lang={language}
            />
            <ActionButton
              testID="eyewitness-back-questions-btn"
              label={t.eyewitness.backQuestions}
              onPress={() => setReviewOpen(false)}
              disabled={isSubmitting}
              variant="secondary"
              fullWidth
              lang={language}
            />
          </View>
        </View>
      )}

      <DiscardDraftDialog
        visible={discardDialogVisible}
        title={t.eyewitness.discardTitle}
        message={t.eyewitness.discardMessage}
        keepEditingLabel={t.eyewitness.keepEditing}
        saveAndExitLabel={t.eyewitness.saveAndExit}
        discardAndExitLabel={t.eyewitness.discardAndExit}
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
  progressSection: {
    gap: spacing.gutterSm,
  },
  progressTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.gutterSm,
  },
  progressTrack: {
    width: '100%',
    height: 6,
    borderRadius: radii.full,
    backgroundColor: colors.surfaceContainerHigh,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: radii.full,
    backgroundColor: colors.primary,
  },
  wizardView: {
    flex: 1,
    gap: spacing.gutterLg,
  },
  questionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.gutterSm,
  },
  repeatPulse: {
    opacity: 0.55,
  },
  micRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.gutterMd,
  },
  waveformRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 40,
    paddingHorizontal: spacing.gutterSm,
  },
  waveBar: {
    width: 6,
    borderRadius: radii.full,
  },
  transcriptBox: {
    borderRadius: radii.md,
    backgroundColor: colors.surfaceContainer,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    padding: spacing.gutterMd,
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.gutterSm,
  },
  transcriptTextCol: {
    flex: 1,
    gap: spacing.gutterXs,
  },
  uppercase: {
    textTransform: 'uppercase',
  },
  sectionBlock: {
    gap: spacing.gutterSm,
  },
  chipsList: {
    gap: spacing.gutterSm,
  },
  bottomControls: {
    flexDirection: 'row',
    gap: spacing.gutterSm,
    paddingTop: spacing.gutterXs,
  },
  controlCol: {
    flex: 1,
    minHeight: touchTargets.primary,
  },
  reviewView: {
    flex: 1,
    justifyContent: 'space-between',
    gap: spacing.gutterLg,
  },
  reviewHeader: {
    gap: spacing.gutterMd,
  },
  reviewList: {
    gap: spacing.gutterSm,
  },
  reviewItem: {
    borderRadius: radii.xl,
    backgroundColor: colors.surfaceContainerLow,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    padding: spacing.gutterMd,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.gutterSm,
  },
  reviewItemPressed: {
    backgroundColor: colors.surfaceContainerHigh,
  },
  reviewItemText: {
    flex: 1,
    gap: spacing.gutterXs,
  },
  reviewActions: {
    gap: spacing.gutterSm,
  },
});
