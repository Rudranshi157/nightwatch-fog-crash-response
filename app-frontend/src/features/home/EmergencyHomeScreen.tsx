import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import {
  ActionButton,
  AppHeader,
  HeroActionCard,
  LocationRationaleDialog,
  NaitraText,
  ScreenShell,
  StatusBanner,
  StatusChip,
  SurfaceCard,
} from '../../components';
import { EYEWITNESS_QUESTIONS } from '../../constants/eyewitnessQuestions';
import { STRINGS } from '../../constants/strings';
import { isBackendConfigured } from '../../config/env';
import {
  fetchFogConditions,
  type FogSegmentReading,
} from '../../services/api/fogApi';
import {
  checkBackendHealth,
  type BackendHealthResult,
} from '../../services/api/healthApi';
import {
  fetchNearbyIncidents,
  type NearbyIncident,
} from '../../services/api/incidentsApi';
import {
  fetchResponderReadiness,
  type ResponderSummary,
} from '../../services/api/respondersApi';
import {
  getAuthSessionMeta,
  subscribeAuthSessionExpired,
  type AuthSessionMeta,
} from '../../services/auth/authStorage';
import {
  captureForegroundLocation,
  checkForegroundLocationStatus,
  formatCoordinatesLabel,
} from '../../services/location/foregroundLocation';
import {
  flushPendingSubmissions,
  loadPendingSubmissions,
} from '../../services/storage/submissionQueue';
import {
  hasEyewitnessDraftProgress,
  useReportingStore,
} from '../../store/useReportingStore';
import { useTransientUiStore } from '../../store/useTransientUiStore';
import { colors, radii, spacing } from '../../theme';
import type { RootStackParamList } from '../../types/navigation';
import { AlertPreferencesModal } from './AlertPreferencesModal';
import { AuthSessionModal } from './AuthSessionModal';
import { CitizenInboxModal } from './CitizenInboxModal';
import { IncidentDetailModal } from './IncidentDetailModal';

export type EmergencyHomeProps = NativeStackScreenProps<
  RootStackParamList,
  'EmergencyHome'
>;

