import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { INITIAL_INCIDENTS } from "../mock/seed";
import { ApproveDialog } from "./ApproveDialog";

const baseIncident = INITIAL_INCIDENTS[0];

describe("ApproveDialog", () => {
  it("renders recipients for FULL mode and submits edited speed and warning text", () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();

    render(
      <ApproveDialog
        incident={baseIncident}
        mode="FULL"
        operatorId="op1"
        isSubmitting={false}
        onCancel={onCancel}
        onConfirm={onConfirm}
      />
    );

    expect(screen.getByText("Confirm Full Incident Dispatch")).toBeInTheDocument();
    expect(screen.getByText(/SNS:toll/)).toBeInTheDocument();
    expect(screen.getByText(/SNS:ambulance/)).toBeInTheDocument();
    expect(screen.getByText(/SNS:police/)).toBeInTheDocument();

    const speedInput = screen.getByLabelText(/Safe Speed/i);
    fireEvent.change(speedInput, { target: { value: "30" } });

    const warningInput = screen.getByLabelText(/Toll \/ VMS Warning Text/i);
    fireEvent.change(warningInput, { target: { value: "Updated KM 42 warning" } });

    fireEvent.click(screen.getByRole("button", { name: "Confirm & Send Alerts" }));
    expect(onConfirm).toHaveBeenCalledWith({
      safeSpeedKmph: 30,
      warningText: "Updated KM 42 warning",
    });
  });

  it("closes on Escape and traps focus inside the dialog", () => {
    const onCancel = vi.fn();

    render(
      <ApproveDialog
        incident={baseIncident}
        mode="SOFT_WARNING"
        operatorId="op1"
        isSubmitting={false}
        onCancel={onCancel}
        onConfirm={vi.fn()}
      />
    );

    const speedInput = screen.getByLabelText(/Safe Speed/i);
    expect(document.activeElement).toBe(speedInput);

    const confirmBtn = screen.getByRole("button", { name: "Confirm Soft Warning" });
    confirmBtn.focus();
    fireEvent.keyDown(document, { key: "Tab" });
    expect(document.activeElement).toBe(speedInput);

    fireEvent.keyDown(document, { key: "Escape" });
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("disables action buttons while request is in flight", () => {
    const onCancel = vi.fn();
    render(
      <ApproveDialog
        incident={baseIncident}
        mode="FULL"
        operatorId="op1"
        isSubmitting={true}
        onCancel={onCancel}
        onConfirm={vi.fn()}
      />
    );

    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Sending Alerts..." })).toBeDisabled();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(onCancel).not.toHaveBeenCalled();
  });

  it("does not reset focus when parent rerenders with a new onCancel callback", () => {
    const firstCancel = vi.fn();
    const secondCancel = vi.fn();

    const { rerender } = render(
      <ApproveDialog
        incident={baseIncident}
        mode="FULL"
        operatorId="op1"
        isSubmitting={false}
        onCancel={firstCancel}
        onConfirm={vi.fn()}
      />
    );

    const warningInput = screen.getByLabelText(/Toll \/ VMS Warning Text/i);
    warningInput.focus();
    expect(document.activeElement).toBe(warningInput);

    rerender(
      <ApproveDialog
        incident={baseIncident}
        mode="FULL"
        operatorId="op1"
        isSubmitting={false}
        onCancel={secondCancel}
        onConfirm={vi.fn()}
      />
    );

    expect(document.activeElement).toBe(warningInput);
    fireEvent.change(screen.getByLabelText(/Safe Speed/i), { target: { value: "2" } });
    expect(screen.getByText("Enter 5-120 km/h")).toBeInTheDocument();
  });
});
