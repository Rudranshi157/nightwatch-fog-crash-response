import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { updateFog } from "../api/client";
import type { FogReading } from "../types";

interface FogControlPanelProps {
  fog: FogReading[];
  isStale?: boolean;
}

const PRESETS = [
  { label: "Clear (200 m)", meters: 200 },
  { label: "Fog (50 m)", meters: 50 },
  { label: "Dense (20 m)", meters: 20 },
];

export function FogControlPanel({ fog, isStale = false }: FogControlPanelProps) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(true);
  const [inputs, setInputs] = useState<Record<string, string>>({});
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setInputs((prev) => {
      const next = { ...prev };
      for (const seg of fog) {
        if (next[seg.segmentId] === undefined) {
          next[seg.segmentId] = String(seg.visibilityMeters);
        }
      }
      return next;
    });
  }, [fog]);

  const mutation = useMutation({
    mutationFn: updateFog,
    onSuccess: async (updated) => {
      setErrorMsg(null);
      setInputs((prev) => ({
        ...prev,
        [updated.segmentId]: String(updated.visibilityMeters),
      }));
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["fog"] }),
        queryClient.invalidateQueries({ queryKey: ["incidents"] }),
        queryClient.invalidateQueries({ queryKey: ["incident"] }),
      ]);
    },
    onError: (err) => {
      setErrorMsg(err instanceof Error ? err.message : "Failed to update fog");
    },
  });

  const submitVisibility = (segmentId: string, meters: number) => {
    if (!Number.isFinite(meters) || meters <= 0 || meters > 10000) {
      setErrorMsg("Visibility must be between 1 and 10,000 m.");
      return;
    }
    mutation.mutate({ segmentId, visibilityMeters: meters });
  };

  return (
    <div className="rounded-md border border-slate-800 bg-slate-950/80">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between px-3 py-2.5 text-left hover:bg-slate-900/80"
      >
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-200">
            Fog Control
          </span>
          <span className="rounded border border-amber-500/40 bg-amber-500/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-amber-300">
            Demo control
          </span>
          {isStale && (
            <span className="rounded border border-amber-500/60 bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-amber-300">
              STALE
            </span>
          )}
        </div>
        <span className="font-mono text-xs text-slate-400">
          {open ? "Hide" : "Show"}
        </span>
      </button>

      {open && (
        <div className="space-y-3 border-t border-slate-800 p-3">
          {errorMsg && (
            <div className="rounded border border-red-500/50 bg-red-950/60 px-2.5 py-1.5 text-xs text-red-200">
              {errorMsg}
            </div>
          )}

          {fog.map((seg) => {
            const rawVal = inputs[seg.segmentId] ?? String(seg.visibilityMeters);
            return (
              <div
                key={seg.segmentId}
                className="rounded border border-slate-800 bg-slate-900/70 p-2.5 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-semibold text-slate-100">
                    {seg.segmentId}{" "}
                    <span className="font-normal text-slate-400">
                      (KM {seg.kmStart}–{seg.kmEnd})
                    </span>
                  </span>
                  <span className="font-mono text-sky-300">
                    {seg.visibilityMeters} m
                  </span>
                </div>

                <div className="mt-2 flex flex-wrap gap-1.5">
                  {PRESETS.map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      disabled={mutation.isPending}
                      onClick={() => submitVisibility(seg.segmentId, p.meters)}
                      className={`rounded border px-2 py-1 text-[11px] font-medium transition-colors disabled:opacity-50 ${
                        seg.visibilityMeters === p.meters
                          ? "border-sky-400 bg-sky-500/20 text-sky-200"
                          : "border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-500"
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>

                <form
                  className="mt-2 flex items-center gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    submitVisibility(seg.segmentId, Number(rawVal));
                  }}
                >
                  <label className="sr-only" htmlFor={`fog-${seg.segmentId}`}>
                    Visibility in meters for {seg.segmentId}
                  </label>
                  <input
                    id={`fog-${seg.segmentId}`}
                    type="number"
                    min={1}
                    max={10000}
                    value={rawVal}
                    disabled={mutation.isPending}
                    onChange={(e) =>
                      setInputs((prev) => ({
                        ...prev,
                        [seg.segmentId]: e.target.value,
                      }))
                    }
                    className="w-24 rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-slate-100 focus:border-sky-400 focus:outline-none"
                  />
                  <span className="text-[11px] text-slate-400">meters</span>
                  <button
                    type="submit"
                    disabled={mutation.isPending}
                    className="ml-auto rounded border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-50"
                  >
                    Set
                  </button>
                </form>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
