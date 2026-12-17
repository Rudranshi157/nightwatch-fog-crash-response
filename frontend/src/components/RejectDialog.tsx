import { useEffect, useRef, useState } from "react";
import { useDialogA11y } from "../hooks/useDialogA11y";
import type { Incident } from "../types";

interface RejectDialogProps {
  incident: Incident;
  open: boolean;
  operatorId: string;
  isSubmitting: boolean;
  onCancel: () => void;
  onConfirm: (reason: string, isPrank: boolean) => void;
}

export function RejectDialog({
  incident,
  open,
  operatorId,
  isSubmitting,
  onCancel,
  onConfirm,
}: RejectDialogProps) {
  const [reason, setReason] = useState("");
  const [isPrank, setIsPrank] = useState(false);
  const dialogRef = useRef<HTMLFormElement>(null);

  useDialogA11y(open, dialogRef, onCancel, isSubmitting);

  useEffect(() => {
    if (open) {
      setReason("");
      setIsPrank(false);
    }
  }, [open, incident.incidentId]);

  if (!open) return null;

  const trimmed = reason.trim();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!trimmed || isSubmitting) return;
    onConfirm(trimmed, isPrank);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reject-dialog-title"
    >
      <form
        ref={dialogRef}
        tabIndex={-1}
        onSubmit={handleSubmit}
        className="w-full max-w-lg rounded-lg border border-slate-700 bg-slate-900 p-6 shadow-2xl focus:outline-none"
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <p className="font-mono text-xs uppercase tracking-wider text-red-300">
              Close as False Alarm
            </p>
            <h3
              id="reject-dialog-title"
              className="mt-1 text-lg font-semibold text-slate-50"
            >
              Reject Incident {incident.incidentId}
            </h3>
          </div>
          <span className="font-mono text-xs text-slate-400">
            Operator: {operatorId || "op1"}
          </span>
        </div>

        <div className="mt-4 space-y-4">
          <label className="block text-xs">
            <span className="font-medium uppercase tracking-wide text-slate-300">
              Rejection Reason (required)
            </span>
            <textarea
              rows={3}
              required
              maxLength={300}
              value={reason}
              disabled={isSubmitting}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g., Highway CCTV confirms clear carriageway; duplicate drill report."
              className="mt-1.5 w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-600 focus:border-red-400 focus:outline-none disabled:opacity-50"
            />
          </label>

          <div className="rounded-md border border-slate-800 bg-slate-950/80 p-3.5">
            <label className="flex cursor-pointer items-start gap-3">
              <input
                type="checkbox"
                checked={isPrank}
                disabled={isSubmitting}
                onChange={(e) => setIsPrank(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-600 bg-slate-900 text-red-500 focus:ring-red-400"
              />
              <span className="text-sm font-medium text-slate-200">
                This was a prank call
              </span>
            </label>
            <p className="mt-2 pl-7 text-xs text-slate-400">
              Marking as a prank records the reporter ID(s) in the flagged registry.
              Repeat offenders (2+ prank flags) are queued for human legal review; no
              automatic blocking or enforcement happens.
            </p>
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
            disabled={isSubmitting || !trimmed}
            className="rounded bg-red-500 px-5 py-2.5 text-sm font-semibold text-slate-950 hover:bg-red-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isSubmitting ? "Rejecting..." : "Confirm Reject"}
          </button>
        </div>
      </form>
    </div>
  );
}
