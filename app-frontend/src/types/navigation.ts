import type { SubmissionSnapshot } from './reporting';

export const PRIMARY_ROUTE_NAMES = [
  'EmergencyHome',
  'DetailedEyewitnessReporting',
  'QuickVictimSOS',
  'SubmissionResult',
] as const;

export type PrimaryRouteName = (typeof PRIMARY_ROUTE_NAMES)[number];

export type RootStackParamList = {
  EmergencyHome: undefined;
  DetailedEyewitnessReporting: undefined;
  QuickVictimSOS: undefined;
  SubmissionResult: {
    snapshot: SubmissionSnapshot;
  };
};
