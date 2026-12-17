import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

function jsonResponse(status: number, body: unknown, statusText = "Error"): Response {
  return new Response(JSON.stringify(body), {
    status,
    statusText,
    headers: { "content-type": "application/json" },
  });
}

async function loadLiveClient() {
  vi.resetModules();
  vi.stubEnv("VITE_USE_MOCK", "false");
  vi.stubEnv("VITE_API_URL", "http://localhost:3000");
  vi.stubEnv("VITE_OPERATOR_KEY", "operator-key");
  vi.stubEnv("VITE_SIMULATOR_KEY", "simulator-key");
  return import("./client");
}

describe("API client error mapping and headers", () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("omits x-api-key on GET /health and sends it on operator and simulator calls", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(
          200,
          { status: "ok", version: "1.0.0", storage: "memory", ai: "fallback-only" },
          "OK"
        )
      )
      .mockResolvedValueOnce(jsonResponse(200, [], "OK"))
      .mockResolvedValueOnce(jsonResponse(202, { reportId: "RPT-1" }, "Accepted"));
    vi.stubGlobal("fetch", fetchMock);

    const { getHealth, getIncidents, postReport } = await loadLiveClient();

    await getHealth();
    await getIncidents();
    await postReport({
      text: "crash",
      lat: 28.6,
      lon: 77.2,
      source: "SIMULATOR",
    });

    const healthHeaders = fetchMock.mock.calls[0][1].headers as Headers;
    const incidentsHeaders = fetchMock.mock.calls[1][1].headers as Headers;
    const reportHeaders = fetchMock.mock.calls[2][1].headers as Headers;

    expect(healthHeaders.has("x-api-key")).toBe(false);
    expect(incidentsHeaders.get("x-api-key")).toBe("operator-key");
    expect(reportHeaders.get("x-api-key")).toBe("simulator-key");
  });

  it.each([
    [401, { error: "missing or invalid API key" }, "missing or invalid API key"],
    [
      403,
      { error: "role simulator is not allowed here" },
      "role simulator is not allowed here",
    ],
    [409, { error: "already DISPATCHED" }, "already DISPATCHED"],
    [500, { error: "internal error" }, "internal error"],
  ])(
    "maps HTTP %i to ApiError with status and message",
    async (status, payload, expectedMsg) => {
      const fetchMock = vi.fn().mockResolvedValueOnce(jsonResponse(status, payload));
      vi.stubGlobal("fetch", fetchMock);

      const { ApiError, approveIncident } = await loadLiveClient();

      try {
        await approveIncident("INC-2026-101", { operatorId: "op1", mode: "FULL" });
        expect.unreachable("Expected ApiError to be thrown");
      } catch (err) {
        expect(err).toBeInstanceOf(ApiError);
        const apiErr = err as InstanceType<typeof ApiError>;
        expect(apiErr.status).toBe(status);
        expect(apiErr.message).toBe(expectedMsg);
      }
    }
  );

  it("preserves alertResults payload on HTTP 502 partial alert failures", async () => {
    const body = {
      status: "DISPATCHED",
      mode: "FULL",
      alertResults: [
        { topic: "toll", ok: true, messageId: "m1" },
        { topic: "police", ok: false, error: "SNS timeout" },
      ],
      error: "some alerts failed; use POST /incidents/:id/resend-alerts",
    };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(502, body, "Bad Gateway"));
    vi.stubGlobal("fetch", fetchMock);

    const { ApiError, approveIncident } = await loadLiveClient();

    try {
      await approveIncident("INC-2026-101", { operatorId: "op1", mode: "FULL" });
      expect.unreachable("Expected ApiError");
    } catch (err) {
      expect(err).toBeInstanceOf(ApiError);
      const apiErr = err as InstanceType<typeof ApiError>;
      expect(apiErr.status).toBe(502);
      expect(apiErr.message).toContain("some alerts failed");
      expect(apiErr.data).toEqual(body);
    }
  });
});
