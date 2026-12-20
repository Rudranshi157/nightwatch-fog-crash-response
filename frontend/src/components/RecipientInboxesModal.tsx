import { useEffect, useMemo, useState } from "react";
import type {
  NotificationRecipientType,
  SimulatedNotification,
  SimulatedRecipient,
} from "../types";

interface RecipientInboxesModalProps {
  open: boolean;
  initialType: NotificationRecipientType;
  initialNotification?: SimulatedNotification | null;
  notifications: SimulatedNotification[];
  recipients: SimulatedRecipient[];
  onClose: () => void;
}

const TABS: { type: NotificationRecipientType; label: string }[] = [
  { type: "AMBULANCE", label: "Ambulance" },
  { type: "POLICE", label: "Police" },
  { type: "CITIZEN", label: "Nearby Citizens" },
  { type: "TOLL", label: "Toll Plaza" },
];

export function RecipientInboxesModal({
  open,
  initialType,
  initialNotification,
  notifications,
  recipients,
  onClose,
}: RecipientInboxesModalProps) {
  const [activeType, setActiveType] = useState<NotificationRecipientType>(initialType);
  const [selectedRecipientId, setSelectedRecipientId] = useState<string>("ALL");
  const [selectedNotification, setSelectedNotification] =
    useState<SimulatedNotification | null>(initialNotification ?? null);

  useEffect(() => {
    if (open) {
      setActiveType(initialNotification?.recipientType ?? initialType);
      setSelectedRecipientId(initialNotification?.recipientId ?? "ALL");
      setSelectedNotification(initialNotification ?? null);
    }
  }, [open, initialType, initialNotification]);

  const tabRecipients = useMemo(
    () => recipients.filter((r) => r.recipientType === activeType),
    [recipients, activeType]
  );

  const tabNotifications = useMemo(
    () =>
      notifications.filter((n) => {
        if (n.recipientType !== activeType) return false;
        if (selectedRecipientId !== "ALL" && n.recipientId !== selectedRecipientId) {
          return false;
        }
        return true;
      }),
    [notifications, activeType, selectedRecipientId]
  );

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Simulated Recipient Inboxes"
    >
      <div className="flex max-h-[88vh] w-full max-w-4xl flex-col rounded-lg border border-slate-700 bg-slate-900 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <h3 className="text-base font-semibold text-slate-100">
              Simulated Recipient Inboxes
            </h3>
            <span className="rounded border border-amber-500/60 bg-amber-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-amber-300">
              SIMULATED
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded border border-slate-700 bg-slate-950 px-3 py-1 text-xs font-medium text-slate-200 hover:bg-slate-800"
          >
            Close
          </button>
        </div>

        {/* Recipient Type Tabs */}
        <div className="flex flex-wrap gap-1.5 border-b border-slate-800 bg-slate-950/60 px-5 py-2.5">
          {TABS.map((tab) => {
            const count = notifications.filter((n) => n.recipientType === tab.type).length;
            const active = activeType === tab.type;
            return (
              <button
                key={tab.type}
                type="button"
                onClick={() => {
                  setActiveType(tab.type);
                  setSelectedRecipientId("ALL");
                  setSelectedNotification(null);
                }}
                className={`rounded px-3 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? "bg-sky-600 text-white"
                    : "border border-slate-800 bg-slate-900 text-slate-300 hover:bg-slate-800"
                }`}
              >
                {tab.label} ({count})
              </button>
            );
          })}
        </div>

        {/* Body: Recipient filter + Inbox List + Detail */}
        <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 overflow-hidden p-5 md:grid-cols-12">
          <div className="flex min-h-0 flex-col gap-3 md:col-span-7">
            {/* Recipient selector */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedRecipientId("ALL")}
                className={`rounded px-2 py-1 font-mono text-[11px] ${
                  selectedRecipientId === "ALL"
                    ? "bg-slate-700 text-slate-100"
                    : "border border-slate-800 bg-slate-950 text-slate-400 hover:text-slate-200"
                }`}
              >
                All ({tabRecipients.length})
              </button>
              {tabRecipients.map((r) => (
                <button
                  key={r.recipientId}
                  type="button"
                  onClick={() => {
                    setSelectedRecipientId(r.recipientId);
                    setSelectedNotification(null);
                  }}
                  className={`rounded px-2 py-1 font-mono text-[11px] ${
                    selectedRecipientId === r.recipientId
                      ? "bg-sky-500/25 text-sky-200 border border-sky-500/50"
                      : "border border-slate-800 bg-slate-950 text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {r.recipientId}
                  {r.recipientType === "CITIZEN" && r.consent === false ? " (No Consent)" : ""}
                </button>
              ))}
            </div>

            {/* Notification list */}
            <div className="flex-1 space-y-2 overflow-y-auto pr-1">
              {tabNotifications.length === 0 ? (
                <div className="rounded border border-dashed border-slate-800 bg-slate-950/50 p-6 text-center text-xs text-slate-400">
                  No simulated notifications in this inbox yet.
                </div>
              ) : (
                tabNotifications.map((n) => {
                  const isSelected = selectedNotification?.notificationId === n.notificationId;
                  return (
                    <button
                      key={n.notificationId}
                      type="button"
                      onClick={() => setSelectedNotification(n)}
                      className={`w-full rounded border p-3 text-left transition-colors ${
                        isSelected
                          ? "border-sky-400 bg-sky-950/30"
                          : "border-slate-800 bg-slate-950/80 hover:border-slate-600"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-semibold text-slate-100">
                          {n.title}
                        </span>
                        <span
                          className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                            n.status === "DELIVERED"
                              ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-300"
                              : "border-red-500/50 bg-red-500/15 text-red-300"
                          }`}
                        >
                          {n.status}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-300">{n.message}</p>
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-slate-400">
                        <span>
                          {n.recipientLabel} ({n.recipientId})
                        </span>
                        <span>
                          {n.incidentId} • {new Date(n.createdAt).toLocaleTimeString()}
                        </span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Detail View */}
          <div className="flex min-h-0 flex-col rounded border border-slate-800 bg-slate-950/80 p-4 md:col-span-5">
            {selectedNotification ? (
              <div className="space-y-3 overflow-y-auto text-xs">
                <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                  <span className="font-mono font-semibold text-sky-300">
                    {selectedNotification.notificationId}
                  </span>
                  <span className="rounded border border-amber-500/50 bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-300">
                    SIMULATED
                  </span>
                </div>
                <div>
                  <div className="text-[11px] uppercase text-slate-400">Title</div>
                  <div className="mt-0.5 font-semibold text-slate-100">
                    {selectedNotification.title}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] uppercase text-slate-400">Message</div>
                  <p className="mt-0.5 rounded border border-slate-800 bg-slate-900 p-2.5 text-slate-200">
                    {selectedNotification.message}
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-2 font-mono text-[11px]">
                  <div>
                    <span className="text-slate-400">Recipient:</span>
                    <div className="text-slate-200">{selectedNotification.recipientLabel}</div>
                    <div className="text-slate-400">{selectedNotification.recipientId}</div>
                  </div>
                  <div>
                    <span className="text-slate-400">Incident:</span>
                    <div className="text-slate-200">{selectedNotification.incidentId}</div>
                  </div>
                  <div>
                    <span className="text-slate-400">Channel:</span>
                    <div className="text-slate-200">{selectedNotification.channel}</div>
                  </div>
                  <div>
                    <span className="text-slate-400">Status:</span>
                    <div
                      className={
                        selectedNotification.status === "DELIVERED"
                          ? "text-emerald-300"
                          : "text-red-300"
                      }
                    >
                      {selectedNotification.status}
                    </div>
                  </div>
                </div>
                {selectedNotification.failureReason && (
                  <div className="rounded border border-red-500/50 bg-red-950/40 p-2 text-red-200">
                    Failure: {selectedNotification.failureReason}
                  </div>
                )}
              </div>
            ) : (
              <div className="flex flex-1 items-center justify-center text-center text-xs text-slate-400">
                Select a notification to view full delivery details.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
