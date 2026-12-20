import { useMemo, useState } from "react";
import type {
  NotificationRecipientType,
  NotificationSummary,
  SimulatedNotification,
} from "../types";

interface NotificationCenterProps {
  notifications: SimulatedNotification[];
  summary: NotificationSummary;
  onOpenInbox: (type: NotificationRecipientType) => void;
  onSelectNotification?: (notification: SimulatedNotification) => void;
}

const RECIPIENT_META: {
  type: NotificationRecipientType;
  label: string;
  buttonLabel: string;
}[] = [
  { type: "AMBULANCE", label: "Ambulance", buttonLabel: "Ambulance Inbox" },
  { type: "POLICE", label: "Police", buttonLabel: "Police Inbox" },
  { type: "CITIZEN", label: "Nearby Citizens", buttonLabel: "Citizen Inbox" },
  { type: "TOLL", label: "Toll Plaza", buttonLabel: "Toll Inbox" },
];

export function NotificationCenter({
  notifications,
  summary,
  onOpenInbox,
  onSelectNotification,
}: NotificationCenterProps) {
  const [groupByIncident, setGroupByIncident] = useState(true);

  const groupedByIncident = useMemo(() => {
    const map = new Map<string, SimulatedNotification[]>();
    for (const n of notifications) {
      const list = map.get(n.incidentId) ?? [];
      list.push(n);
      map.set(n.incidentId, list);
    }
    return [...map.entries()];
  }, [notifications]);

  return (
    <section
      aria-label="Notification Center"
      className="rounded-lg border border-slate-800 bg-slate-900/70 p-4"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
        <div className="flex items-center gap-2.5">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-200">
            Notification Center
          </h2>
          <span className="rounded border border-amber-500/50 bg-amber-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-amber-300">
            SIMULATED
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {RECIPIENT_META.map((r) => (
            <button
              key={r.type}
              type="button"
              onClick={() => onOpenInbox(r.type)}
              className="rounded border border-sky-500/40 bg-sky-500/10 px-2.5 py-1 text-xs font-medium text-sky-200 transition-colors hover:bg-sky-500/20"
            >
              {r.buttonLabel} ({summary.byRecipientType[r.type] ?? 0})
            </button>
          ))}
        </div>
      </div>

      {/* Delivery Metrics */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded border border-slate-800 bg-slate-950/80 p-2.5">
          <div className="text-[11px] uppercase text-slate-400">Total</div>
          <div className="mt-0.5 font-mono text-lg font-bold text-slate-100">
            {summary.total}
          </div>
        </div>
        <div className="rounded border border-slate-800 bg-slate-950/80 p-2.5">
          <div className="text-[11px] uppercase text-slate-400">Delivered</div>
          <div className="mt-0.5 font-mono text-lg font-bold text-emerald-300">
            {summary.delivered}
          </div>
        </div>
        <div className="rounded border border-slate-800 bg-slate-950/80 p-2.5">
          <div className="text-[11px] uppercase text-slate-400">Failed</div>
          <div className="mt-0.5 font-mono text-lg font-bold text-red-300">
            {summary.failed}
          </div>
        </div>
        <div className="rounded border border-slate-800 bg-slate-950/80 p-2.5">
          <div className="text-[11px] uppercase text-slate-400">Breakdown</div>
          <div className="mt-1 flex flex-wrap gap-1.5 font-mono text-[11px] text-slate-300">
            <span>AMB:{summary.byRecipientType.AMBULANCE}</span>
            <span>POL:{summary.byRecipientType.POLICE}</span>
            <span>CIT:{summary.byRecipientType.CITIZEN}</span>
            <span>TOL:{summary.byRecipientType.TOLL}</span>
          </div>
        </div>
      </div>

      {/* View Switcher */}
      <div className="mt-3 flex items-center justify-between">
        <span className="text-xs font-medium text-slate-400">
          {groupByIncident ? "Grouped by Incident" : "Chronological History"}
        </span>
        <button
          type="button"
          onClick={() => setGroupByIncident((v) => !v)}
          className="rounded border border-slate-700 bg-slate-950 px-2.5 py-1 text-[11px] font-medium text-slate-300 hover:bg-slate-800"
        >
          {groupByIncident ? "Show History List" : "Group by Incident"}
        </button>
      </div>

      {/* Notification History / Incident Grouping */}
      {notifications.length === 0 ? (
        <div className="mt-2.5 rounded border border-dashed border-slate-800 bg-slate-950/40 p-4 text-center text-xs text-slate-400">
          No simulated dispatch notifications yet. Approve an incident response plan to generate notifications.
        </div>
      ) : groupByIncident ? (
        <div className="mt-2.5 max-h-60 space-y-2.5 overflow-y-auto pr-1">
          {groupedByIncident.map(([incidentId, items]) => (
            <div
              key={incidentId}
              className="rounded border border-slate-800 bg-slate-950/75 p-2.5"
            >
              <div className="mb-1.5 flex items-center justify-between">
                <span className="font-mono text-xs font-semibold text-sky-300">
                  {incidentId}
                </span>
                <span className="font-mono text-[11px] text-slate-400">
                  {items.length} notification{items.length === 1 ? "" : "s"}
                </span>
              </div>
              <div className="space-y-1.5">
                {items.map((n) => (
                  <button
                    key={n.notificationId}
                    type="button"
                    onClick={() => onSelectNotification?.(n)}
                    className="flex w-full items-center justify-between gap-2 rounded border border-slate-800/80 bg-slate-900/80 px-2.5 py-1.5 text-left text-xs hover:border-slate-600"
                  >
                    <div className="min-w-0 flex-1">
                      <span className="font-mono text-[11px] font-semibold text-slate-200">
                        [{n.recipientType}] {n.recipientLabel}
                      </span>
                      <p className="truncate text-[11px] text-slate-400">{n.message}</p>
                    </div>
                    <span
                      className={`shrink-0 rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                        n.status === "DELIVERED"
                          ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-300"
                          : "border-red-500/50 bg-red-500/15 text-red-300"
                      }`}
                    >
                      {n.status}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="mt-2.5 max-h-60 space-y-1.5 overflow-y-auto pr-1">
          {notifications.map((n) => (
            <button
              key={n.notificationId}
              type="button"
              onClick={() => onSelectNotification?.(n)}
              className="flex w-full items-center justify-between gap-3 rounded border border-slate-800 bg-slate-950/75 px-3 py-2 text-left text-xs hover:border-slate-600"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-[11px] font-semibold text-sky-300">
                    {n.incidentId}
                  </span>
                  <span className="font-mono text-[11px] text-slate-200">
                    [{n.recipientType}] {n.recipientLabel}
                  </span>
                </div>
                <p className="mt-0.5 truncate text-[11px] text-slate-400">{n.message}</p>
              </div>
              <div className="shrink-0 text-right">
                <span
                  className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                    n.status === "DELIVERED"
                      ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-300"
                      : "border-red-500/50 bg-red-500/15 text-red-300"
                  }`}
                >
                  {n.status}
                </span>
                <div className="mt-0.5 font-mono text-[10px] text-slate-500">
                  {new Date(n.createdAt).toLocaleTimeString()}
                </div>
              </div>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
