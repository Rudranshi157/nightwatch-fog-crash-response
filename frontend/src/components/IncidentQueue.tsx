import { useEffect, useMemo, useRef, useState } from "react";
import type { ConfidenceLevel, IncidentSummary, Severity } from "../types";
import { formatKmLabel, hasValidKm } from "../utils/location";

export type QueueTab = "PENDING" | "ACTIVE" | "CLOSED";

const SEVERITY_RANK: Record<Severity, number> = {
  CRITICAL: 0,
  HIGH: 1,
  MEDIUM: 2,
  LOW: 3,
};

export const SEVERITY_BADGE: Record<Severity, string> = {
  CRITICAL: "border-red-500/70 bg-red-500/20 text-red-200",
  HIGH: "border-orange-500/70 bg-orange-500/20 text-orange-200",
  MEDIUM: "border-amber-500/70 bg-amber-500/20 text-amber-200",
  LOW: "border-slate-500/70 bg-slate-600/25 text-slate-200",
};

export const CONFIDENCE_BADGE: Record<ConfidenceLevel, string> = {
  HIGH: "border-emerald-500/50 bg-emerald-500/15 text-emerald-300",
  MEDIUM: "border-amber-500/50 bg-amber-500/15 text-amber-300",
  LOW: "border-red-500/60 bg-red-500/20 text-red-200",
};

interface IncidentQueueProps {
  incidents: IncidentSummary[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  activeTab: QueueTab;
  onTabChange: (tab: QueueTab) => void;
  isLoading?: boolean;
  isStale?: boolean;
}

function matchesTab(inc: IncidentSummary, tab: QueueTab): boolean {
  if (tab === "PENDING") return inc.status === "PENDING_APPROVAL";
  if (tab === "ACTIVE") return inc.status === "DISPATCHED" || inc.status === "EN_ROUTE";
  return inc.status === "RESOLVED" || inc.status === "FALSE_ALARM";
}

export function IncidentQueue({
  incidents,
  selectedId,
  onSelect,
  activeTab,
  onTabChange,
  isLoading = false,
  isStale = false,
}: IncidentQueueProps) {
  const seenIdsRef = useRef<Set<string> | null>(null);
  const [highlightedIds, setHighlightedIds] = useState<Set<string>>(new Set());
  const [announcement, setAnnouncement] = useState<string>("");

  useEffect(() => {
    if (incidents.length === 0 && seenIdsRef.current === null) return;
    if (seenIdsRef.current === null) {
      seenIdsRef.current = new Set(incidents.map((i) => i.incidentId));
      return;
    }

    const newOnes = incidents.filter((i) => !seenIdsRef.current!.has(i.incidentId));
    if (newOnes.length === 0) return;

    for (const inc of newOnes) {
      seenIdsRef.current.add(inc.incidentId);
    }

    const latest = newOnes[0];
    setAnnouncement(
      newOnes.length === 1
        ? `New ${latest.severity} incident ${latest.incidentId} ${
            hasValidKm(latest.location?.kmMarker)
              ? `at KM ${latest.location.kmMarker}`
              : "(KM unavailable)"
          }`
        : `${newOnes.length} new incidents received, highest ${latest.severity} (${latest.incidentId})`
    );

    setHighlightedIds((prev) => {
      const next = new Set(prev);
      for (const inc of newOnes) next.add(inc.incidentId);
      return next;
    });

    const timer = window.setTimeout(() => {
      setHighlightedIds((prev) => {
        const next = new Set(prev);
        for (const inc of newOnes) next.delete(inc.incidentId);
        return next;
      });
    }, 4500);

    return () => window.clearTimeout(timer);
  }, [incidents]);

  const counts = useMemo(() => {
    return {
      PENDING: incidents.filter((i) => matchesTab(i, "PENDING")).length,
      ACTIVE: incidents.filter((i) => matchesTab(i, "ACTIVE")).length,
      CLOSED: incidents.filter((i) => matchesTab(i, "CLOSED")).length,
    };
  }, [incidents]);

  const visible = useMemo(() => {
    return incidents
      .filter((i) => matchesTab(i, activeTab))
      .sort((a, b) => {
        const sevDiff = SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity];
        if (sevDiff !== 0) return sevDiff;
        return (b.updatedAt || "").localeCompare(a.updatedAt || "");
      });
  }, [incidents, activeTab]);

  const tabs: { key: QueueTab; label: string }[] = [
    { key: "PENDING", label: "Pending" },
    { key: "ACTIVE", label: "Active" },
    { key: "CLOSED", label: "Closed" },
  ];

