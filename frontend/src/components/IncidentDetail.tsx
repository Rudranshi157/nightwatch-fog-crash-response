import { useCallback, useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ApiError,
  approveIncident,
  rejectIncident,
  resendAlerts,
  updateIncidentStatus,
} from "../api/client";
import type {
  AlertResult,
  ApprovalMode,
  ApproveEdits,
  Incident,
} from "../types";
import { ApproveDialog } from "./ApproveDialog";
import { AuditTimeline } from "./AuditTimeline";
import { CONFIDENCE_BADGE, SEVERITY_BADGE } from "./IncidentQueue";
import { RejectDialog } from "./RejectDialog";
import { formatKmLabel, hasValidKm, hasValidWarningZone } from "../utils/location";

interface IncidentDetailProps {
  incident?: Incident;
  isLoading: boolean;
  isStale?: boolean;
  operatorId: string;
}

function formatActionError(err: unknown): string {
  if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
    return `Authentication failed (HTTP ${err.status}): check VITE_OPERATOR_KEY.`;
  }
  return err instanceof Error ? err.message : "Unknown error";
}

interface ActionNotice {
  tone: "info" | "success" | "warning" | "error";
  title: string;
  detail?: string;
  failedTopics?: AlertResult[];
}

function formatReportTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

export function IncidentDetail({
  incident,
  isLoading,
  isStale = false,
  operatorId,
}: IncidentDetailProps) {
  const queryClient = useQueryClient();
  const [detailTab, setDetailTab] = useState<"DETAIL" | "AUDIT">("DETAIL");
  const [approveMode, setApproveMode] = useState<ApprovalMode | null>(null);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [notice, setNotice] = useState<ActionNotice | null>(null);

  const handleApproveCancel = useCallback(() => setApproveMode(null), []);
  const handleRejectCancel = useCallback(() => setRejectOpen(false), []);

  const effectiveOperator = operatorId.trim() || "op1";

  useEffect(() => {
    setNotice(null);
    setApproveMode(null);
    setRejectOpen(false);
  }, [incident?.incidentId]);

  const invalidateAll = async (id: string) => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["incidents"] }),
      queryClient.invalidateQueries({ queryKey: ["incident", id] }),
      queryClient.invalidateQueries({ queryKey: ["responders"] }),
      queryClient.invalidateQueries({ queryKey: ["audit", id] }),
      queryClient.invalidateQueries({ queryKey: ["flagged"] }),
      queryClient.invalidateQueries({ queryKey: ["notifications"] }),
    ]);
  };

  const approveMutation = useMutation({
    mutationFn: ({
      id,
      mode,
      edits,
    }: {
      id: string;
      mode: ApprovalMode;
      edits?: ApproveEdits;
    }) => approveIncident(id, { operatorId: effectiveOperator, mode, edits }),
    onSuccess: async (res, vars) => {
      setApproveMode(null);
      setNotice({
        tone: "success",
        title: `Dispatched (${res.mode})`,
        detail: `${res.alertResults.filter((r) => r.ok).length}/${res.alertResults.length} alert topics delivered.`,
      });
      await invalidateAll(vars.id);
    },
    onError: async (err, vars) => {
      if (err instanceof ApiError && err.status === 409) {
        setApproveMode(null);
        setNotice({
          tone: "info",
          title: "Already dispatched by another operator",
          detail: "Queue and incident details have been refreshed.",
        });
        await invalidateAll(vars.id);
        return;
      }
      if (err instanceof ApiError && err.status === 502) {
        setApproveMode(null);
        const payload = err.data as { alertResults?: AlertResult[] } | undefined;
        const results = payload?.alertResults ?? [];
        const failedTopics = results.filter((r) => !r.ok);
        setNotice({
          tone: "warning",
          title: "Dispatched, but some alerts failed",
          detail: failedTopics.length
            ? `Failed topics: ${failedTopics.map((f) => f.topic).join(", ")}`
            : err.message,
          failedTopics,
        });
        await invalidateAll(vars.id);
        return;
      }
      setNotice({
        tone: "error",
        title: "Approval failed",
        detail: formatActionError(err),
      });
    },
  });

  const rejectMutation = useMutation({
    mutationFn: ({
      id,
      reason,
      isPrank,
    }: {
      id: string;
      reason: string;
      isPrank: boolean;
    }) => rejectIncident(id, { operatorId: effectiveOperator, reason, isPrank }),
    onSuccess: async (res, vars) => {
      setRejectOpen(false);
      if (vars.isPrank) {
        const flaggedText = res.flaggedReporters.length
          ? `Flagged reporter(s): ${res.flaggedReporters.join(", ")}. Repeat offenders are queued for human legal review.`
          : "Marked as prank false alarm (no reporter ID attached to flag).";
        setNotice({
          tone: "warning",
          title: "Closed as FALSE_ALARM (Prank Flagged)",
          detail: flaggedText,
        });
      } else {
        setNotice({
          tone: "info",
          title: "Closed as FALSE_ALARM",
          detail: `Reason: ${vars.reason}`,
        });
      }
      await invalidateAll(vars.id);
    },
    onError: async (err, vars) => {
      if (err instanceof ApiError && err.status === 409) {
        setRejectOpen(false);
        setNotice({
          tone: "info",
          title: "Incident is no longer pending approval",
          detail: "Refreshed incident status.",
        });
        await invalidateAll(vars.id);
        return;
      }
      setNotice({
        tone: "error",
        title: "Rejection failed",
        detail: formatActionError(err),
      });
    },
  });

  const resendMutation = useMutation({
    mutationFn: (id: string) => resendAlerts(id, effectiveOperator),
    onSuccess: async (res, id) => {
      const okCount = res.resent.filter((r) => r.ok).length;
      const failCount = res.resent.length - okCount;
      setNotice({
        tone: failCount ? "warning" : "success",
        title: failCount
          ? `Resent ${okCount}/${res.resent.length} failed alerts`
          : res.resent.length
            ? `Resent ${okCount} failed alert(s) successfully`
            : res.message || "No failed alerts to resend",
      });
      await invalidateAll(id);
    },
    onError: (err) => {
      setNotice({
        tone: "error",
        title: "Resend failed",
        detail: formatActionError(err),
      });
    },
  });

  const statusMutation = useMutation({
    mutationFn: ({
      id,
      status,
    }: {
      id: string;
      status: "EN_ROUTE" | "RESOLVED";
    }) => updateIncidentStatus(id, { status }),
    onSuccess: async (updated) => {
      setNotice({
        tone: "success",
        title: `Status updated to ${updated.status}`,
      });
      await invalidateAll(updated.incidentId);
    },
    onError: async (err, vars) => {
      if (err instanceof ApiError && err.status === 409) {
        setNotice({
          tone: "info",
          title: err.message,
          detail: "Refreshed incident status.",
        });
        await invalidateAll(vars.id);
        return;
      }
      setNotice({
        tone: "error",
        title: "Status update failed",
        detail: formatActionError(err),
      });
    },
  });

  if (isLoading && !incident) {
    return (
      <section
        aria-busy="true"
        aria-label="Loading incident details"
        className="flex flex-col gap-4 rounded-lg border border-slate-800 bg-slate-900/70 p-4 lg:col-span-5"
      >
        <div className="border-b border-slate-800 pb-4">
          <div className="h-6 w-48 rounded bg-slate-800" />
          <div className="mt-3 h-8 w-full rounded bg-slate-800/70" />
        </div>
        <div className="h-24 rounded-md border border-slate-800 bg-slate-950/70 p-3.5">
          <div className="h-3 w-36 rounded bg-slate-800" />
          <div className="mt-3 h-4 w-5/6 rounded bg-slate-800/70" />
        </div>
        <div className="h-32 rounded-md border border-slate-800 bg-slate-950/70 p-3.5">
          <div className="h-3 w-40 rounded bg-slate-800" />
          <div className="mt-3 h-16 w-full rounded bg-slate-800/70" />
        </div>
      </section>
    );
  }

  if (!incident) {
    return (
      <section className="flex flex-col rounded-lg border border-slate-800 bg-slate-900/70 p-6 lg:col-span-5">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-200">
          Incident Detail
        </h2>
        <p className="mt-4 text-sm text-slate-400">
          Select an incident from the queue to inspect AI reasoning, proposed response
          plan, and dispatch controls.
        </p>
      </section>
    );
  }

  const isLowConfidence = incident.confidenceLevel === "LOW";
  const isPending = incident.status === "PENDING_APPROVAL";
  const planReady = Boolean(incident.alertTexts);
  const anyMutating =
    approveMutation.isPending ||
    rejectMutation.isPending ||
    resendMutation.isPending ||
    statusMutation.isPending;

  const failedAlertResults = (incident.alertResults ?? []).filter((r) => !r.ok);

  const noticeClasses: Record<ActionNotice["tone"], string> = {
    info: "border-sky-500/50 bg-sky-950/50 text-sky-100",
    success: "border-emerald-500/50 bg-emerald-950/50 text-emerald-100",
    warning: "border-amber-500/60 bg-amber-950/50 text-amber-100",
    error: "border-red-500/60 bg-red-950/60 text-red-100",
  };

  return (
    <section className="flex flex-col gap-4 rounded-lg border border-slate-800 bg-slate-900/70 p-4 lg:col-span-5">
      {/* Header */}
      <div className="border-b border-slate-800 pb-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-mono text-xl font-bold text-slate-50">
              {incident.incidentId}
            </h2>
            <span
              className={`rounded border px-2.5 py-0.5 text-xs font-bold tracking-wide ${SEVERITY_BADGE[incident.severity]}`}
            >
              {incident.severity}
            </span>
            <span className="rounded border border-slate-700 bg-slate-950 px-2.5 py-0.5 font-mono text-xs text-slate-200">
              {incident.status}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {isStale && (
              <span className="rounded border border-amber-500/60 bg-amber-500/15 px-2 py-0.5 font-mono text-[11px] font-semibold uppercase text-amber-300">
                stale
              </span>
            )}
            <span
              className={`rounded border px-2.5 py-0.5 font-mono text-xs font-semibold ${CONFIDENCE_BADGE[incident.confidenceLevel]}`}
            >
              {incident.confidenceLevel} ({Math.round(incident.confidenceScore * 100)}%)
            </span>
          </div>
        </div>

        {isLowConfidence && (
          <div className="mt-3 flex flex-wrap items-center gap-3 rounded-md border border-red-500/70 bg-red-950/70 px-3.5 py-2.5">
            <span className="rounded bg-red-500 px-2.5 py-1 text-xs font-extrabold uppercase tracking-wider text-slate-950">
              LOW CONFIDENCE
            </span>
            <span className="text-sm font-semibold text-red-100">
              Only a soft warning can be sent
            </span>
          </div>
        )}

        <div
          role="tablist"
          aria-label="Incident detail sections"
          className="mt-3 flex gap-1.5 rounded-md border border-slate-800 bg-slate-950 p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={detailTab === "DETAIL"}
            onClick={() => setDetailTab("DETAIL")}
            className={`flex-1 rounded px-3 py-1.5 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
              detailTab === "DETAIL"
                ? "bg-slate-800 text-slate-50"
                : "text-slate-300 hover:bg-slate-900 hover:text-slate-100"
            }`}
          >
            Detail &amp; Plan
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={detailTab === "AUDIT"}
            onClick={() => setDetailTab("AUDIT")}
            className={`flex-1 rounded px-3 py-1.5 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
              detailTab === "AUDIT"
                ? "bg-slate-800 text-slate-50"
                : "text-slate-300 hover:bg-slate-900 hover:text-slate-100"
            }`}
          >
            Audit Timeline
          </button>
        </div>
      </div>

      {detailTab === "AUDIT" ? (
        <AuditTimeline incidentId={incident.incidentId} />
      ) : (
        <>

      {/* Action / API feedback banner */}
      {notice && (
        <div
          role="status"
          className={`rounded-md border px-3.5 py-2.5 text-sm ${noticeClasses[notice.tone]}`}
        >
          <div className="font-semibold">{notice.title}</div>
          {notice.detail && <div className="mt-0.5 text-xs opacity-90">{notice.detail}</div>}
          {notice.failedTopics && notice.failedTopics.length > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {notice.failedTopics.map((f) => (
                <span
                  key={f.topic}
                  className="rounded border border-red-500/60 bg-red-950/60 px-2 py-0.5 font-mono text-xs text-red-200"
                >
                  {f.topic}: {f.error || "failed"}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Summary and Extracted Facts */}
      <div className="rounded-md border border-slate-800 bg-slate-950/70 p-3.5">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
          Summary &amp; Extracted Facts
        </h3>
        <p className="mt-1.5 text-sm leading-relaxed text-slate-100">
          {incident.summary}
        </p>
        <div className="mt-3 flex flex-wrap gap-2 text-xs">
          <span className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1 font-mono text-slate-200">
            Vehicles: {incident.extractedFacts.vehicleCount}
          </span>
          <span
            className={`rounded border px-2.5 py-1 font-semibold ${
              incident.extractedFacts.fire
                ? "border-red-500/70 bg-red-500/20 text-red-200"
                : "border-slate-800 bg-slate-900 text-slate-400"
            }`}
          >
            {incident.extractedFacts.fire ? "Fire" : "No fire"}
          </span>
          <span
            className={`rounded border px-2.5 py-1 font-semibold ${
              incident.extractedFacts.injuries
                ? "border-orange-500/70 bg-orange-500/20 text-orange-200"
                : "border-slate-800 bg-slate-900 text-slate-400"
            }`}
          >
            {incident.extractedFacts.injuries ? "Injuries" : "No injuries"}
          </span>
          <span
            className={`rounded border px-2.5 py-1 font-semibold ${
              incident.extractedFacts.trapped
                ? "border-red-500/70 bg-red-500/20 text-red-200"
                : "border-slate-800 bg-slate-900 text-slate-400"
            }`}
          >
            {incident.extractedFacts.trapped ? "Trapped" : "No trapped"}
          </span>
        </div>
      </div>

      {/* AI Reasoning */}
      {/* TODO(B): when B's real service is live, check that reasoning text, confidence and usedLLM render well for real Hindi/Hinglish merges. */}
      <div className="rounded-md border border-slate-800 bg-slate-950/70 p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            AI Reasoning
          </h3>
          <div className="flex items-center gap-1.5">
            {incident.usedLLM && (
              <span className="rounded border border-sky-500/50 bg-sky-500/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-sky-300">
                LLM
              </span>
            )}
            {incident.aiFallback && (
              <span className="rounded border border-amber-500/60 bg-amber-500/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-amber-300">
                RULES ONLY
              </span>
            )}
          </div>
        </div>
        <p className="mt-1.5 text-sm text-slate-200">{incident.aiReasoning}</p>
      </div>

      {/* Merged Reports List */}
      <div className="rounded-md border border-slate-800 bg-slate-950/70 p-3.5">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Merged Reports ({incident.reports?.length ?? incident.reportCount})
          </h3>
          <span className="font-mono text-xs text-slate-400">
            {formatKmLabel(incident.location?.kmMarker)} {incident.location?.direction ?? ""}
          </span>
        </div>

        {incident.flaggedReporterPresent && (
          <div className="mt-2.5 rounded border border-amber-500/60 bg-amber-950/50 px-3 py-2 text-xs font-medium text-amber-200">
            Warning: a previously flagged reporter is involved; verify before dispatch.
          </div>
        )}

        <div className="mt-2.5 max-h-44 space-y-2 overflow-y-auto pr-1">
          {(incident.reports ?? []).map((r) => (
            <div
              key={r.reportId}
              className="rounded border border-slate-800 bg-slate-900/90 px-3 py-2 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-slate-400">
                <span className="font-mono text-[11px] text-slate-300">
                  {r.reportId} · {r.source}
                  {r.reporterFlagged ? " · FLAGGED" : ""}
                </span>
                <span className="font-mono text-[11px]">
                  {formatReportTime(r.createdAt)}
                </span>
              </div>
              <p className="mt-1 text-slate-100">{r.text}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Proposed Plan */}
      {/* TODO(C): confirm every plan field renders when C's real /plan output replaces the stub. */}
      <div className="rounded-md border border-slate-800 bg-slate-950/70 p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Proposed Response Plan
          </h3>
          {incident.fogVisibilityMeters !== undefined && (
            <span className="font-mono text-xs text-slate-300">
              Visibility: {incident.fogVisibilityMeters} m
            </span>
          )}
        </div>

        <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <div className="rounded border border-slate-800 bg-slate-900/80 p-2.5">
            <div className="text-[11px] uppercase text-slate-400">Safe Speed</div>
            <div className="mt-0.5 font-mono text-lg font-bold text-amber-300">
              {incident.safeSpeedKmph ?? "--"} km/h
            </div>
          </div>

          <div className="rounded border border-slate-800 bg-slate-900/80 p-2.5">
            <div className="text-[11px] uppercase text-slate-400">
              Upstream Warning Zone
            </div>
            <div className="mt-0.5 font-mono text-sm font-semibold text-slate-100">
              {hasValidWarningZone(incident.upstreamWarningZone)
                ? `KM ${incident.upstreamWarningZone.startKm} to KM ${incident.upstreamWarningZone.endKm}`
                : incident.upstreamWarningZone || !hasValidKm(incident.location?.kmMarker)
                  ? "Location verification required"
                  : "Pending"}
            </div>
            <div className="mt-0.5 text-xs text-slate-400">
              Toll plaza: {incident.upstreamWarningZone?.tollPlaza || "None in zone"}
            </div>
          </div>
        </div>

        <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <div className="rounded border border-slate-800 bg-slate-900/80 p-2.5 text-xs">
            <div className="text-[11px] uppercase text-slate-400">
              Proposed Ambulance
            </div>
            {incident.proposedUnits?.ambulance ? (
              <>
                <div className="mt-1 font-mono font-semibold text-slate-100">
                  {incident.proposedUnits.ambulance.unitId} (ETA{" "}
                  {incident.proposedUnits.ambulance.etaMinutes ?? "--"} min)
                </div>
                {incident.proposedUnits.ambulance.approachAdvice && (
                  <p className="mt-1 text-slate-300">
                    {incident.proposedUnits.ambulance.approachAdvice}
                  </p>
                )}
              </>
            ) : (
              <div className="mt-1 text-slate-500">None assigned</div>
            )}
          </div>

          <div className="rounded border border-slate-800 bg-slate-900/80 p-2.5 text-xs">
            <div className="text-[11px] uppercase text-slate-400">
              Proposed Police
            </div>
            {incident.proposedUnits?.police ? (
              <div className="mt-1 font-mono font-semibold text-slate-100">
                {incident.proposedUnits.police.unitId} (ETA{" "}
                {incident.proposedUnits.police.etaMinutes ?? "--"} min)
              </div>
            ) : (
              <div className="mt-1 text-slate-500">None assigned</div>
            )}
          </div>
        </div>

        {incident.planReasoning && (
          <p className="mt-2.5 text-xs text-slate-300">
            <span className="font-semibold text-slate-400">Plan reasoning: </span>
            {incident.planReasoning}
          </p>
        )}

        {incident.alertTexts && (
          <div className="mt-3 space-y-2 text-xs">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
              Read-Only Alert Previews
            </div>
            <div className="rounded border border-slate-800 bg-slate-900 px-3 py-2">
              <span className="font-mono text-[11px] text-sky-300">TOLL: </span>
              <span className="text-slate-200">{incident.alertTexts.toll}</span>
            </div>
            <div className="rounded border border-slate-800 bg-slate-900 px-3 py-2">
              <span className="font-mono text-[11px] text-sky-300">AMBULANCE: </span>
              <span className="text-slate-200">{incident.alertTexts.ambulance}</span>
            </div>
            <div className="rounded border border-slate-800 bg-slate-900 px-3 py-2">
              <span className="font-mono text-[11px] text-sky-300">POLICE: </span>
              <span className="text-slate-200">{incident.alertTexts.police}</span>
            </div>
            <div className="rounded border border-amber-500/40 bg-amber-950/30 px-3 py-2">
              <span className="font-mono text-[11px] font-semibold text-amber-300">
                SOFT WARNING (separate):{" "}
              </span>
              <span className="text-amber-100">
                {incident.alertTexts.softWarning ||
                  (hasValidKm(incident.location?.kmMarker)
                    ? `Fog accident reported ahead near KM ${incident.location.kmMarker}.`
                    : "Fog accident reported ahead. Location verification required.")}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Human-in-the-loop Approval Gate / Post-dispatch Controls */}
      {isPending ? (
        <div className="rounded-md border border-slate-700 bg-slate-950 p-3.5">
          <div className="mb-2.5 flex items-center justify-between text-xs text-slate-400">
            <span className="font-semibold uppercase tracking-wider text-slate-200">
              Operator Approval Gate
            </span>
            <span className="font-mono">Operator: {effectiveOperator}</span>
          </div>
          <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap">
            <button
              type="button"
              disabled={isLowConfidence || !planReady || anyMutating}
              title={
                isLowConfidence
                  ? "LOW CONFIDENCE: Only a soft warning can be sent"
                  : !planReady
                    ? "Plan is still generating"
                    : "Approve and send toll, ambulance, and police alerts"
              }
              onClick={() => setApproveMode("FULL")}
              className="min-h-[44px] flex-1 rounded bg-emerald-500 px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-emerald-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-400"
            >
              Approve and dispatch
            </button>

            <button
              type="button"
              disabled={!planReady || anyMutating}
              onClick={() => setApproveMode("SOFT_WARNING")}
              className="min-h-[44px] flex-1 rounded border border-amber-500/70 bg-amber-500/20 px-4 py-2.5 text-sm font-semibold text-amber-200 hover:bg-amber-500/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Send soft warning only
            </button>

            <button
              type="button"
              disabled={anyMutating}
              onClick={() => setRejectOpen(true)}
              className="min-h-[44px] rounded border border-red-500/60 bg-red-500/15 px-4 py-2.5 text-sm font-semibold text-red-200 hover:bg-red-500/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Reject
            </button>
          </div>
        </div>
      ) : (
        <div className="rounded-md border border-slate-800 bg-slate-950 p-3.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold uppercase tracking-wider text-slate-300">
              Dispatch &amp; Responder Status
            </span>
            {incident.approvedBy && (
              <span className="font-mono text-slate-400">
                Approved by {incident.approvedBy} ({incident.approvalMode})
              </span>
            )}
            {incident.rejectedBy && (
              <span className="font-mono text-slate-400">
                Rejected by {incident.rejectedBy}: {incident.rejectionReason}
              </span>
            )}
          </div>

          {incident.alertResults && incident.alertResults.length > 0 && (
            <div className="mt-3 space-y-1.5">
              <div className="text-[11px] uppercase text-slate-400">
                Alert Delivery Results
              </div>
              <div className="flex flex-wrap gap-2">
                {incident.alertResults.map((r) => (
                  <span
                    key={r.topic}
                    className={`rounded border px-2.5 py-1 font-mono text-xs ${
                      r.ok
                        ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-200"
                        : "border-red-500/60 bg-red-500/20 text-red-200"
                    }`}
                  >
                    {r.topic}: {r.ok ? "OK" : `FAILED (${r.error || "error"})`}
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="mt-3 flex flex-wrap gap-2.5">
            {failedAlertResults.length > 0 && (
              <button
                type="button"
                disabled={anyMutating}
                onClick={() => resendMutation.mutate(incident.incidentId)}
                className="min-h-[40px] rounded border border-amber-500/70 bg-amber-500/20 px-4 py-2 text-xs font-semibold text-amber-200 hover:bg-amber-500/30 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {resendMutation.isPending ? "Resending..." : "Resend failed alerts"}
              </button>
            )}

            {incident.status === "DISPATCHED" && (
              <button
                type="button"
                disabled={anyMutating}
                onClick={() =>
                  statusMutation.mutate({
                    id: incident.incidentId,
                    status: "EN_ROUTE",
                  })
                }
                className="min-h-[40px] rounded border border-sky-500/70 bg-sky-500/20 px-4 py-2 text-xs font-semibold text-sky-200 hover:bg-sky-500/30 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Mark en route
              </button>
            )}

            {(incident.status === "DISPATCHED" || incident.status === "EN_ROUTE") && (
              <button
                type="button"
                disabled={anyMutating}
                onClick={() =>
                  statusMutation.mutate({
                    id: incident.incidentId,
                    status: "RESOLVED",
                  })
                }
                className="min-h-[40px] rounded border border-emerald-500/70 bg-emerald-500/20 px-4 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/30 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Mark resolved
              </button>
            )}
          </div>
        </div>
      )}
        </>
      )}

      <ApproveDialog
        incident={incident}
        mode={approveMode}
        operatorId={effectiveOperator}
        isSubmitting={approveMutation.isPending}
        onCancel={handleApproveCancel}
        onConfirm={(edits) => {
          if (!approveMode) return;
          approveMutation.mutate({
            id: incident.incidentId,
            mode: approveMode,
            edits,
          });
        }}
      />

      <RejectDialog
        incident={incident}
        open={rejectOpen}
        operatorId={effectiveOperator}
        isSubmitting={rejectMutation.isPending}
        onCancel={handleRejectCancel}
        onConfirm={(reason, isPrank) => {
          rejectMutation.mutate({
            id: incident.incidentId,
            reason,
            isPrank,
          });
        }}
      />
    </section>
  );
}
