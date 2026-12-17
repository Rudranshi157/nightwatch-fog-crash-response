import type { Responder, ResponderStatus } from "../types";

interface ResponderTableProps {
  responders: Responder[];
  isLoading?: boolean;
  isStale?: boolean;
}

const STATUS_BADGE: Record<ResponderStatus, string> = {
  AVAILABLE: "border-emerald-500/50 bg-emerald-500/15 text-emerald-300",
  EN_ROUTE: "border-amber-500/60 bg-amber-500/20 text-amber-200",
  BUSY: "border-red-500/60 bg-red-500/20 text-red-200",
};

export function ResponderTable({
  responders,
  isLoading = false,
  isStale = false,
}: ResponderTableProps) {
  return (
    <div className="rounded-md border border-slate-800 bg-slate-950/80 p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
          Responder Status
        </h3>
        <div className="flex items-center gap-1.5">
          {isStale && (
            <span className="rounded border border-amber-500/60 bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-amber-300">
              STALE
            </span>
          )}
          <span className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
            simulated data
          </span>
        </div>
      </div>

      {isLoading && responders.length === 0 ? (
        <div aria-busy="true" aria-label="Loading responders" className="space-y-2 py-1">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-7 rounded bg-slate-800/70" />
          ))}
        </div>
      ) : responders.length === 0 ? (
        <div className="rounded border border-dashed border-slate-800 bg-slate-950/40 p-3 text-xs text-slate-400">
          No responders available.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-[11px] uppercase text-slate-400">
                <th className="py-1.5 pr-2 font-medium">Unit</th>
                <th className="py-1.5 pr-2 font-medium">Type</th>
                <th className="py-1.5 pr-2 font-medium">KM</th>
                <th className="py-1.5 text-right font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {responders.map((r) => (
                <tr key={r.unitId} className="text-slate-200">
                  <td className="py-2 pr-2">
                    <div className="font-mono font-semibold text-slate-100">
                      {r.unitId}
                    </div>
                    <div className="text-[11px] text-slate-400">{r.name}</div>
                  </td>
                  <td className="py-2 pr-2 font-mono text-[11px] text-slate-300">
                    {r.type}
                  </td>
                  <td className="py-2 pr-2 font-mono text-slate-200">
                    KM {r.kmMarker}
                  </td>
                  <td className="py-2 text-right">
                    <span
                      className={`inline-block rounded border px-2 py-0.5 font-mono text-[11px] font-semibold ${STATUS_BADGE[r.status]}`}
                    >
                      {r.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
