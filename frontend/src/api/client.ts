import type {
  ApproveIncidentInput,
  ApproveIncidentResponse,
  AuditEntry,
  FlaggedReporter,
  FogReading,
  HealthStatus,
  Incident,
  IncidentStatus,
  IncidentSummary,
  NotificationListResponse,
  NotificationRecipientType,
  NotificationStatus,
  PostReportInput,
  PostReportResponse,
  RejectIncidentInput,
  RejectIncidentResponse,
  ResendAlertsResponse,
  Responder,
  SimulatedRecipient,
  UpdateFogInput,
  UpdateStatusInput,
  VerifyResult,
} from "../types";
import { mockStore } from "../mock/store";
import { ApiError } from "./errors";

export { ApiError };

export const USE_MOCK = import.meta.env.VITE_USE_MOCK === "true";

const API_URL = (import.meta.env.VITE_API_URL || "http://localhost:3000").replace(/\/$/, "");
const OPERATOR_KEY = import.meta.env.VITE_OPERATOR_KEY || "operator-key";
const SIMULATOR_KEY = import.meta.env.VITE_SIMULATOR_KEY || OPERATOR_KEY;

async function request<T>(
  path: string,
  options: RequestInit & { apiKey?: string | null } = {}
): Promise<T> {
  const { apiKey = OPERATOR_KEY, headers, ...rest } = options;
  const reqHeaders = new Headers(headers);
  if (rest.body && !reqHeaders.has("content-type")) {
    reqHeaders.set("content-type", "application/json");
  }
  if (apiKey) {
    reqHeaders.set("x-api-key", apiKey);
  }

  const res = await fetch(`${API_URL}${path}`, {
    ...rest,
    headers: reqHeaders,
  });

  const text = await res.text();
  let data: Record<string, unknown> | null = null;
  if (text) {
    try {
      data = JSON.parse(text) as Record<string, unknown>;
    } catch {
      data = null;
    }
  }

  if (!res.ok) {
    const msg =
      (data && typeof data.error === "string" && data.error) ||
      (data && typeof data.message === "string" && data.message) ||
      res.statusText ||
      `HTTP ${res.status}`;
    throw new ApiError(res.status, msg, data);
  }

  return data as T;
}

export async function getHealth(): Promise<HealthStatus> {
  if (USE_MOCK) return mockStore.getHealth();
  return request<HealthStatus>("/health", { apiKey: null });
}

export async function postReport(input: PostReportInput): Promise<PostReportResponse> {
  if (USE_MOCK) return mockStore.postReport(input);
  return request<PostReportResponse>("/reports", {
    method: "POST",
    apiKey: SIMULATOR_KEY,
    body: JSON.stringify(input),
  });
}

export async function getIncidents(status?: IncidentStatus): Promise<IncidentSummary[]> {
  if (USE_MOCK) return mockStore.getIncidents(status);
  const query = status ? `?status=${encodeURIComponent(status)}` : "";
  return request<IncidentSummary[]>(`/incidents${query}`);
}

export async function getIncident(id: string): Promise<Incident> {
  if (USE_MOCK) return mockStore.getIncident(id);
  return request<Incident>(`/incidents/${encodeURIComponent(id)}`);
}

export async function approveIncident(
  id: string,
  body: ApproveIncidentInput
): Promise<ApproveIncidentResponse> {
  if (USE_MOCK) return mockStore.approveIncident(id, body);
  return request<ApproveIncidentResponse>(`/incidents/${encodeURIComponent(id)}/approve`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export async function rejectIncident(
  id: string,
  body: RejectIncidentInput
): Promise<RejectIncidentResponse> {
  if (USE_MOCK) return mockStore.rejectIncident(id, body);
  return request<RejectIncidentResponse>(`/incidents/${encodeURIComponent(id)}/reject`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export async function resendAlerts(
  id: string,
  operatorId: string
): Promise<ResendAlertsResponse> {
  if (USE_MOCK) return mockStore.resendAlerts(id, operatorId);
  return request<ResendAlertsResponse>(
    `/incidents/${encodeURIComponent(id)}/resend-alerts`,
    {
      method: "POST",
      body: JSON.stringify({ operatorId }),
    }
  );
}

export async function updateIncidentStatus(
  id: string,
  body: UpdateStatusInput
): Promise<Incident> {
  if (USE_MOCK) return mockStore.updateIncidentStatus(id, body);
  return request<Incident>(`/incidents/${encodeURIComponent(id)}/status`, {
    method: "PATCH",
    body: JSON.stringify(body),
  });
}

export async function getAudit(id: string): Promise<AuditEntry[]> {
  if (USE_MOCK) return mockStore.getAudit(id);
  return request<AuditEntry[]>(`/incidents/${encodeURIComponent(id)}/audit`);
}

export async function verifyAudit(id: string): Promise<VerifyResult> {
  if (USE_MOCK) return mockStore.verifyAudit(id);
  return request<VerifyResult>(`/incidents/${encodeURIComponent(id)}/audit/verify`);
}

export async function getResponders(): Promise<Responder[]> {
  if (USE_MOCK) return mockStore.getResponders();
  return request<Responder[]>("/responders");
}

export async function getFog(): Promise<FogReading[]> {
  if (USE_MOCK) return mockStore.getFog();
  return request<FogReading[]>("/fog");
}

export async function updateFog(body: UpdateFogInput): Promise<FogReading> {
  if (USE_MOCK) return mockStore.updateFog(body);
  return request<FogReading>("/fog", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export async function getFlagged(): Promise<FlaggedReporter[]> {
  if (USE_MOCK) return mockStore.getFlagged();
  return request<FlaggedReporter[]>("/flagged");
}

export async function getNotifications(filters?: {
  incidentId?: string;
  recipientType?: NotificationRecipientType;
  status?: NotificationStatus;
}): Promise<NotificationListResponse> {
  if (USE_MOCK) return mockStore.getNotifications(filters);
  const params = new URLSearchParams();
  if (filters?.incidentId) params.set("incidentId", filters.incidentId);
  if (filters?.recipientType) params.set("recipientType", filters.recipientType);
  if (filters?.status) params.set("status", filters.status);
  const qs = params.toString();
  return request<NotificationListResponse>(`/notifications${qs ? `?${qs}` : ""}`);
}

export async function getNotificationRecipients(): Promise<{ recipients: SimulatedRecipient[] }> {
  if (USE_MOCK) return mockStore.getNotificationRecipients();
  return request<{ recipients: SimulatedRecipient[] }>("/notifications/recipients");
}

export async function getRecipientInbox(recipientId: string): Promise<NotificationListResponse & { recipientId: string }> {
  if (USE_MOCK) return mockStore.getRecipientInbox(recipientId);
  return request<NotificationListResponse & { recipientId: string }>(
    `/notifications/inbox/${encodeURIComponent(recipientId)}`
  );
}
