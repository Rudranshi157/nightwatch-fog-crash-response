import { useQuery } from "@tanstack/react-query";
import {
  getAudit,
  getFlagged,
  getFog,
  getIncident,
  getIncidents,
  getNotificationRecipients,
  getNotifications,
  getResponders,
} from "../api/client";
import type {
  IncidentStatus,
  NotificationRecipientType,
  NotificationStatus,
} from "../types";

export const POLL_INTERVAL_MS = 3000;

export function useIncidents(status?: IncidentStatus) {
  return useQuery({
    queryKey: ["incidents", status ?? "ALL"],
    queryFn: () => getIncidents(status),
    refetchInterval: POLL_INTERVAL_MS,
  });
}

export function useIncident(id?: string | null) {
  return useQuery({
    queryKey: ["incident", id ?? null],
    queryFn: () => getIncident(id!),
    enabled: Boolean(id),
    refetchInterval: POLL_INTERVAL_MS,
  });
}

export function useResponders() {
  return useQuery({
    queryKey: ["responders"],
    queryFn: getResponders,
    refetchInterval: POLL_INTERVAL_MS,
  });
}

export function useFog() {
  return useQuery({
    queryKey: ["fog"],
    queryFn: getFog,
    refetchInterval: POLL_INTERVAL_MS,
  });
}

export function useAudit(id?: string | null) {
  return useQuery({
    queryKey: ["audit", id ?? null],
    queryFn: () => getAudit(id!),
    enabled: Boolean(id),
    refetchInterval: POLL_INTERVAL_MS,
  });
}

export function useFlagged() {
  return useQuery({
    queryKey: ["flagged"],
    queryFn: getFlagged,
    refetchInterval: POLL_INTERVAL_MS,
  });
}

export function useNotifications(filters?: {
  incidentId?: string;
  recipientType?: NotificationRecipientType;
  status?: NotificationStatus;
}) {
  return useQuery({
    queryKey: ["notifications", filters ?? {}],
    queryFn: () => getNotifications(filters),
    refetchInterval: POLL_INTERVAL_MS,
  });
}

export function useNotificationRecipients() {
  return useQuery({
    queryKey: ["notification-recipients"],
    queryFn: getNotificationRecipients,
    refetchInterval: POLL_INTERVAL_MS,
  });
}
