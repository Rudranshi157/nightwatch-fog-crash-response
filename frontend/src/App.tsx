import { useEffect, useMemo, useState } from "react";
import { ApiError, USE_MOCK } from "./api/client";
import { ComparisonPanel } from "./components/ComparisonPanel";
import { DemoDrawer } from "./components/DemoDrawer";
import { FlaggedReportersPanel } from "./components/FlaggedReportersPanel";
import { FogControlPanel } from "./components/FogControlPanel";
import { HighwayMap } from "./components/HighwayMap";
import { IncidentDetail } from "./components/IncidentDetail";
import { IncidentQueue, type QueueTab } from "./components/IncidentQueue";
import { NotificationCenter } from "./components/NotificationCenter";
import { RecipientInboxesModal } from "./components/RecipientInboxesModal";
import { ResponderTable } from "./components/ResponderTable";
import {
  useFlagged,
  useFog,
  useIncident,
  useIncidents,
  useNotificationRecipients,
  useNotifications,
  useResponders,
} from "./hooks/useNightWatch";
import type {
  IncidentSummary,
  NotificationRecipientType,
  Severity,
  SimulatedNotification,
} from "./types";

const DEFAULT_OPERATOR_ID = import.meta.env.VITE_OPERATOR_ID || "op1";

const SEVERITY_RANK: Record<Severity, number> = {
  CRITICAL: 0,
  HIGH: 1,
  MEDIUM: 2,
  LOW: 3,
};

