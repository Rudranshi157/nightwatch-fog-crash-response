import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { postReport } from "../api/client";
import type { PostReportInput } from "../types";

const kmToLat = (km: number) => Number((28.6 + (km - 38) * 0.009).toFixed(5));

const PILEUP_TEXTS = [
  "gaadi mein aag lag gayi, bada accident",
  "3 cars pileup, fog very dense",
  "truck and car collided, someone trapped",
  "gadi phans gayi, injured people",
  "big crash near toll, fire visible",
  "multiple vehicles crashed, help",
  "accident ho gaya, ghayal log",
  "pileup, cannot see anything",
];

export function DemoDrawer() {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(true);
  const [status, setStatus] = useState<string | null>(null);

  const sendBatch = useMutation({
    mutationFn: async (reports: PostReportInput[]) => {
      const ids: string[] = [];
      for (const r of reports) {
        const res = await postReport(r);
        ids.push(res.reportId);
      }
      return ids;
    },
    onSuccess: async (ids) => {
      setStatus(
        ids.length === 1
          ? `Sent ${ids[0]} (simulator key)`
          : `Sent ${ids.length} reports (${ids[0]} .. ${ids[ids.length - 1]})`
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["incidents"] }),
        queryClient.invalidateQueries({ queryKey: ["incident"] }),
        queryClient.invalidateQueries({ queryKey: ["audit"] }),
      ]);
    },
    onError: (err) => {
      setStatus(
        `Failed: ${err instanceof Error ? err.message : "Could not send reports"}`
      );
    },
  });

  const handleMainPileup = () => {
    const batch: PostReportInput[] = PILEUP_TEXTS.map((text, i) => ({
      text,
      lat: Number((kmToLat(42) + i * 0.0003).toFixed(5)),
      lon: 77.2,
      kmMarker: 42,
      direction: "UP",
      source: i === 5 ? "TOLL_SENSOR" : i === 4 ? "VOICE" : "CALLER",
      reporterId: `sim-${i}`,
    }));
    batch.push({
      text: "small accident here near KM 56",
      lat: kmToLat(56),
      lon: 77.2,
      kmMarker: 56,
      direction: "UP",
      source: "CALLER",
      reporterId: "sim-far",
    });
    sendBatch.mutate(batch);
  };

  const handleSingleReport = () => {
    sendBatch.mutate([
      {
        text: "gaadi mein aag lag gayi near KM 72, dense fog",
        lat: kmToLat(72),
        lon: 77.2,
        kmMarker: 72,
        direction: "UP",
        source: "CALLER",
        reporterId: `sim-single-${Date.now().toString(36)}`,
      },
    ]);
  };

  const handlePrankReport = () => {
    sendBatch.mutate([
      {
        text: "fake pileup reported near KM 66, 10 cars burning",
        lat: kmToLat(66),
        lon: 77.2,
        kmMarker: 66,
        direction: "DOWN",
        source: "CALLER",
        reporterId: "prank-sim-77",
      },
    ]);
  };

  // TODO(C): add a "Run full simulator scenario" button that calls POST /simulator/run once C implements it; hide the button if the endpoint returns 404.

  return (
    <aside className="border-b border-amber-500/40 bg-slate-900/95 px-6 py-2.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="rounded border border-amber-500/60 bg-amber-500/15 px-2 py-0.5 font-mono text-[11px] font-bold uppercase tracking-wider text-amber-300">
            Simulated reports
          </span>
          <span className="text-xs text-slate-400">
            Demo drawer (?demo=1) using simulator key
          </span>
          {status && (
            <span className="rounded border border-slate-700 bg-slate-950 px-2 py-0.5 font-mono text-xs text-emerald-300">
              {status}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="rounded border border-slate-700 bg-slate-950 px-2.5 py-1 font-mono text-xs text-slate-300 hover:border-slate-500"
        >
          {open ? "Hide drawer" : "Show drawer"}
        </button>
      </div>

      {open && (
        <div className="mt-2.5 flex flex-wrap gap-2.5">
          <button
            type="button"
            disabled={sendBatch.isPending}
            onClick={handleMainPileup}
            className="rounded border border-amber-500/60 bg-amber-500/20 px-3.5 py-2 text-xs font-semibold text-amber-200 hover:bg-amber-500/30 disabled:opacity-50"
          >
            Send main pileup (8 reports + 1 far away)
          </button>

          <button
            type="button"
            disabled={sendBatch.isPending}
            onClick={handleSingleReport}
            className="rounded border border-sky-500/60 bg-sky-500/20 px-3.5 py-2 text-xs font-semibold text-sky-200 hover:bg-sky-500/30 disabled:opacity-50"
          >
            Send single report
          </button>

          <button
            type="button"
            disabled={sendBatch.isPending}
            onClick={handlePrankReport}
            className="rounded border border-red-500/60 bg-red-500/20 px-3.5 py-2 text-xs font-semibold text-red-200 hover:bg-red-500/30 disabled:opacity-50"
          >
            Send prank report
          </button>
        </div>
      )}
    </aside>
  );
}
