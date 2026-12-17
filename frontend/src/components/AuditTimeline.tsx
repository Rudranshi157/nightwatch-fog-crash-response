import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ApiError, USE_MOCK, verifyAudit } from "../api/client";
import { useAudit } from "../hooks/useNightWatch";
import { mockStore } from "../mock/store";
import type { ActorType, VerifyResult } from "../types";

interface AuditTimelineProps {
  incidentId: string;
}

function formatEntryTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

function ActorIcon({ actorType }: { actorType: ActorType }) {
  if (actorType === "AI_AGENT") {
    return (
      <span
        title="AI_AGENT"
        className="inline-flex h-6 w-6 items-center justify-center rounded border border-sky-500/50 bg-sky-500/15 text-sky-300"
      >
        <svg viewBox="0 0 20 20" fill="currentColor" className="h-3.5 w-3.5" aria-hidden="true">
          <path d="M10 2a1 1 0 0 1 1 1v1.07A5.002 5.002 0 0 1 15 9v3a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V9a5.002 5.002 0 0 1 4-4.93V3a1 1 0 0 1 1-1Zm-2 8a1 1 0 1 0 0 2 1 1 0 0 0 0-2Zm4 0a1 1 0 1 0 0 2 1 1 0 0 0 0-2Zm-5 6a1 1 0 0 1 1-1h4a1 1 0 1 1 0 2H8a1 1 0 0 1-1-1Z" />
        </svg>
      </span>
    );
  }
  if (actorType === "DISPATCHER") {
    return (
      <span
        title="DISPATCHER"
        className="inline-flex h-6 w-6 items-center justify-center rounded border border-emerald-500/50 bg-emerald-500/15 text-emerald-300"
      >
        <svg viewBox="0 0 20 20" fill="currentColor" className="h-3.5 w-3.5" aria-hidden="true">
          <path d="M10 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM3.465 14.493a1.23 1.23 0 0 0 .41 1.412A9.957 9.957 0 0 0 10 18c2.31 0 4.438-.784 6.131-2.1.43-.333.604-.903.408-1.41a7.002 7.002 0 0 0-13.074.003Z" />
        </svg>
      </span>
    );
  }
  return (
    <span
      title="SYSTEM"
      className="inline-flex h-6 w-6 items-center justify-center rounded border border-slate-600 bg-slate-800 text-slate-300"
    >
      <svg viewBox="0 0 20 20" fill="currentColor" className="h-3.5 w-3.5" aria-hidden="true">
        <path
          fillRule="evenodd"
          d="M7.84 1.804A1 1 0 0 1 8.82 1h2.36a1 1 0 0 1 .98.804l.331 1.652a6.993 6.993 0 0 1 1.929 1.115l1.598-.54a1 1 0 0 1 1.186.447l1.18 2.044a1 1 0 0 1-.205 1.251l-1.267 1.113a7.047 7.047 0 0 1 0 2.228l1.267 1.113a1 1 0 0 1 .206 1.25l-1.18 2.045a1 1 0 0 1-1.187.447l-1.598-.54a6.993 6.993 0 0 1-1.929 1.115l-.33 1.652a1 1 0 0 1-.98.804H8.82a1 1 0 0 1-.98-.804l-.331-1.652a6.993 6.993 0 0 1-1.929-1.115l-1.598.54a1 1 0 0 1-1.186-.447l-1.18-2.044a1 1 0 0 1 .205-1.251l1.267-1.114a7.05 7.05 0 0 1 0-2.227L1.821 7.773a1 1 0 0 1-.206-1.25l1.18-2.045a1 1 0 0 1 1.187-.447l1.598.54A6.992 6.992 0 0 1 7.51 3.456l.33-1.652ZM10 13a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z"
          clipRule="evenodd"
        />
      </svg>
    </span>
  );
}

