import { describe, expect, it } from "vitest";
import { ApiError } from "../api/errors";
import { MockStore } from "./store";

describe("MockStore stateful contract", () => {
  it("seeds 4 incidents covering CRITICAL pileup, LOW severity, LOW confidence, and DISPATCHED", async () => {
    const store = new MockStore();
    const list = await store.getIncidents();
    expect(list).toHaveLength(4);
    expect(list.find((i) => i.incidentId === "INC-2026-101")?.severity).toBe("CRITICAL");
    expect(list.find((i) => i.incidentId === "INC-2026-102")?.severity).toBe("LOW");
    expect(list.find((i) => i.incidentId === "INC-2026-103")?.confidenceLevel).toBe("LOW");
    expect(list.find((i) => i.incidentId === "INC-2026-104")?.status).toBe("DISPATCHED");
  });

  it("moves incident to DISPATCHED on approve, appends audit entries, and throws 409 on second approve", async () => {
    const store = new MockStore();
    const res = await store.approveIncident("INC-2026-101", {
      operatorId: "op1",
      mode: "FULL",
    });
    expect(res.status).toBe("DISPATCHED");
    expect(res.alertResults).toHaveLength(3);

    const updated = await store.getIncident("INC-2026-101");
    expect(updated.status).toBe("DISPATCHED");

    const audit = await store.getAudit("INC-2026-101");
    expect(audit.map((a) => a.action).slice(-2)).toEqual([
      "OPERATOR_APPROVED",
      "ALERT_SENT",
    ]);

    try {
      await store.approveIncident("INC-2026-101", { operatorId: "op2", mode: "FULL" });
      expect.unreachable("Expected 409 on second approve");
    } catch (err) {
      expect(err).toBeInstanceOf(ApiError);
      expect((err as ApiError).status).toBe(409);
    }
  });

  it("rejects mode FULL on a LOW-confidence incident with 400 and allows SOFT_WARNING", async () => {
    const store = new MockStore();

    try {
      await store.approveIncident("INC-2026-103", { operatorId: "op1", mode: "FULL" });
      expect.unreachable("Expected 400 for FULL on LOW confidence");
    } catch (err) {
      expect(err).toBeInstanceOf(ApiError);
      expect((err as ApiError).status).toBe(400);
    }

    const soft = await store.approveIncident("INC-2026-103", {
      operatorId: "op1",
      mode: "SOFT_WARNING",
    });
    expect(soft.status).toBe("DISPATCHED");
    expect(soft.alertResults).toHaveLength(1);
    expect(soft.alertResults[0].topic).toBe("toll");
  });

  it("detects tampered audit row and restores valid chain", async () => {
    const store = new MockStore();
    const validBefore = await store.verifyAudit("INC-2026-101");
    expect(validBefore.valid).toBe(true);

    expect(store.toggleAuditTamper("INC-2026-101")).toBe(true);
    const broken = await store.verifyAudit("INC-2026-101");
    expect(broken.valid).toBe(false);
    expect(broken.firstBrokenSeq).toBe(2);

    expect(store.toggleAuditTamper("INC-2026-101")).toBe(false);
    const validAfter = await store.verifyAudit("INC-2026-101");
    expect(validAfter.valid).toBe(true);
  });
});