  return (
    <section className="flex flex-col rounded-lg border border-slate-800 bg-slate-900/70 p-4 lg:col-span-3">
      <div role="status" aria-live="polite" className="sr-only">
        {announcement}
      </div>

      <div className="mb-3 flex items-center justify-between border-b border-slate-800 pb-3">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-200">
          Incident Queue
        </h2>
        <div className="flex items-center gap-1.5">
          {isStale && (
            <span className="rounded border border-amber-500/60 bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-amber-300">
              stale
            </span>
          )}
          <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-xs text-slate-200">
            {incidents.length} total
          </span>
        </div>
      </div>

      <div
        role="tablist"
        aria-label="Incident queue status filter"
        className="mb-3 grid grid-cols-3 gap-1.5 rounded-md border border-slate-800 bg-slate-950 p-1"
      >
        {tabs.map((t) => {
          const isActive = activeTab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => onTabChange(t.key)}
              className={`flex items-center justify-center gap-1.5 rounded px-2 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                isActive
                  ? "bg-slate-800 text-slate-50"
                  : "text-slate-300 hover:bg-slate-900 hover:text-slate-100"
              }`}
            >
              <span>{t.label}</span>
              <span className="rounded bg-slate-950 px-1.5 py-0.5 font-mono text-[11px] text-slate-200">
                {counts[t.key]}
              </span>
            </button>
          );
        })}
      </div>

      <div className="max-h-72 flex-1 space-y-2.5 overflow-y-auto pr-0.5 lg:max-h-none">
        {isLoading && incidents.length === 0 ? (
          <div aria-busy="true" aria-label="Loading incident queue" className="space-y-2.5">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="rounded-md border border-slate-800 bg-slate-950/80 p-3"
              >
                <div className="flex justify-between">
                  <div className="h-4 w-28 rounded bg-slate-800" />
                  <div className="h-4 w-16 rounded bg-slate-800" />
                </div>
                <div className="mt-2.5 h-3 w-36 rounded bg-slate-800/80" />
                <div className="mt-2.5 flex justify-between">
                  <div className="h-4 w-24 rounded bg-slate-800/70" />
                  <div className="h-4 w-20 rounded bg-slate-800/70" />
                </div>
              </div>
            ))}
          </div>
        ) : visible.length === 0 ? (
          <div className="rounded border border-dashed border-slate-800 bg-slate-950/40 p-4 text-center text-xs text-slate-400">
            No {activeTab.toLowerCase()} incidents.
          </div>
        ) : (
          visible.map((inc) => {
            const isSelected = inc.incidentId === selectedId;
            const isHighlighted = highlightedIds.has(inc.incidentId);
            return (
              <button
                key={inc.incidentId}
                type="button"
                onClick={() => onSelect(inc.incidentId)}
                className={`w-full rounded-md border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                  isSelected
                    ? "border-sky-400 bg-sky-950/30"
                    : isHighlighted
                      ? "border-amber-400 bg-amber-950/25"
                      : "border-slate-800 bg-slate-950/80 hover:border-slate-600 hover:bg-slate-900"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-semibold text-slate-100">
                      {inc.incidentId}
                    </span>
                    {inc.flaggedReporterPresent && (
                      <span
                        title="Previously flagged reporter involved"
                        aria-label="Flagged reporter involved"
                        className="inline-flex items-center rounded border border-amber-500/60 bg-amber-500/20 px-1.5 py-0.5 text-[11px] font-semibold text-amber-200"
                      >
                        <svg
                          viewBox="0 0 20 20"
                          fill="currentColor"
                          className="h-3.5 w-3.5"
                          aria-hidden="true"
                        >
                          <path d="M3.5 2.75a.75.75 0 0 0-1.5 0v14.5a.75.75 0 0 0 1.5 0v-4.392l1.657-.348a6.449 6.449 0 0 1 4.271.572 7.948 7.948 0 0 0 5.965.524l2.078-.64A.75.75 0 0 0 18 12.25v-8.5a.75.75 0 0 0-.904-.734l-2.38.501a7.25 7.25 0 0 1-4.186-.363l-.502-.2a8.75 8.75 0 0 0-5.053-.439l-1.475.31V2.75Z" />
                        </svg>
                      </span>
                    )}
                  </div>
                  <span
                    className={`rounded border px-2 py-0.5 text-[11px] font-bold tracking-wide ${SEVERITY_BADGE[inc.severity]}`}
                  >
                    {inc.severity}
                  </span>
                </div>

                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-mono font-medium text-slate-200">
                    {formatKmLabel(inc.location?.kmMarker)} {inc.location?.direction ?? ""}
                  </span>
                  <span className="font-mono text-slate-400">
                    {inc.reportCount} {inc.reportCount === 1 ? "report" : "reports"}
                  </span>
                </div>

                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono text-[11px] text-slate-300">
                    {inc.status}
                  </span>
                  <span
                    className={`rounded border px-2 py-0.5 font-mono text-[11px] font-semibold ${CONFIDENCE_BADGE[inc.confidenceLevel]}`}
                  >
                    CONF: {inc.confidenceLevel}
                  </span>
                </div>
              </button>
            );
          })
        )}
      </div>
    </section>
  );
}
