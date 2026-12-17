import type { FlaggedReporter } from "../types";

interface FlaggedReportersPanelProps {
  flagged: FlaggedReporter[];
  isStale?: boolean;
}

export function FlaggedReportersPanel({
  flagged,
  isStale = false,
}: FlaggedReportersPanelProps) {
  return (
    <div className="rounded-md border border-slate-800 bg-slate-950/80 p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
          Flagged Reporters
        </h3>
        <div className="flex items-center gap-1.5">
          {isStale && (
            <span className="rounded border border-amber-500/60 bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-amber-300">
              STALE
            </span>
          )}
          <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[11px] text-slate-200">
            {flagged.length}
          </span>
        </div>
      </div>

      <p className="mb-2.5 text-[11px] text-slate-400">
        A human and legal team decide any action; nothing happens automatically.
      </p>

      {flagged.length === 0 ? (
        <div className="rounded border border-dashed border-slate-800 bg-slate-950/40 p-3 text-xs text-slate-500">
          No flagged prank reporters recorded yet.
        </div>
      ) : (
        <div className="space-y-2">
          {flagged.map((f) => (
            <div
              key={f.reporterId}
              className="rounded border border-slate-800 bg-slate-900/80 p-2.5 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono font-semibold text-slate-100">
                  {f.reporterId}
                </span>
                <div className="flex items-center gap-1.5">
                  <span className="rounded border border-slate-700 bg-slate-950 px-2 py-0.5 font-mono text-[11px] text-slate-200">
                    {f.prankCount} {f.prankCount === 1 ? "prank" : "pranks"}
                  </span>
                  {f.legalReview && (
                    <span className="rounded border border-red-500/70 bg-red-500/20 px-2 py-0.5 text-[11px] font-semibold text-red-200">
                      Legal review needed
                    </span>
                  )}
                </div>
              </div>
              <div className="mt-1.5 font-mono text-[11px] text-slate-400">
                Incidents: {f.incidents.join(", ")}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
