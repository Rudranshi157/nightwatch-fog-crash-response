import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import React, { useCallback, useState } from 'react';
import { BackHandler, StyleSheet, View } from 'react-native';

import {
  ActionButton,
  AppHeader,
  NaitraText,
  ScreenShell,
  StatusBanner,
  StatusChip,
  SurfaceCard,
} from '../../components';
import { STRINGS } from '../../constants/strings';
import { retryQueuedSubmission } from '../../services/storage/submissionQueue';
import { useReportingStore } from '../../store/useReportingStore';
import { useTransientUiStore } from '../../store/useTransientUiStore';
import { colors, radii, spacing } from '../../theme';
import type { RootStackParamList } from '../../types/navigation';
import type { SubmissionSnapshot } from '../../types/reporting';

export type SubmissionResultProps = NativeStackScreenProps<
  RootStackParamList,
  'SubmissionResult'
>;

const formatTimestamp = (iso: string): string => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
};

export const SubmissionResultScreen: React.FC<SubmissionResultProps> = ({
  navigation,
  route,
}) => {
  const language = useReportingStore((s) => s.language);
  const toggleLanguage = useReportingStore((s) => s.toggleLanguage);
  const persistedLastSubmission = useReportingStore((s) => s.lastSubmission);
  const setLastSubmission = useReportingStore((s) => s.setLastSubmission);

  const connectivityState = useTransientUiStore((s) => s.connectivityState);
  const toggleConnectivityState = useTransientUiStore(
    (s) => s.toggleConnectivityState,
  );

  const initialSnapshot: SubmissionSnapshot = route.params?.snapshot ??
    persistedLastSubmission ?? {
      idempotencyKey: 'local-fallback',
      status: 'queued',
      mode: 'sos',
      answeredCount: 0,
      locationLabel: 'Location pending',
      timestampIso: new Date().toISOString(),
      retryCount: 0,
      backendStatusLabel: 'QUEUED_LOCALLY',
    };

  const [snapshot, setSnapshot] = useState<SubmissionSnapshot>(initialSnapshot);
  const [isRetrying, setIsRetrying] = useState(false);
  const t = STRINGS[language];

  const handleReturnHome = useCallback(() => {
    setLastSubmission(null);
    navigation.reset({
      index: 0,
      routes: [{ name: 'EmergencyHome' }],
    });
  }, [navigation, setLastSubmission]);

  useFocusEffect(
    useCallback(() => {
      const onHardwareBack = () => {
        handleReturnHome();
        return true;
      };
      const sub = BackHandler.addEventListener(
        'hardwareBackPress',
        onHardwareBack,
      );
      return () => sub.remove();
    }, [handleReturnHome]),
  );

  const statusVisual = (() => {
    switch (snapshot.status) {
      case 'submitted':
        return {
          circleBg: colors.successContainer,
          circleBorder: colors.success,
          iconColor: colors.onSuccessContainer,
          iconName: 'check-circle' as const,
          heading: t.result.submittedHeading,
          sub: t.result.submittedSub,
          badgeTone: 'warning' as const,
          badgeLabel: snapshot.backendStatusLabel,
        };
      case 'failed':
        return {
          circleBg: colors.emergencyContainer,
          circleBorder: colors.emergency,
          iconColor: colors.onEmergencyContainer,
          iconName: 'error' as const,
          heading: t.result.failedHeading,
          sub: snapshot.errorMessage ?? t.result.failedSub,
          badgeTone: 'emergency' as const,
          badgeLabel: 'FAILED' as const,
        };
      case 'queued':
      default:
        return {
          circleBg: colors.warningContainer,
          circleBorder: colors.warning,
          iconColor: colors.onWarningContainer,
          iconName: 'schedule-send' as const,
          heading: t.result.queuedHeading,
          sub: t.result.queuedSub,
          badgeTone: 'warning' as const,
          badgeLabel: 'QUEUED_LOCALLY' as const,
        };
    }
  })();

  const handleRetryAction = async () => {
    if (isRetrying) {
      return;
    }
    setIsRetrying(true);
    try {
      const next = await retryQueuedSubmission(snapshot.idempotencyKey, {
        forceOffline: connectivityState === 'offline',
      });
      if (next) {
        setSnapshot(next);
        setLastSubmission(next);
      }
    } finally {
      setIsRetrying(false);
    }
  };

  const retrySubLabel = `${t.result.retryStatusPrefix}: ${snapshot.retryCount}${
    snapshot.errorMessage ? ` • ${snapshot.errorMessage}` : ''
  }`;

  return (
    <ScreenShell contentContainerStyle={styles.shellContent}>
      <AppHeader
        variant="result"
        language={language}
        onToggleLanguage={toggleLanguage}
        connectivityState={connectivityState}
        connectivityLabel={
          connectivityState === 'offline' ? t.common.offline : t.common.online
        }
        onToggleConnectivity={toggleConnectivityState}
        brandTitle={t.common.brand}
        compactLangLabel={t.common.switchLangLabel}
      />

      <View style={styles.main}>
        {/* Status Visual + Calm Explanation */}
        <View style={styles.statusHero}>
          <View
            testID="result-status-circle"
            style={[
              styles.statusCircle,
              {
                backgroundColor: statusVisual.circleBg,
                borderColor: statusVisual.circleBorder,
              },
            ]}
          >
            <MaterialIcons
              name={statusVisual.iconName}
              size={38}
              color={statusVisual.iconColor}
            />
          </View>

          <NaitraText
            testID="result-heading"
            variant="headlineLg"
            color={colors.onSurface}
            lang={language}
            style={styles.centerText}
          >
            {statusVisual.heading}
          </NaitraText>

          <NaitraText
            testID="result-subtitle"
            variant="bodyMd"
            color={colors.onSurfaceVariant}
            lang={language}
            style={styles.centerText}
          >
            {statusVisual.sub}
          </NaitraText>
        </View>

        {/* Offline / Queued Banner with Idempotent Retry */}
        {snapshot.status === 'queued' ? (
          <StatusBanner
            testID="result-offline-banner"
            tone="warning"
            iconName="cloud-off"
            title={t.result.offlineTitle}
            subtitle={retrySubLabel}
            actionLabel={isRetrying ? t.result.retryingBtn : t.result.retryBtn}
            onActionPress={() => {
              void handleRetryAction();
            }}
            lang={language}
          />
        ) : null}

        {/* Submission Details Card */}
        <SurfaceCard variant="elevated" padding="xl">
          <View style={styles.cardHeader}>
            <NaitraText
              variant="titleMd"
              color={colors.onSurface}
              lang={language}
              style={styles.flexOne}
            >
              {t.result.cardTitle}
            </NaitraText>
            <StatusChip
              testID="result-status-badge"
              label={statusVisual.badgeLabel}
              tone={statusVisual.badgeTone}
              pill
              mono
            />
          </View>

          <View style={styles.detailsGrid}>
            <View style={styles.detailHalf}>
              <NaitraText
                variant="labelSm"
                color={colors.onSurfaceVariant}
                lang={language}
              >
                {t.result.lblReportId}
              </NaitraText>
              <NaitraText
                testID="result-report-id"
                variant="monoMd"
                color={colors.onSurface}
                tabularNums
              >
                {snapshot.reportId ?? t.result.notAssignedYet}
              </NaitraText>
            </View>

            <View style={styles.detailHalf}>
              <NaitraText
                variant="labelSm"
                color={colors.onSurfaceVariant}
                lang={language}
              >
                {t.result.lblIncidentId}
              </NaitraText>
              <NaitraText
                testID="result-incident-id"
                variant="monoMd"
                color={colors.onSurface}
                tabularNums
              >
                {snapshot.incidentId ?? t.result.notAssignedYet}
              </NaitraText>
            </View>

            <View style={styles.detailHalf}>
              <NaitraText
                variant="labelSm"
                color={colors.onSurfaceVariant}
                lang={language}
              >
                {t.result.lblSource}
              </NaitraText>
              <NaitraText
                testID="result-mode-value"
                variant="bodyMd"
                color={colors.onSurface}
                lang={language}
              >
                {snapshot.mode === 'sos' ? t.result.modeSos : t.result.modeEye}
              </NaitraText>
            </View>

            <View style={styles.detailHalf}>
              <NaitraText
                variant="labelSm"
                color={colors.onSurfaceVariant}
                lang={language}
              >
                {t.result.lblTimestamp}
              </NaitraText>
              <NaitraText
                variant="monoSm"
                color={colors.onSurface}
                tabularNums
              >
                {formatTimestamp(snapshot.timestampIso)}
              </NaitraText>
            </View>

            <View style={styles.detailFull}>
              <NaitraText
                variant="labelSm"
                color={colors.onSurfaceVariant}
                lang={language}
              >
                {t.result.lblLocation}
              </NaitraText>
              <NaitraText
                testID="result-location-value"
                variant="bodyMd"
                color={colors.onSurface}
                lang={language}
              >
                {`${snapshot.locationLabel} • ${snapshot.answeredCount} ${t.result.answeredWord}`}
              </NaitraText>
            </View>
          </View>
        </SurfaceCard>
      </View>

      <View style={styles.footer}>
        <ActionButton
          testID="result-return-home-btn"
          label={t.result.returnHome}
          onPress={handleReturnHome}
          variant="primary"
          fullWidth
          lang={language}
        />
      </View>
    </ScreenShell>
  );
};

const styles = StyleSheet.create({
  shellContent: {
    justifyContent: 'space-between',
  },
  main: {
    flex: 1,
    justifyContent: 'center',
    gap: spacing.gutterLg,
  },
  statusHero: {
    alignItems: 'center',
    gap: spacing.gutterMd,
  },
  statusCircle: {
    width: 80,
    height: 80,
    borderRadius: radii.full,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerText: {
    textAlign: 'center',
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.gutterSm,
    paddingBottom: spacing.gutterSm,
    borderBottomWidth: 1,
    borderBottomColor: colors.outlineVariant,
  },
  flexOne: {
    flex: 1,
  },
  detailsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    rowGap: spacing.gutterMd,
    columnGap: spacing.gutterSm,
  },
  detailHalf: {
    width: '48%',
    gap: spacing.gutterXs,
  },
  detailFull: {
    width: '100%',
    gap: spacing.gutterXs,
    paddingTop: spacing.gutterXs,
    borderTopWidth: 1,
    borderTopColor: colors.outlineVariant,
  },
  footer: {
    paddingTop: spacing.gutterSm,
  },
});