export function AuditTimeline({ incidentId }: AuditTimelineProps) {
  const queryClient = useQueryClient();
  const auditQuery = useAudit(incidentId);
  const [verifyResult, setVerifyResult] = useState<VerifyResult | null>(null);
  const [tampered, setTampered] = useState<boolean>(false);

  useEffect(() => {
    setVerifyResult(null);
    setTampered(USE_MOCK ? mockStore.isAuditTampered(incidentId) : false);
  }, [incidentId]);

  const verifyMutation = useMutation({
    mutationFn: () => verifyAudit(incidentId),
    onSuccess: (res) => {
      setVerifyResult(res);
    },
  });

  const handleToggleTamper = async () => {
    const next = mockStore.toggleAuditTamper(incidentId);
    setTampered(next);
    setVerifyResult(null);
    await queryClient.invalidateQueries({ queryKey: ["audit", incidentId] });
  };

  const entries = auditQuery.data ?? [];
  const isAuditStale = auditQuery.isError && auditQuery.data !== undefined;
  const brokenFrom =
    verifyResult && !verifyResult.valid ? verifyResult.firstBrokenSeq ?? 1 : null;

  const verifyErrorMsg = (() => {
    const err = verifyMutation.error;
    if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
      return `Authentication failed (HTTP ${err.status}): check VITE_OPERATOR_KEY.`;
    }
    return err instanceof Error ? err.message : "Failed to verify chain";
  })();

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-800 bg-slate-950/80 p-3">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
              Tamper-Evident Audit Ledger
            </h3>
            {isAuditStale && (
              <span className="rounded border border-amber-500/60 bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-amber-300">
                STALE
              </span>
            )}
          </div>
          <p className="text-[11px] text-slate-400">
            {entries.length} sequential hash-chained entries
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {USE_MOCK && (
            <button
              type="button"
              onClick={handleToggleTamper}
              className={`rounded border px-3 py-2 text-xs font-medium ${
                tampered
                  ? "border-amber-500/70 bg-amber-500/20 text-amber-200"
                  : "border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500"
              }`}
            >
              {tampered ? "Debug: Restore audit row" : "Debug: Corrupt mock entry"}
            </button>
          )}

          <button
            type="button"
            disabled={verifyMutation.isPending}
            onClick={() => verifyMutation.mutate()}
            className="min-h-[38px] rounded border border-sky-500/70 bg-sky-500/20 px-4 py-2 text-xs font-semibold text-sky-200 hover:bg-sky-500/30 disabled:opacity-50"
          >
            {verifyMutation.isPending ? "Verifying..." : "Verify chain"}
          </button>
        </div>
      </div>

      {verifyMutation.isError && (
        <div
          role="alert"
          className="rounded-md border border-red-500/60 bg-red-950/60 px-3.5 py-2.5 text-xs text-red-200"
        >
          Verification error: {verifyErrorMsg}
        </div>
      )}

      {verifyResult && verifyResult.valid && (
        <div
          role="status"
          className="rounded-md border border-emerald-500/60 bg-emerald-950/60 p-3.5 text-emerald-100"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-sm font-bold uppercase tracking-wider text-emerald-300">
              CHAIN VALID
            </span>
            <span className="font-mono text-xs text-emerald-200">
              {verifyResult.entries} entries verified
            </span>
          </div>
          <div className="mt-1.5 font-mono text-xs text-emerald-200/90 break-all">
            Latest hash:{" "}
            {verifyResult.latestHash ||
              entries[entries.length - 1]?.entryHash ||
              "GENESIS"}
          </div>
        </div>
      )}

      {verifyResult && !verifyResult.valid && (
        <div
          role="alert"
          className="rounded-md border-2 border-red-500 bg-red-950/80 p-4 text-red-100"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="rounded bg-red-500 px-2.5 py-1 font-mono text-sm font-extrabold uppercase tracking-wider text-slate-950">
              CHAIN BROKEN
            </span>
            <span className="font-mono text-xs font-semibold text-red-200">
              firstBrokenSeq: #{verifyResult.firstBrokenSeq ?? "?"} ({verifyResult.entries}{" "}
              entries)
            </span>
          </div>
          {verifyResult.anchorMismatch && (
            <p className="mt-2 text-sm font-semibold text-red-200">
              Anchor mismatch: the externally stored hash does not match.
            </p>
          )}
          <p className="mt-1.5 text-xs text-red-200/90">
            Entry #{verifyResult.firstBrokenSeq} and every subsequent entry in the chain
            cannot be trusted.
          </p>
        </div>
      )}

      {auditQuery.isLoading && entries.length === 0 ? (
        <div aria-busy="true" aria-label="Loading audit entries" className="space-y-2">
          {[1, 2].map((n) => (
            <div key={n} className="h-14 rounded-md border border-slate-800 bg-slate-950/70 p-3">
              <div className="h-3 w-48 rounded bg-slate-800" />
              <div className="mt-2 h-3 w-72 rounded bg-slate-800/70" />
            </div>
          ))}
        </div>
      ) : entries.length === 0 ? (
        <div className="rounded border border-dashed border-slate-800 bg-slate-950/40 p-3 text-xs text-slate-400">
          No audit entries recorded yet.
        </div>
      ) : (
        <ol className="space-y-2.5">
          {entries.map((entry) => {
            const isBroken = brokenFrom !== null && entry.seq >= brokenFrom;
            return (
              <li
                key={`${entry.incidentId}-${entry.seq}`}
                className={`rounded-md border p-3 text-xs ${
                  isBroken
                    ? "border-red-500/80 bg-red-950/50 text-red-100"
                    : "border-slate-800 bg-slate-950/70 text-slate-200"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ActorIcon actorType={entry.actorType} />
                    <span className="font-mono text-[11px] font-semibold text-slate-400">
                      #{entry.seq}
                    </span>
                    <span className="font-mono font-semibold text-slate-100">
                      {entry.action}
                    </span>
                    <span className="font-mono text-[11px] text-slate-400">
                      ({entry.actorType}: {entry.actorId})
                    </span>
                    {isBroken && (
                      <span className="rounded bg-red-500 px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-slate-950">
                        {entry.seq === brokenFrom ? "BROKEN" : "AFTER BREAK"}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2 font-mono text-[11px] text-slate-400">
                    <span>{formatEntryTime(entry.timestamp)}</span>
                    <span
                      title={entry.entryHash}
                      className={`rounded border px-1.5 py-0.5 ${
                        isBroken
                          ? "border-red-500/60 bg-red-950 text-red-200"
                          : "border-slate-700 bg-slate-900 text-slate-300"
                      }`}
                    >
                      {entry.entryHash.slice(0, 8)}
                    </span>
                  </div>
                </div>

                {entry.payloadSummary && (
                  <p className="mt-2 font-mono text-[11px] text-slate-300">
                    {entry.payloadSummary}
                  </p>
                )}
                {entry.reasoning && (
                  <p className="mt-1 text-xs text-slate-300">
                    <span className="text-slate-400">Reasoning: </span>
                    {entry.reasoning}
                  </p>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
