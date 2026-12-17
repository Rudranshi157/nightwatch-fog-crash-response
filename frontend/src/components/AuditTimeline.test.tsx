import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as client from "../api/client";
import { ApiError } from "../api/errors";
import { INITIAL_AUDITS } from "../mock/seed";
import { AuditTimeline } from "./AuditTimeline";

function renderWithQuery(ui: React.ReactElement) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

describe("AuditTimeline Verify chain", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("displays green CHAIN VALID with entry count and latest hash", async () => {
    const entries = INITIAL_AUDITS["INC-2026-101"];
    vi.spyOn(client, "getAudit").mockResolvedValue(entries);
    vi.spyOn(client, "verifyAudit").mockResolvedValue({
      valid: true,
      entries: entries.length,
      latestHash: entries[entries.length - 1].entryHash,
    });

    renderWithQuery(<AuditTimeline incidentId="INC-2026-101" />);
    await screen.findByText(/4 sequential hash-chained entries/i);

    fireEvent.click(screen.getByRole("button", { name: "Verify chain" }));

    await waitFor(() => {
      expect(screen.getByText("CHAIN VALID")).toBeInTheDocument();
    });
    expect(screen.getByText("4 entries verified")).toBeInTheDocument();
    expect(
      screen.getByText(new RegExp(entries[entries.length - 1].entryHash))
    ).toBeInTheDocument();
  });

  it("displays red CHAIN BROKEN, anchorMismatch message, and marks broken and subsequent entries", async () => {
    const entries = INITIAL_AUDITS["INC-2026-101"];
    vi.spyOn(client, "getAudit").mockResolvedValue(entries);
    vi.spyOn(client, "verifyAudit").mockResolvedValue({
      valid: false,
      entries: entries.length,
      firstBrokenSeq: 2,
      anchorMismatch: true,
    });

    renderWithQuery(<AuditTimeline incidentId="INC-2026-101" />);
    await screen.findByText(/4 sequential hash-chained entries/i);

    fireEvent.click(screen.getByRole("button", { name: "Verify chain" }));

    await waitFor(() => {
      expect(screen.getByText("CHAIN BROKEN")).toBeInTheDocument();
    });
    expect(screen.getByText(/firstBrokenSeq: #2/)).toBeInTheDocument();
    expect(
      screen.getByText(/the externally stored hash does not match/i)
    ).toBeInTheDocument();
    expect(screen.getByText("BROKEN")).toBeInTheDocument();
    expect(screen.getAllByText("AFTER BREAK")).toHaveLength(2);
  });

  it("shows VITE_OPERATOR_KEY guidance when verifyAudit fails with HTTP 401 or 403", async () => {
    const entries = INITIAL_AUDITS["INC-2026-101"];
    vi.spyOn(client, "getAudit").mockResolvedValue(entries);
    vi.spyOn(client, "verifyAudit").mockRejectedValue(
      new ApiError(403, "role simulator is not allowed here")
    );

    renderWithQuery(<AuditTimeline incidentId="INC-2026-101" />);
    await screen.findByText(/4 sequential hash-chained entries/i);

    fireEvent.click(screen.getByRole("button", { name: "Verify chain" }));

    await waitFor(() => {
      expect(screen.getByText(/Authentication failed \(HTTP 403\)/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/VITE_OPERATOR_KEY/)).toBeInTheDocument();
  });

  it("shows STALE label when cached audit entries exist and a subsequent fetch fails", async () => {
    const entries = INITIAL_AUDITS["INC-2026-101"];
    const spy = vi
      .spyOn(client, "getAudit")
      .mockResolvedValueOnce(entries)
      .mockRejectedValueOnce(new Error("network down"));

    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    render(
      <QueryClientProvider client={qc}>
        <AuditTimeline incidentId="INC-2026-101" />
      </QueryClientProvider>
    );

    await screen.findByText(/4 sequential hash-chained entries/i);
    expect(screen.queryByText("STALE")).not.toBeInTheDocument();

    await qc.refetchQueries({ queryKey: ["audit", "INC-2026-101"] });

    await waitFor(() => {
      expect(screen.getByText("STALE")).toBeInTheDocument();
    });
    expect(screen.getByText(/4 sequential hash-chained entries/i)).toBeInTheDocument();
    expect(spy).toHaveBeenCalledTimes(2);
  });
});
