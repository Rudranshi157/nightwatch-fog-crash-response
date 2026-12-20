import { useEffect, useRef, useState } from "react";
import { useDialogA11y } from "../hooks/useDialogA11y";
import type { ApprovalMode, ApproveEdits, Incident } from "../types";
import { hasValidKm, hasValidWarningZone } from "../utils/location";

interface ApproveDialogProps {
  incident: Incident;
  mode: ApprovalMode | null;
  operatorId: string;
  isSubmitting: boolean;
  onCancel: () => void;
  onConfirm: (edits?: ApproveEdits) => void;
}

export function ApproveDialog({
  incident,
  mode,
  operatorId,
  isSubmitting,
  onCancel,
  onConfirm,
}: ApproveDialogProps) {
  const initialSpeed = incident.safeSpeedKmph ?? 40;
  const softWarningFallback = (spd: number) =>
    hasValidKm(incident.location?.kmMarker)
      ? `Fog accident reported ahead near KM ${incident.location.kmMarker}. Slow down to ${spd} km/h.`
      : `Fog accident reported ahead. Slow down to ${spd} km/h.`;
  const initialWarning =
    mode === "SOFT_WARNING"
      ? incident.alertTexts?.softWarning || softWarningFallback(initialSpeed)
      : incident.alertTexts?.toll || "";

  const [safeSpeed, setSafeSpeed] = useState<string>(String(initialSpeed));
  const [warningText, setWarningText] = useState<string>(initialWarning);
  const dialogRef = useRef<HTMLFormElement>(null);

  useDialogA11y(Boolean(mode), dialogRef, onCancel, isSubmitting);

  useEffect(() => {
    if (!mode) return;
    const spd = incident.safeSpeedKmph ?? 40;
    setSafeSpeed(String(spd));
    setWarningText(
      mode === "SOFT_WARNING"
        ? incident.alertTexts?.softWarning || softWarningFallback(spd)
        : incident.alertTexts?.toll || ""
    );
  }, [mode, incident]);

  if (!mode) return null;

  const parsedSpeed = Number(safeSpeed);
  const speedValid = Number.isFinite(parsedSpeed) && parsedSpeed >= 5 && parsedSpeed <= 120;
  const cleanWarning = warningText.trim();
  const isFull = mode === "FULL";
  const amb = incident.proposedUnits?.ambulance;
  const pol = incident.proposedUnits?.police;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!speedValid || isSubmitting) return;
    const edits: ApproveEdits = {};
    if (parsedSpeed !== initialSpeed) edits.safeSpeedKmph = parsedSpeed;
    if (cleanWarning && cleanWarning !== initialWarning) edits.warningText = cleanWarning;
    onConfirm(Object.keys(edits).length ? edits : undefined);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="approve-dialog-title"
    >
      <form
        ref={dialogRef}
        tabIndex={-1}
        onSubmit={handleSubmit}
        className="w-full max-w-xl rounded-lg border border-slate-700 bg-slate-900 p-6 shadow-2xl focus:outline-none"
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <p className="font-mono text-xs uppercase tracking-wider text-amber-300">
              Human-in-the-Loop Dispatch Gate
            </p>
            <h3
              id="approve-dialog-title"
              className="mt-1 text-lg font-semibold text-slate-50"
            >
              {isFull ? "Confirm Full Incident Dispatch" : "Confirm Soft Warning Only"}
            </h3>
          </div>
          <span className="rounded border border-slate-700 bg-slate-950 px-2.5 py-1 font-mono text-xs text-slate-200">
            {incident.incidentId}
          </span>
        </div>

        <div className="mt-4 space-y-4 text-sm">
          <div className="rounded-md border border-slate-800 bg-slate-950/80 p-3.5">
            <div className="text-xs font-semibold uppercase tracking-wide text-slate-400">
              Alerts To Be Sent (Operator: <span className="font-mono text-slate-200">{operatorId || "op1"}</span>)
            </div>
            <ul className="mt-2 space-y-1.5 text-xs text-slate-200">
              <li>
                <span className="font-mono text-sky-300">SNS:toll</span> -{" "}
                {hasValidWarningZone(incident.upstreamWarningZone)
                  ? `KM ${incident.upstreamWarningZone.startKm} to KM ${incident.upstreamWarningZone.endKm}` +
                    (incident.upstreamWarningZone.tollPlaza
                      ? ` (${incident.upstreamWarningZone.tollPlaza})`
                      : "")
                  : hasValidKm(incident.location?.kmMarker)
                    ? `KM ${incident.location.kmMarker}`
                    : "Location verification required"}
              </li>
              {isFull ? (
                <>
                  <li>
                    <span className="font-mono text-sky-300">SNS:ambulance</span> -{" "}
                    {amb ? `${amb.unitId} (ETA ${amb.etaMinutes ?? "?"} min)` : "No unit assigned"}
                  </li>
                  <li>
                    <span className="font-mono text-sky-300">SNS:police</span> -{" "}
                    {pol ? `${pol.unitId} (ETA ${pol.etaMinutes ?? "?"} min)` : "No unit assigned"}
                  </li>
                </>
              ) : (
                <li className="text-amber-300">
                  Emergency units (ambulance &amp; police) will NOT be dispatched in SOFT_WARNING mode.
                </li>
              )}
            </ul>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <label className="block text-xs">
              <span className="font-medium uppercase tracking-wide text-slate-300">
                Safe Speed (km/h)
              </span>
              <input
                type="number"
                min={5}
                max={120}
                step={5}
                value={safeSpeed}
                disabled={isSubmitting}
                onChange={(e) => setSafeSpeed(e.target.value)}
                className="mt-1.5 w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-sm text-slate-100 focus:border-sky-400 focus:outline-none disabled:opacity-50"
              />
              {!speedValid && (
                <span className="mt-1 block text-[11px] text-red-400">
                  Enter 5-120 km/h
                </span>
              )}
            </label>

            <label className="block text-xs sm:col-span-2">
              <span className="font-medium uppercase tracking-wide text-slate-300">
                {isFull ? "Toll / VMS Warning Text" : "Soft Warning Text"}
              </span>
              <textarea
                rows={3}
                maxLength={300}
                value={warningText}
                disabled={isSubmitting}
                onChange={(e) => setWarningText(e.target.value)}
                className="mt-1.5 w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 focus:border-sky-400 focus:outline-none disabled:opacity-50"
              />
            </label>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-end gap-3 border-t border-slate-800 pt-4">
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onCancel}
            className="rounded border border-slate-700 bg-slate-800 px-4 py-2.5 text-sm font-medium text-slate-200 hover:bg-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSubmitting || !speedValid}
            className={`rounded px-5 py-2.5 text-sm font-semibold text-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 disabled:cursor-not-allowed disabled:opacity-50 ${
              isFull
                ? "bg-emerald-400 hover:bg-emerald-300"
                : "bg-amber-400 hover:bg-amber-300"
            }`}
          >
            {isSubmitting
              ? "Sending Alerts..."
              : isFull
                ? "Confirm & Send Alerts"
                : "Confirm Soft Warning"}
          </button>
        </div>
      </form>
    </div>
  );
}