export const EmergencyHomeScreen: React.FC<EmergencyHomeProps> = ({
  navigation,
}) => {
  const language = useReportingStore((s) => s.language);
  const setLanguage = useReportingStore((s) => s.setLanguage);
  const eyewitnessDraft = useReportingStore((s) => s.eyewitnessDraft);
  const nearbyLocationConsent = useReportingStore(
    (s) => s.nearbyLocationConsent,
  );
  const setNearbyLocationConsent = useReportingStore(
    (s) => s.setNearbyLocationConsent,
  );

  const gpsState = useTransientUiStore((s) => s.gpsState);
  const locationReading = useTransientUiStore((s) => s.locationReading);
  const setLocationReading = useTransientUiStore((s) => s.setLocationReading);
  const connectivityState = useTransientUiStore((s) => s.connectivityState);
  const pendingNotifIncidentId = useTransientUiStore(
    (s) => s.pendingNotificationIncidentId,
  );
  const setPendingNotifIncidentId = useTransientUiStore(
    (s) => s.setPendingNotificationIncidentId,
  );

  const [pendingCount, setPendingCount] = useState(0);
  const [isFlushingQueue, setIsFlushingQueue] = useState(false);

  const [nearbyIncidents, setNearbyIncidents] = useState<NearbyIncident[]>([]);
  const [alertsLoading, setAlertsLoading] = useState(false);
  const [alertsStatusMsg, setAlertsStatusMsg] = useState<string | null>(null);
  const [consentDeclined, setConsentDeclined] = useState(false);
  const [fogSegments, setFogSegments] = useState<FogSegmentReading[]>([]);
  const [responderSummary, setResponderSummary] =
    useState<ResponderSummary | null>(null);
  const [healthStatus, setHealthStatus] = useState<BackendHealthResult | null>(
    null,
  );

  const [authSession, setAuthSession] = useState<AuthSessionMeta | null>(null);
  const [authModalVisible, setAuthModalVisible] = useState(false);
  const [prefsModalVisible, setPrefsModalVisible] = useState(false);
  const [inboxModalVisible, setInboxModalVisible] = useState(false);
  const [selectedIncident, setSelectedIncident] =
    useState<NearbyIncident | null>(null);
  const [selectedIncidentId, setSelectedIncidentId] = useState<string | null>(
    null,
  );
  const [rationaleMode, setRationaleMode] = useState<
    'rationale' | 'permanently_denied' | 'services_disabled' | null
  >(null);

  const t = STRINGS[language];
  const isHi = language === 'hi';
  const hasDraft = hasEyewitnessDraftProgress(eyewitnessDraft);
  const draftBadge = hasDraft
    ? `${t.home.eyeResumePrefix} • ${eyewitnessDraft.currentQuestionIndex + 1}/${EYEWITNESS_QUESTIONS.length}`
    : undefined;

  const loadAlerts = useCallback(
    async (
      coords?: { latitude: number; longitude: number },
      consentOverride?: boolean,
    ) => {
      const hasConsent = consentOverride ?? nearbyLocationConsent;
      if (!hasConsent) {
        setNearbyIncidents([]);
        setAlertsStatusMsg(null);
        return;
      }

      if (connectivityState === 'offline') {
        setAlertsStatusMsg(
          isHi
            ? 'ऑफ़लाइन होने के कारण अलर्ट अपडेट नहीं हो सकते।'
            : 'Offline — nearby alerts unavailable until connected.',
        );
        return;
      }

      if (!coords) {
        setNearbyIncidents([]);
        setAlertsStatusMsg(
          isHi
            ? 'आस-पास के अलर्ट के लिए GPS स्थान उपलब्ध नहीं है।'
            : 'Enable GPS to load nearby incident alerts.',
        );
        return;
      }

      setAlertsLoading(true);
      try {
        const res = await fetchNearbyIncidents({
          ...coords,
          locationConsent: true,
        });
        if (res.ok) {
          setNearbyIncidents(res.incidents.slice(0, 3));
          setAlertsStatusMsg(null);
        } else {
          setNearbyIncidents([]);
          setAlertsStatusMsg(
            res.reason === 'not_configured'
              ? t.home.nearbyAlertsEmpty
              : res.message,
          );
        }
      } finally {
        setAlertsLoading(false);
      }
    },
    [connectivityState, isHi, nearbyLocationConsent, t.home.nearbyAlertsEmpty],
  );

  const handleGrantLocationConsent = async () => {
    setConsentDeclined(false);
    setNearbyLocationConsent(true);
    let reading = locationReading;
    if (
      !reading ||
      reading.status !== 'ready' ||
      typeof reading.latitude !== 'number' ||
      typeof reading.longitude !== 'number'
    ) {
      reading = await captureForegroundLocation();
      setLocationReading(reading);
    }
    const coords =
      reading.status === 'ready' &&
      typeof reading.latitude === 'number' &&
      typeof reading.longitude === 'number'
        ? { latitude: reading.latitude, longitude: reading.longitude }
        : undefined;
    await loadAlerts(coords, true);
  };

  const handleDeclineLocationConsent = () => {
    setNearbyLocationConsent(false);
    setConsentDeclined(true);
    setNearbyIncidents([]);
    setAlertsStatusMsg(null);
  };

  const handleRevokeLocationConsent = () => {
    setNearbyLocationConsent(false);
    setConsentDeclined(false);
    setNearbyIncidents([]);
    setAlertsStatusMsg(null);
  };

  const loadBackendContext = useCallback(async () => {
    if (connectivityState === 'offline') {
      setHealthStatus(null);
      return;
    }

    const health = await checkBackendHealth();
    setHealthStatus(health);

    if (health.reachable) {
      const [fogRes, responderRes] = await Promise.all([
        fetchFogConditions(),
        fetchResponderReadiness(),
      ]);
      setFogSegments(fogRes.ok ? fogRes.segments.slice(0, 3) : []);
      setResponderSummary(responderRes.ok ? responderRes.summary : null);
    } else {
      setFogSegments([]);
      setResponderSummary(null);
    }
  }, [connectivityState]);

  useFocusEffect(
    useCallback(() => {
      let active = true;

      void getAuthSessionMeta().then((meta) => {
        if (active) {
          setAuthSession(meta);
        }
      });

      const unsubscribeExpired = subscribeAuthSessionExpired(() => {
        if (active) {
          setAuthSession(null);
        }
      });

      void loadPendingSubmissions().then((items) => {
        if (active) {
          setPendingCount(items.filter((i) => i.status === 'queued').length);
        }
      });

      void loadBackendContext();

      void checkForegroundLocationStatus().then((reading) => {
        if (!active) {
          return;
        }
        setLocationReading(reading);
        const coords =
          reading.status === 'ready' &&
          !reading.isStale &&
          typeof reading.latitude === 'number' &&
          typeof reading.longitude === 'number'
            ? { latitude: reading.latitude, longitude: reading.longitude }
            : undefined;
        void loadAlerts(coords);
      });

      return () => {
        active = false;
        unsubscribeExpired();
      };
    }, [loadAlerts, loadBackendContext, setLocationReading]),
  );

  const activeIncidentId = selectedIncidentId ?? pendingNotifIncidentId;
  const activeInitialIncident =
    selectedIncidentId !== null ? selectedIncident : null;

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
    const refreshed = await captureForegroundLocation();
    setLocationReading(refreshed);
  };

  const handleAllowLocationFromRationale = async () => {
    setRationaleMode(null);
    const reading = await captureForegroundLocation();
    setLocationReading(reading);
    if (reading.status === 'permanently_denied') {
      setRationaleMode('permanently_denied');
    } else if (reading.status === 'services_disabled') {
      setRationaleMode('services_disabled');
    } else if (
      reading.status === 'ready' &&
      typeof reading.latitude === 'number' &&
      typeof reading.longitude === 'number'
    ) {
      void loadAlerts({
        latitude: reading.latitude,
        longitude: reading.longitude,
      });
    }
  };

  const handleFlushQueue = async () => {
    setIsFlushingQueue(true);
    try {
      const result = await flushPendingSubmissions({
        forceOffline: connectivityState === 'offline',
      });
      setPendingCount(result.remainingCount);
    } finally {
      setIsFlushingQueue(false);
    }
  };

  const coordText =
    locationReading?.status === 'ready'
      ? formatCoordinatesLabel(locationReading)
      : '';
  const gpsPillLabel =
    gpsState === 'ready'
      ? coordText
        ? `${t.home.gpsReady} • ${coordText}`
        : t.home.gpsReady
      : t.home.gpsDenied;

  const backendConfigured = isBackendConfigured();
  const apiPillLabel = !backendConfigured
    ? isHi
      ? 'API सेट नहीं'
      : 'API Unset'
    : healthStatus?.reachable
      ? healthStatus.version
        ? `API v${healthStatus.version}`
        : isHi
          ? 'API ऑनलाइन'
          : 'API Online'
      : isHi
        ? 'API ऑफ़लाइन'
        : 'API Offline';
  const apiPillTone = !backendConfigured
    ? 'neutral'
    : healthStatus?.reachable
      ? 'success'
      : 'warning';
  const apiPillIcon = !backendConfigured
    ? 'cloud-queue'
    : healthStatus?.reachable
      ? 'cloud-done'
      : 'cloud-off';

  return (
    <ScreenShell contentContainerStyle={styles.shellContent}>
      <AppHeader
        variant="home"
        language={language}
        onSelectLanguage={setLanguage}
        brandTitle={t.common.brand}
        brandSubtitle={t.common.highwaySos}
      />

      <View style={styles.main}>
        <View style={styles.heroHeaderBlock}>
          <View style={styles.pillRow}>
            <StatusChip
              testID="home-gps-pill"
              label={gpsPillLabel}
              tone={gpsState === 'ready' ? 'success' : 'warning'}
              iconName={gpsState === 'ready' ? 'my-location' : 'location-off'}
              onPress={() => {
                void handleGpsChipPress();
              }}
              uppercase
              lang={language}
            />
            <StatusChip
              testID="home-api-status-pill"
              label={apiPillLabel}
              tone={apiPillTone}
              iconName={apiPillIcon}
              onPress={() => {
                void loadBackendContext();
                const coords =
                  locationReading?.status === 'ready' &&
                  typeof locationReading.latitude === 'number' &&
                  typeof locationReading.longitude === 'number'
                    ? {
                        latitude: locationReading.latitude,
                        longitude: locationReading.longitude,
                      }
                    : undefined;
                void loadAlerts(coords);
              }}
              lang={language}
            />
          </View>

          <NaitraText variant="displayLg" color={colors.onSurface} lang={language}>
            {t.home.heading}
          </NaitraText>

          <NaitraText
            variant="bodyLg"
            color={colors.onSurfaceVariant}
            lang={language}
          >
            {t.home.subtitle}
          </NaitraText>
        </View>

        {pendingCount > 0 ? (
          <StatusBanner
            testID="home-pending-queue-banner"
            tone="warning"
            iconName="cloud-off"
            title={`${t.home.pendingQueueTitle}: ${pendingCount}`}
            actionLabel={
              isFlushingQueue ? t.result.retryingBtn : t.home.pendingQueueAction
            }
            onActionPress={() => {
              if (!isFlushingQueue) {
                void handleFlushQueue();
              }
            }}
            lang={language}
          />
        ) : null}

        <View style={styles.actionsBlock}>
          <HeroActionCard
            testID="home-sos-button"
            title={t.home.sosTitle}
            subtitle={t.home.sosDesc}
            variant="emergency"
            iconName="sos"
            onPress={() => navigation.navigate('QuickVictimSOS')}
            lang={language}
          />

          <HeroActionCard
            testID="home-eyewitness-button"
            title={t.home.eyeTitle}
            subtitle={t.home.eyeDesc}
            badgeText={draftBadge}
            variant="primary"
            iconName="visibility"
            onPress={() => navigation.navigate('DetailedEyewitnessReporting')}
            lang={language}
          />
        </View>

        {/* Nearby Incident Alerts + Inline Citizen Account / Alert Preferences */}
        <SurfaceCard variant="elevated" padding="md" testID="home-nearby-alerts-card">
          <View style={styles.alertsHeader}>
            <NaitraText
              variant="monoSm"
              color={colors.onSurfaceVariant}
              lang={language}
            >
              {t.home.nearbyAlertsTitle}
            </NaitraText>

            <View style={styles.inlineControlsRow}>
              {nearbyLocationConsent ? (
                <StatusChip
                  testID="home-location-consent-revoke-btn"
                  label={isHi ? 'स्थान बंद करें' : 'Revoke Location'}
                  iconName="location-off"
                  tone="warning"
                  mono={false}
                  onPress={handleRevokeLocationConsent}
                  lang={language}
                />
              ) : null}
              <StatusChip
                testID="home-citizen-inbox-btn"
                label={isHi ? 'इनबॉक्स' : 'Inbox'}
                iconName="inbox"
                tone="neutral"
                mono={false}
                onPress={() => setInboxModalVisible(true)}
                lang={language}
              />
              <StatusChip
                testID="home-alerts-prefs-btn"
                label={isHi ? 'अलर्ट/SMS' : 'Alerts/SMS'}
                iconName="notifications-none"
                tone="neutral"
                mono={false}
                onPress={() => setPrefsModalVisible(true)}
                lang={language}
              />
              <StatusChip
                testID="home-auth-btn"
                label={
                  authSession
                    ? authSession.maskedPhone
                    : isHi
                      ? 'साइन इन'
                      : 'Sign In'
                }
                iconName={authSession ? 'verified-user' : 'person-outline'}
                tone={authSession ? 'primary' : 'neutral'}
                mono={Boolean(authSession)}
                onPress={() => setAuthModalVisible(true)}
                lang={language}
              />
            </View>
          </View>

          {!nearbyLocationConsent ? (
            <View testID="home-location-consent-prompt" style={styles.consentPrompt}>
              <NaitraText
                testID="home-location-consent-msg"
                variant="bodyMd"
                color={colors.onSurfaceVariant}
                lang={language}
              >
                {consentDeclined
                  ? isHi
                    ? 'आस-पास के अलर्ट के लिए स्थान साझा करना बंद है। आप कभी भी अनुमति दे सकते हैं।'
                    : 'Location sharing for nearby alerts is off. You can enable it anytime.'
                  : isHi
                    ? 'आस-पास के 10 किमी राजमार्ग दुर्घटना अलर्ट देखने के लिए अपना स्थान साझा करने की अनुमति दें।'
                    : 'Share your current location to retrieve nearby highway incident alerts within 10 km.'}
              </NaitraText>
              <View style={styles.inlineControlsRow}>
                <ActionButton
                  testID="home-location-consent-grant-btn"
                  label={isHi ? 'अलर्ट की अनुमति दें' : 'Allow Nearby Alerts'}
                  iconName="my-location"
                  onPress={() => {
                    void handleGrantLocationConsent();
                  }}
                  variant="primary"
                  compact
                  lang={language}
                />
                {!consentDeclined ? (
                  <ActionButton
                    testID="home-location-consent-decline-btn"
                    label={isHi ? 'अभी नहीं' : 'Not Now'}
                    onPress={handleDeclineLocationConsent}
                    variant="secondary"
                    compact
                    lang={language}
                  />
                ) : null}
              </View>
            </View>
          ) : alertsLoading ? (
            <ActivityIndicator size="small" color={colors.primary} />
          ) : nearbyIncidents.length > 0 ? (
            <View style={styles.incidentsList}>
              {nearbyIncidents.map((inc) => (
                <Pressable
                  key={inc.id}
                  testID={`nearby-incident-${inc.id}`}
                  onPress={() => {
                    setSelectedIncident(inc);
                    setSelectedIncidentId(inc.id);
                  }}
                  style={({ pressed }) => [
                    styles.incidentRow,
                    pressed && styles.incidentPressed,
                  ]}
                >
                  <View style={styles.incidentInfo}>
                    <NaitraText
                      variant="titleMd"
                      color={colors.onSurface}
                      lang={language}
                    >
                      {inc.title}
                    </NaitraText>
                    {inc.highway ? (
                      <NaitraText
                        variant="monoSm"
                        color={colors.onSurfaceVariant}
                      >
                        {inc.highway}
                      </NaitraText>
                    ) : null}
                    {inc.summary ? (
                      <NaitraText
                        variant="bodyMd"
                        color={colors.onSurfaceVariant}
                        lang={language}
                      >
                        {inc.summary}
                      </NaitraText>
                    ) : null}
                    {inc.status ? (
                      <NaitraText
                        variant="monoSm"
                        color={colors.onPrimaryContainer}
                      >
                        {[
                          inc.status,
                          inc.hasVictimSOS ? 'SOS' : '',
                          inc.locationUnknown ? 'LOC?' : '',
                        ]
                          .filter(Boolean)
                          .join(' • ')}
                      </NaitraText>
                    ) : null}
                  </View>
                  <StatusChip
                    label={
                      inc.verified
                        ? isHi
                          ? 'सत्यापित'
                          : 'Verified'
                        : isHi
                          ? 'असत्यापित'
                          : 'Unverified'
                    }
                    tone={inc.verified ? 'success' : 'warning'}
                    mono={false}
                    lang={language}
                  />
                </Pressable>
              ))}
            </View>
          ) : (
            <NaitraText
              variant="bodyMd"
              color={colors.onSurfaceVariant}
              lang={language}
            >
              {alertsStatusMsg ?? t.home.nearbyAlertsEmpty}
            </NaitraText>
          )}
        </SurfaceCard>

        {responderSummary && responderSummary.total > 0 ? (
          <SurfaceCard variant="elevated" padding="md" testID="home-responders-card">
            <View style={styles.incidentRow}>
              <View style={styles.incidentInfo}>
                <NaitraText
                  variant="monoSm"
                  color={colors.onSurfaceVariant}
                  lang={language}
                >
                  {isHi ? 'आपातकालीन इकाई उपलब्धता' : 'RESPONDER READINESS'}
                </NaitraText>
                <NaitraText
                  variant="bodyMd"
                  color={colors.onSurface}
                  lang={language}
                >
                  {Object.entries(responderSummary.byType)
                    .map(([type, counts]) => `${type}: ${counts.available}/${counts.total}`)
                    .join(' • ')}
                </NaitraText>
              </View>
              <StatusChip
                label={`${responderSummary.available}/${responderSummary.total} ${isHi ? 'उपलब्ध' : 'READY'}`}
                tone={responderSummary.available > 0 ? 'success' : 'warning'}
                mono
                lang={language}
              />
            </View>
          </SurfaceCard>
        ) : null}

        {fogSegments.length > 0 ? (
          <SurfaceCard variant="elevated" padding="md" testID="home-fog-card">
            <NaitraText
              variant="monoSm"
              color={colors.onSurfaceVariant}
              lang={language}
            >
              {isHi ? 'राजमार्ग दृश्यता / कोहरा' : 'HIGHWAY VISIBILITY / FOG'}
            </NaitraText>
            <View style={styles.incidentsList}>
              {fogSegments.map((seg) => {
                const fogTone =
                  seg.visibilityMeters < 50
                    ? 'emergency'
                    : seg.visibilityMeters < 200
                      ? 'warning'
                      : 'success';
                return (
                  <View
                    key={seg.segmentId}
                    testID={`fog-segment-${seg.segmentId}`}
                    style={styles.incidentRow}
                  >
                    <View style={styles.incidentInfo}>
                      <NaitraText
                        variant="titleMd"
                        color={colors.onSurface}
                        lang={language}
                      >
                        {seg.label}
                      </NaitraText>
                    </View>
                    <StatusChip
                      label={`${seg.visibilityMeters}m`}
                      tone={fogTone}
                      mono
                      lang={language}
                    />
                  </View>
                );
              })}
            </View>
          </SurfaceCard>
        ) : null}
      </View>

      <View style={styles.footer}>
        <NaitraText
          variant="monoSm"
          color={colors.onSurfaceVariant}
          lang={language}
          style={styles.footerNote}
        >
          {t.home.footerNote}
        </NaitraText>
        <NaitraText variant="monoSm" color={colors.onSurfaceVariant} tabularNums>
          {t.common.version}
        </NaitraText>
      </View>

      <LocationRationaleDialog
        visible={rationaleMode !== null}
        mode={rationaleMode ?? 'rationale'}
        onAllowLocation={() => {
          void handleAllowLocationFromRationale();
        }}
        onDismiss={() => setRationaleMode(null)}
        lang={language}
      />

      <AuthSessionModal
        visible={authModalVisible}
        session={authSession}
        onSessionChanged={(next) => {
          setAuthSession(next);
          if (!next) {
            setNearbyIncidents([]);
            setAlertsStatusMsg(null);
            setConsentDeclined(false);
          } else if (nearbyLocationConsent) {
            const coords =
              locationReading?.status === 'ready' &&
              !locationReading.isStale &&
              typeof locationReading.latitude === 'number' &&
              typeof locationReading.longitude === 'number'
                ? {
                    latitude: locationReading.latitude,
                    longitude: locationReading.longitude,
                  }
                : undefined;
            void loadAlerts(coords, true);
          }
        }}
        onClose={() => setAuthModalVisible(false)}
        lang={language}
      />

      <AlertPreferencesModal
        visible={prefsModalVisible}
        onClose={() => setPrefsModalVisible(false)}
        lang={language}
      />

      <CitizenInboxModal
        visible={inboxModalVisible}
        defaultRecipientId={authSession?.deviceId}
        onClose={() => setInboxModalVisible(false)}
        lang={language}
      />

      <IncidentDetailModal
        incidentId={activeIncidentId}
        initialIncident={activeInitialIncident}
        onClose={() => {
          setSelectedIncidentId(null);
          setSelectedIncident(null);
          setPendingNotifIncidentId(null);
        }}
        lang={language}
      />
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
    paddingVertical: spacing.gutterSm,
  },
  heroHeaderBlock: {
    gap: spacing.gutterMd,
  },
  pillRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: spacing.gutterXs,
  },
  actionsBlock: {
    gap: spacing.gutterMd,
  },
  alertsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: spacing.gutterSm,
  },
  inlineControlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.gutterXs,
  },
  consentPrompt: {
    gap: spacing.gutterSm,
  },
  incidentsList: {
    gap: spacing.gutterSm,
  },
  incidentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.gutterSm,
    padding: spacing.gutterSm,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceContainer,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
  },
  incidentPressed: {
    backgroundColor: colors.surfaceContainerHigh,
  },
  incidentInfo: {
    flex: 1,
    gap: 2,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.gutterSm,
    paddingTop: spacing.gutterMd,
    borderTopWidth: 1,
    borderTopColor: colors.outlineVariant,
  },
  footerNote: {
    flex: 1,
    textTransform: 'uppercase',
  },
});