function formatTime(timestampMs: number): string {
  if (!timestampMs) return "--:--:--";
  return new Date(timestampMs).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

export function App() {
  const [operatorId, setOperatorId] = useState<string>(DEFAULT_OPERATOR_ID);
  const [activeTab, setActiveTab] = useState<QueueTab>("PENDING");
  const [rightTab, setRightTab] = useState<"MAP" | "COMPARE">("MAP");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [inboxModalOpen, setInboxModalOpen] = useState(false);
  const [inboxInitialType, setInboxInitialType] =
    useState<NotificationRecipientType>("AMBULANCE");
  const [inboxInitialNotification, setInboxInitialNotification] =
    useState<SimulatedNotification | null>(null);

  const isDemo =
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).get("demo") === "1";

  const incidentsQuery = useIncidents();
  const incidents = incidentsQuery.data ?? [];

  const sortedAll = useMemo(() => {
    return [...incidents].sort((a, b) => {
      const sevDiff = SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity];
      if (sevDiff !== 0) return sevDiff;
      return (b.updatedAt || "").localeCompare(a.updatedAt || "");
    });
  }, [incidents]);

  useEffect(() => {
    if (selectedId || sortedAll.length === 0) return;
    const firstPending = sortedAll.find((i) => i.status === "PENDING_APPROVAL");
    setSelectedId((firstPending ?? sortedAll[0]).incidentId);
  }, [selectedId, sortedAll]);

  const activeIncidentId = selectedId;
  const incidentQuery = useIncident(activeIncidentId);
  const respondersQuery = useResponders();
  const fogQuery = useFog();
  const flaggedQuery = useFlagged();
  const notificationsQuery = useNotifications();
  const recipientsQuery = useNotificationRecipients();

  const responders = respondersQuery.data ?? [];
  const fog = fogQuery.data ?? [];
  const flagged = flaggedQuery.data ?? [];
  const notifications = notificationsQuery.data?.notifications ?? [];
  const notificationSummary = notificationsQuery.data?.summary ?? {
    total: 0,
    delivered: 0,
    failed: 0,
    byRecipientType: { AMBULANCE: 0, POLICE: 0, CITIZEN: 0, TOLL: 0 },
  };
  const notificationRecipients = recipientsQuery.data?.recipients ?? [];
  const availableResponders = responders.filter((r) => r.status === "AVAILABLE").length;

  const pollError =
    incidentsQuery.error ??
    respondersQuery.error ??
    fogQuery.error ??
    incidentQuery.error ??
    flaggedQuery.error ??
    null;
  const isReconnecting = Boolean(pollError);
  const incidentsStale = incidentsQuery.isError && incidentsQuery.data !== undefined;
  const incidentDetailStale = incidentQuery.isError && incidentQuery.data !== undefined;
  const respondersStale = respondersQuery.isError && respondersQuery.data !== undefined;
  const fogStale = fogQuery.isError && fogQuery.data !== undefined;
  const flaggedStale = flaggedQuery.isError && flaggedQuery.data !== undefined;
  const isStale =
    incidentsStale ||
    incidentDetailStale ||
    respondersStale ||
    fogStale ||
    flaggedStale;
  const isAuthError =
    pollError instanceof ApiError &&
    (pollError.status === 401 || pollError.status === 403);

  const handleSelectFromMap = (inc: IncidentSummary) => {
    setSelectedId(inc.incidentId);
    if (inc.status === "PENDING_APPROVAL") setActiveTab("PENDING");
    else if (inc.status === "DISPATCHED" || inc.status === "EN_ROUTE") setActiveTab("ACTIVE");
    else setActiveTab("CLOSED");
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      <header className="border-b border-slate-800 bg-slate-900/95 px-6 py-3.5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded border border-amber-500/40 bg-amber-500/15 font-mono text-sm font-bold text-amber-400">
              NW
            </span>
            <div>
              <h1 className="text-lg font-semibold tracking-tight text-slate-50">
                NightWatch Control Room
              </h1>
              <p className="text-xs text-slate-400">
                Highway Fog-Crash Coordination &amp; Human-in-the-Loop Dispatch
              </p>
            </div>
            <span
              className={
                USE_MOCK
                  ? "ml-2 rounded border border-amber-500/50 bg-amber-500/15 px-2.5 py-0.5 font-mono text-xs font-semibold uppercase tracking-wider text-amber-300"
                  : "ml-2 rounded border border-emerald-500/50 bg-emerald-500/15 px-2.5 py-0.5 font-mono text-xs font-semibold uppercase tracking-wider text-emerald-300"
              }
            >
              {USE_MOCK ? "MOCK" : "LIVE"}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            {isReconnecting && (
              <span
                role="status"
                className="rounded border border-amber-500/60 bg-amber-500/20 px-2.5 py-1 font-mono text-xs font-semibold uppercase tracking-wider text-amber-200"
              >
                Reconnecting
              </span>
            )}

            <div className="flex items-center gap-2.5 rounded border border-slate-800 bg-slate-950 px-3 py-1.5">
              <span
                aria-label={
                  isReconnecting
                    ? "Polling reconnecting"
                    : incidentsQuery.isFetching
                      ? "Polling active"
                      : "Polling idle"
                }
                className={`h-2.5 w-2.5 rounded-full ${
                  isReconnecting
                    ? "bg-red-500"
                    : incidentsQuery.isFetching
                      ? "bg-sky-400"
                      : "bg-emerald-400"
                }`}
              />
              <span className="text-xs text-slate-300">
                {isReconnecting
                  ? "Reconnecting..."
                  : incidentsQuery.isFetching
                    ? "Polling..."
                    : "3s Poll"}
              </span>
              <span className="text-slate-700">|</span>
              <span className="text-xs text-slate-400">Last updated:</span>
              <span className="font-mono text-xs font-medium text-slate-100">
                {formatTime(incidentsQuery.dataUpdatedAt)}
              </span>
              {isStale && (
                <span className="rounded border border-amber-500/60 bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-amber-300">
                  stale
                </span>
              )}
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-300">
              <span className="font-medium uppercase tracking-wide text-slate-400">
                Operator ID
              </span>
              <input
                type="text"
                value={operatorId}
                onChange={(e) => setOperatorId(e.target.value)}
                placeholder="op1"
                className="w-28 rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-sm text-slate-100 focus:border-sky-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
              />
            </label>
          </div>
        </div>
      </header>

      {isDemo && <DemoDrawer />}

      {isReconnecting && (
        <div
          role="alert"
          className="border-b border-red-500/50 bg-red-950/70 px-6 py-2.5 text-sm text-red-100"
        >
          {isAuthError ? (
            <span>
              API authentication failed (HTTP {(pollError as ApiError).status}): check{" "}
              <code className="font-mono text-amber-200">VITE_OPERATOR_KEY</code> and
              ensure it matches the backend operator API key.
            </span>
          ) : (
            <span>
              API unreachable —{" "}
              {isStale
                ? "showing last known (stale) data while reconnecting every 3s."
                : "reconnecting every 3s."}{" "}
              {pollError instanceof Error ? `(${pollError.message})` : ""}
            </span>
          )}
        </div>
      )}

      <main className="grid flex-1 grid-cols-1 gap-4 p-4 lg:grid-cols-12">
        <IncidentQueue
          incidents={incidents}
          selectedId={activeIncidentId}
          onSelect={setSelectedId}
          activeTab={activeTab}
          onTabChange={setActiveTab}
          isLoading={incidentsQuery.isLoading}
          isStale={incidentsStale}
        />

        <IncidentDetail
          incident={incidentQuery.data}
          isLoading={incidentQuery.isLoading}
          isStale={incidentDetailStale}
          operatorId={operatorId}
        />

        <section className="flex flex-col gap-3 rounded-lg border border-slate-800 bg-slate-900/70 p-4 lg:col-span-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
            <div
              role="tablist"
              aria-label="Map and comparison views"
              className="flex gap-1.5 rounded-md border border-slate-800 bg-slate-950 p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={rightTab === "MAP"}
                onClick={() => setRightTab("MAP")}
                className={`rounded px-2.5 py-1 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                  rightTab === "MAP"
                    ? "bg-slate-800 text-slate-50"
                    : "text-slate-300 hover:bg-slate-900 hover:text-slate-100"
                }`}
              >
                Map &amp; Responders
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={rightTab === "COMPARE"}
                onClick={() => setRightTab("COMPARE")}
                className={`rounded px-2.5 py-1 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                  rightTab === "COMPARE"
                    ? "bg-slate-800 text-slate-50"
                    : "text-slate-300 hover:bg-slate-900 hover:text-slate-100"
                }`}
              >
                AI vs simple grouping
              </button>
            </div>
            <span className="font-mono text-xs text-slate-300">
              {availableResponders}/{responders.length} available
            </span>
          </div>

          {rightTab === "COMPARE" ? (
            <ComparisonPanel />
          ) : (
            <>
              <HighwayMap
                incidents={incidents}
                selectedId={activeIncidentId}
                onSelectIncident={handleSelectFromMap}
                responders={responders}
                fog={fog}
                isStale={fogStale || respondersStale || incidentsStale}
              />

              <FogControlPanel fog={fog} isStale={fogStale} />

              <ResponderTable
                responders={responders}
                isLoading={respondersQuery.isLoading}
                isStale={respondersStale}
              />

              <NotificationCenter
                notifications={notifications}
                summary={notificationSummary}
                onOpenInbox={(type) => {
                  setInboxInitialNotification(null);
                  setInboxInitialType(type);
                  setInboxModalOpen(true);
                }}
                onSelectNotification={(n) => {
                  setInboxInitialNotification(n);
                  setInboxInitialType(n.recipientType);
                  setInboxModalOpen(true);
                }}
              />

              <FlaggedReportersPanel flagged={flagged} isStale={flaggedStale} />
            </>
          )}
        </section>
      </main>

      <RecipientInboxesModal
        open={inboxModalOpen}
        initialType={inboxInitialType}
        initialNotification={inboxInitialNotification}
        notifications={notifications}
        recipients={notificationRecipients}
        onClose={() => setInboxModalOpen(false)}
      />
    </div>
  );
}

export default App;
