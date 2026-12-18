import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';

import { ActionButton, NaitraText, StatusBanner, StatusChip } from '../../components';
import { fetchIncidentById, type NearbyIncident } from '../../services/api/incidentsApi';
import { colors, radii, spacing } from '../../theme';
import type { LanguageCode } from '../../types/reporting';

export interface IncidentDetailModalProps {
  incidentId: string | null;
  initialIncident?: NearbyIncident | null;
  onClose: () => void;
  lang: LanguageCode;
}

export const IncidentDetailModal: React.FC<IncidentDetailModalProps> = ({
  incidentId,
  initialIncident,
  onClose,
  lang,
}) => {
  const isHi = lang === 'hi';
  const [fetchedRecord, setFetchedRecord] = useState<{
    id: string;
    incident: NearbyIncident | null;
    error: string | null;
  } | null>(null);

  useEffect(() => {
    if (!incidentId) {
      return;
    }

    let active = true;
    void fetchIncidentById(incidentId)
      .then((res) => {
        if (!active) {
          return;
        }
        if (res.ok) {
          setFetchedRecord({ id: incidentId, incident: res.incident, error: null });
        } else {
          setFetchedRecord({
            id: incidentId,
            incident: null,
            error: initialIncident ? null : res.message,
          });
        }
      })
      .catch(() => {
        if (active && !initialIncident) {
          setFetchedRecord({
            id: incidentId,
            incident: null,
            error: 'Unable to load incident details.',
          });
        }
      });

    return () => {
      active = false;
    };
  }, [incidentId, initialIncident]);

  const matchingFetch =
    incidentId && fetchedRecord?.id === incidentId ? fetchedRecord : null;
  const incident = matchingFetch?.incident ?? initialIncident ?? null;
  const errorMsg = matchingFetch?.error ?? null;
  const loading = Boolean(incidentId) && !matchingFetch && !initialIncident;

  return (
    <Modal
      visible={Boolean(incidentId)}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <Pressable style={styles.overlay} onPress={onClose}>
        <Pressable
          style={styles.card}
          onPress={(e) => e.stopPropagation()}
          accessibilityViewIsModal
        >
          <View style={styles.header}>
            <NaitraText variant="headlineMd" color={colors.onSurface} lang={lang}>
              {isHi ? 'घटना विवरण' : 'Incident Alert'}
            </NaitraText>
            {incident ? (
              <StatusChip
                label={
                  incident.verified
                    ? isHi
                      ? 'सत्यापित'
                      : 'Verified'
                    : isHi
                      ? 'असत्यापित / समीक्षाधीन'
                      : 'Unverified'
                }
                tone={incident.verified ? 'success' : 'warning'}
                mono={false}
                lang={lang}
              />
            ) : null}
          </View>

          {loading ? (
            <ActivityIndicator size="small" color={colors.primary} />
          ) : null}

          {errorMsg ? (
            <StatusBanner
              tone="warning"
              iconName="info-outline"
              title={errorMsg}
              lang={lang}
            />
          ) : null}

          {incident ? (
            <ScrollView style={styles.scroll} contentContainerStyle={styles.body}>
              <NaitraText variant="titleLg" color={colors.onSurface} lang={lang}>
                {incident.title}
              </NaitraText>

              <View style={styles.metaChips}>
                <StatusChip label={incident.id} tone="neutral" mono />
                {incident.status ? (
                  <StatusChip label={incident.status} tone="primary" mono />
                ) : null}
                {incident.hasVictimSOS ? (
                  <StatusChip label="VICTIM SOS" tone="emergency" mono />
                ) : null}
                {incident.locationUnknown ? (
                  <StatusChip label="LOCATION UNKNOWN" tone="warning" mono />
                ) : null}
                {incident.severity ? (
                  <StatusChip
                    label={incident.severity}
                    tone={
                      incident.severity === 'CRITICAL' || incident.severity === 'HIGH'
                        ? 'emergency'
                        : 'warning'
                    }
                    mono
                  />
                ) : null}
              </View>

              {incident.highway ? (
                <NaitraText variant="monoSm" color={colors.onSurfaceVariant}>
                  {incident.highway}
                </NaitraText>
              ) : null}
              {incident.summary ? (
                <NaitraText variant="bodyMd" color={colors.onSurfaceVariant} lang={lang}>
                  {incident.summary}
                </NaitraText>
              ) : null}

              {typeof incident.safeSpeedKmph === 'number' ? (
                <NaitraText variant="monoSm" color={colors.onSurface}>
                  {isHi
                    ? `सुरक्षित गति: ${incident.safeSpeedKmph} km/h`
                    : `Recommended safe speed: ${incident.safeSpeedKmph} km/h`}
                </NaitraText>
              ) : null}
              {incident.upstreamWarningZone ? (
                <NaitraText variant="monoSm" color={colors.onSurfaceVariant}>
                  {isHi
                    ? `चेतावनी क्षेत्र: ${incident.upstreamWarningZone}`
                    : `Upstream warning zone: ${incident.upstreamWarningZone}`}
                </NaitraText>
              ) : null}
              {incident.dispatchedUnits && incident.dispatchedUnits.length > 0 ? (
                <NaitraText variant="monoSm" color={colors.onSurfaceVariant}>
                  {isHi
                    ? `भेजी गई इकाइयाँ: ${incident.dispatchedUnits.join(', ')}`
                    : `Dispatched units: ${incident.dispatchedUnits.join(', ')}`}
                </NaitraText>
              ) : null}

              {incident.reporterBreakdown ? (
                <NaitraText variant="monoSm" color={colors.onSurfaceVariant}>
                  {`${isHi ? 'रिपोर्टर:' : 'Reporters:'} ${Object.entries(
                    incident.reporterBreakdown,
                  )
                    .filter(([, count]) => count > 0)
                    .map(([k, count]) => `${k}: ${count}`)
                    .join(' • ')}`}
                </NaitraText>
              ) : null}

              {incident.reports && incident.reports.length > 0 ? (
                <View style={styles.reportsBlock}>
                  <NaitraText variant="monoSm" color={colors.onSurfaceVariant}>
                    {isHi
                      ? `संबद्ध रिपोर्ट (${incident.reports.length})`
                      : `MERGED REPORTS (${incident.reports.length})`}
                  </NaitraText>
                  {incident.reports.map((rep) => (
                    <View key={rep.reportId} style={styles.reportItem}>
                      <NaitraText variant="monoSm" color={colors.onPrimaryContainer}>
                        {[
                          rep.reportId,
                          rep.reportingMode ?? rep.source,
                          rep.reporterType,
                        ]
                          .filter(Boolean)
                          .join(' • ')}
                      </NaitraText>
                      {rep.text ? (
                        <NaitraText variant="bodyMd" color={colors.onSurface} lang={lang}>
                          {rep.text}
                        </NaitraText>
                      ) : null}
                    </View>
                  ))}
                </View>
              ) : null}
            </ScrollView>
          ) : null}

          <ActionButton
            testID="incident-detail-close-btn"
            label={isHi ? 'बंद करें' : 'Close'}
            onPress={onClose}
            variant="primary"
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
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.gutterSm,
  },
  scroll: {
    flexGrow: 0,
  },
  body: {
    gap: spacing.gutterSm,
  },
  metaChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.gutterXs,
  },
  reportsBlock: {
    gap: spacing.gutterXs,
    paddingTop: spacing.gutterSm,
    borderTopWidth: 1,
    borderTopColor: colors.outlineVariant,
  },
  reportItem: {
    padding: spacing.gutterSm,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceContainer,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    gap: 2,
  },
});
