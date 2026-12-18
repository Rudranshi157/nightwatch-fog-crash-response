import type { ReportPayload } from './reporting';

export interface BackendReportResponse {
  reportId?: string;
  id?: string;
  incidentId?: string | null;
  status?: string;
  deduplicated?: boolean;
}

export type SubmitReportApiResult =
  | {
      ok: true;
      reportId?: string;
      incidentId?: string;
      backendStatus?: string;
      deduplicated?: boolean;
    }
  | {
      ok: false;
      reason: 'not_configured' | 'network_or_server' | 'rejected';
      retryable: boolean;
      statusCode?: number;
      message: string;
    };

export type ReportsApiAdapter = {
  submitReport: (payload: ReportPayload) => Promise<SubmitReportApiResult>;
};
