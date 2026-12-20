import type {
  AlertResult,
  ApproveIncidentInput,
  ApproveIncidentResponse,
  AuditEntry,
  FlaggedReporter,
  FogReading,
  HealthStatus,
  Incident,
  IncidentStatus,
  IncidentSummary,
  NotificationListResponse,
  NotificationRecipientType,
  NotificationStatus,
  PostReportInput,
  PostReportResponse,
  RejectIncidentInput,
  RejectIncidentResponse,
  Report,
  ResendAlertsResponse,
  Responder,
  SimulatedNotification,
  SimulatedRecipient,
  UpdateFogInput,
  UpdateStatusInput,
  VerifyResult,
} from "../types";
import { ApiError } from "../api/errors";
import {
  INITIAL_AUDITS,
  INITIAL_FLAGGED,
  INITIAL_FOG,
  INITIAL_INCIDENTS,
  INITIAL_REPORTS,
  INITIAL_RESPONDERS,
  mockHash,
} from "./seed";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function safeSpeedFromVis(visibilityMeters: number): number {
  const t = 1.5;
  const mu = 0.3;
  const g = 9.81;
  const a = 1 / (2 * mu * g);
  const v = (-t + Math.sqrt(t * t + 4 * a * visibilityMeters)) / (2 * a);
  return Math.max(10, Math.floor((v * 3.6) / 5) * 5);
}

const zoneLengthKm = (vis: number) => (vis < 30 ? 4 : vis <= 100 ? 3 : 2);

function extractMockFacts(text: string) {
  const t = text.toLowerCase();
  const fire = /fire|aag|burning|flames|dhuan/.test(t);
  const injuries = /injur|hurt|ghayal|blood|khoon|chot/.test(t);
  const trapped = /trapped|stuck inside|phans|phasa|fas gaye/.test(t);
  let vehicleCount = 1;
  if (/pileup|pile-up|pile up|3 cars|multiple/.test(t)) vehicleCount = 3;
  else if (/two|2/.test(t)) vehicleCount = 2;
  return { vehicleCount, fire, injuries, trapped };
}

function severityFromMock(
  f: { vehicleCount: number; fire: boolean; injuries: boolean; trapped: boolean },
  count: number
): "CRITICAL" | "HIGH" | "MEDIUM" | "LOW" {
  if (f.fire || f.trapped || f.vehicleCount >= 3) return "CRITICAL";
  if (f.injuries || f.vehicleCount === 2) return "HIGH";
  return count <= 1 ? "LOW" : "MEDIUM";
}

function confidenceFromMock(count: number, sources: string[]) {
  let score = 0.25 + 0.12 * count;
  if (new Set(sources).size > 1) score += 0.1;
  score = Math.min(1, Number(score.toFixed(2)));
  const level: "LOW" | "MEDIUM" | "HIGH" =
    score < 0.5 ? "LOW" : score <= 0.8 ? "MEDIUM" : "HIGH";
  return { confidenceScore: score, confidenceLevel: level };
}

export class MockStore {
  private incidents: Incident[] = clone(INITIAL_INCIDENTS);
  private reports: Report[] = clone(INITIAL_REPORTS);
  private responders: Responder[] = clone(INITIAL_RESPONDERS);
  private fog: FogReading[] = clone(INITIAL_FOG);
  private audits: Record<string, AuditEntry[]> = clone(INITIAL_AUDITS);
  private originalAuditPayloads: Record<string, Record<number, string>> = {};
  private flagged: FlaggedReporter[] = clone(INITIAL_FLAGGED);
  private nextIncNum = 105;
  private nextRptNum = 14;

  private appendAudit(
    incidentId: string,
    entry: Omit<AuditEntry, "incidentId" | "seq" | "prevHash" | "entryHash" | "timestamp">
  ): AuditEntry {
    const chain = this.audits[incidentId] || [];
    const last = chain[chain.length - 1];
    const seq = last ? last.seq + 1 : 1;
    const prevHash = last ? last.entryHash : "GENESIS";
    const timestamp = new Date().toISOString();
    const entryHash = mockHash(
      [
        incidentId,
        seq,
        timestamp,
        entry.actorType,
        entry.actorId,
        entry.action,
        entry.payloadSummary,
        prevHash,
      ].join("|")
    );
    const full: AuditEntry = {
      incidentId,
      seq,
      timestamp,
      ...entry,
      prevHash,
      entryHash,
    };
    this.audits[incidentId] = [...chain, full];
    return full;
  }

  private findIncident(id: string): Incident {
    const inc = this.incidents.find((i) => i.incidentId === id);
    if (!inc) throw new ApiError(404, "unknown incident");
    return inc;
  }

  async getHealth(): Promise<HealthStatus> {
    return {
      status: "ok",
      version: "1.0.0",
      storage: "mock",
      ai: "mock-stateful",
    };
  }

  async postReport(input: PostReportInput): Promise<PostReportResponse> {
    const reportId = `RPT-${String(this.nextRptNum++).padStart(5, "0")}`;
    const now = new Date().toISOString();
    const km = input.kmMarker ?? 42;
    const dir = input.direction ?? "UP";
    const flaggedRec = input.reporterId
      ? this.flagged.find((f) => f.reporterId === input.reporterId)
      : undefined;

    const report: Report = {
      reportId,
      text: input.text,
      lat: input.lat,
      lon: input.lon,
      kmMarker: km,
      direction: dir,
      source: input.source,
      reporterId: input.reporterId,
      createdAt: input.timestamp || now,
      receivedAt: now,
      incidentId: null,
      reporterFlagged: !!(flaggedRec && flaggedRec.legalReview),
    };

    const existing = this.incidents.find(
      (i) =>
        i.status === "PENDING_APPROVAL" &&
        (i.location.direction || "UP") === dir &&
        i.location.kmMarker !== null &&
        Math.abs(i.location.kmMarker - km) <= 1.5
    );

    if (existing) {
      report.incidentId = existing.incidentId;
      existing.mergedReportIds.push(reportId);
      existing.reportCount += 1;
      existing.sources.push(input.source);
      if (input.reporterId && !existing.reporters.includes(input.reporterId)) {
        existing.reporters.push(input.reporterId);
      }
      if (report.reporterFlagged) existing.flaggedReporterPresent = true;
      const f = extractMockFacts(input.text);
      existing.extractedFacts = {
        vehicleCount: Math.max(existing.extractedFacts.vehicleCount, f.vehicleCount),
        fire: existing.extractedFacts.fire || f.fire,
        injuries: existing.extractedFacts.injuries || f.injuries,
        trapped: existing.extractedFacts.trapped || f.trapped,
      };
      const conf = confidenceFromMock(existing.reportCount, existing.sources);
      existing.confidenceScore = conf.confidenceScore;
      existing.confidenceLevel = conf.confidenceLevel;
      existing.severity = severityFromMock(existing.extractedFacts, existing.reportCount);
      existing.summary = `${existing.reportCount} reports describe one incident near KM ${existing.location.kmMarker}.`;
      existing.updatedAt = now;
      existing.lastReportAt = now;
      existing.version += 1;
      this.appendAudit(existing.incidentId, {
        actorType: "SYSTEM",
        actorId: "worker",
        action: "REPORT_RECEIVED",
        reasoning: "",
        payloadSummary: `${reportId} ${input.source}: ${input.text.slice(0, 80)}`,
      });
      this.appendAudit(existing.incidentId, {
        actorType: "AI_AGENT",
        actorId: "cluster-rules",
        action: "CLUSTER_MERGED",
        reasoning: `Merged within 1.5 km on ${dir} carriageway (mock).`,
        payloadSummary: `${reportId} merged, count=${existing.reportCount}`,
      });
    } else {
      const incidentId = `INC-2026-${this.nextIncNum++}`;
      report.incidentId = incidentId;
      const seg = this.fog.find((s) => km >= s.kmStart && km <= s.kmEnd);
      const vis = seg ? seg.visibilityMeters : 200;
      const speed = safeSpeedFromVis(vis);
      const len = zoneLengthKm(vis);
      const startKm = dir === "DOWN" ? km : km - len;
      const endKm = dir === "DOWN" ? km + len : km;
      const facts = extractMockFacts(input.text);
      const conf = confidenceFromMock(1, [input.source]);
      const sev = severityFromMock(facts, 1);
      const inc: Incident = {
        incidentId,
        status: "PENDING_APPROVAL",
        location: { lat: input.lat, lon: input.lon, kmMarker: km, direction: dir },
        reportCount: 1,
        mergedReportIds: [reportId],
        sources: [input.source],
        reporters: input.reporterId ? [input.reporterId] : [],
        flaggedReporterPresent: !!report.reporterFlagged,
        extractedFacts: facts,
        confidenceScore: conf.confidenceScore,
        confidenceLevel: conf.confidenceLevel,
        severity: sev,
        summary: `Single report near KM ${km}.`,
        aiReasoning: "No open incident within 1.5 km (mock).",
        usedLLM: false,
        aiFallback: false,
        fogVisibilityMeters: vis,
        safeSpeedKmph: speed,
        upstreamWarningZone: { startKm, endKm, tollPlaza: null },
        proposedUnits: {
          ambulance: { unitId: "AMB-KM35-02", etaMinutes: 12, approachAdvice: "Approach via upstream shoulder lane." },
          police: { unitId: "POL-KM40-01", etaMinutes: 5 },
        },
        alertTexts: {
          toll: `Fog crash reported ahead at KM ${km}. Reduce speed to ${speed} km/h.`,
          ambulance: `${incidentId}: KM ${km}, respond via shoulder lane.`,
          police: `${incidentId}: KM ${km}, severity ${sev}.`,
          softWarning: `Fog accident reported ahead near KM ${km}. Slow down to ${speed} km/h.`,
        },
        planReasoning: `Visibility ${vis} m gives ${speed} km/h safe speed (mock).`,
        dispatchedUnits: [],
        version: 1,
        createdAt: now,
        updatedAt: now,
        lastReportAt: now,
      };
      this.incidents.unshift(inc);
      this.appendAudit(incidentId, {
        actorType: "SYSTEM",
        actorId: "worker",
        action: "REPORT_RECEIVED",
        reasoning: "",
        payloadSummary: `${reportId} ${input.source}: ${input.text.slice(0, 80)}`,
      });
      this.appendAudit(incidentId, {
        actorType: "AI_AGENT",
        actorId: "cluster-rules",
        action: "CLUSTER_CREATED",
        reasoning: inc.aiReasoning,
        payloadSummary: `${reportId} started ${incidentId}`,
      });
    }

    this.reports.push(report);
    return { reportId };
  }

  async getIncidents(status?: IncidentStatus): Promise<IncidentSummary[]> {
    const filtered = status
      ? this.incidents.filter((i) => i.status === status)
      : this.incidents;
    return [...filtered]
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map((i) => ({
        incidentId: i.incidentId,
        status: i.status,
        severity: i.severity,
        reportCount: i.reportCount,
        confidenceLevel: i.confidenceLevel,
        location: clone(i.location),
        safeSpeedKmph: i.safeSpeedKmph,
        upstreamWarningZone: i.upstreamWarningZone ? clone(i.upstreamWarningZone) : undefined,
        flaggedReporterPresent: i.flaggedReporterPresent,
        planReady: !!i.alertTexts,
        updatedAt: i.updatedAt,
      }));
  }

  async getIncident(id: string): Promise<Incident> {
    const inc = this.findIncident(id);
    const reports = this.reports.filter((r) => inc.mergedReportIds.includes(r.reportId));
    return {
      ...clone(inc),
      reports: clone(reports),
    };
  }

  async approveIncident(
    id: string,
    body: ApproveIncidentInput
  ): Promise<ApproveIncidentResponse> {
    const inc = this.findIncident(id);
    if (!inc.alertTexts) {
      throw new ApiError(409, "plan not ready yet, try again in a few seconds");
    }
    if (inc.confidenceLevel === "LOW" && body.mode === "FULL") {
      throw new ApiError(400, "LOW CONFIDENCE: only SOFT_WARNING is allowed");
    }
    if (inc.status !== "PENDING_APPROVAL") {
      throw new ApiError(409, `already ${inc.status}`);
    }

    const now = new Date().toISOString();
    inc.status = "DISPATCHED";
    inc.approvedBy = body.operatorId;
    inc.approvedAt = now;
    inc.approvalMode = body.mode;
    inc.updatedAt = now;
    inc.version += 1;

    if (body.edits?.safeSpeedKmph && body.edits.safeSpeedKmph !== inc.safeSpeedKmph) {
      const oldSpeed = inc.safeSpeedKmph;
      inc.safeSpeedKmph = body.edits.safeSpeedKmph;
      if (oldSpeed !== undefined) {
        inc.alertTexts.toll = inc.alertTexts.toll.replace(
          `${oldSpeed} km/h`,
          `${body.edits.safeSpeedKmph} km/h`
        );
        if (inc.alertTexts.softWarning) {
          inc.alertTexts.softWarning = inc.alertTexts.softWarning.replace(
            `${oldSpeed} km/h`,
            `${body.edits.safeSpeedKmph} km/h`
          );
        }
      }
    }
    if (body.edits?.warningText) {
      inc.alertTexts.toll = body.edits.warningText;
      inc.alertTexts.softWarning = body.edits.warningText;
    }

    this.appendAudit(inc.incidentId, {
      actorType: "DISPATCHER",
      actorId: body.operatorId,
      action: "OPERATOR_APPROVED",
      reasoning: "",
      payloadSummary: `mode=${body.mode}`,
    });

    const alertResults: AlertResult[] =
      body.mode === "SOFT_WARNING"
        ? [{ topic: "toll", ok: true, messageId: `mock-toll-${Date.now()}` }]
        : [
            { topic: "toll", ok: true, messageId: `mock-toll-${Date.now()}` },
            { topic: "ambulance", ok: true, messageId: `mock-amb-${Date.now()}` },
            { topic: "police", ok: true, messageId: `mock-pol-${Date.now()}` },
          ];

    const dispatchedUnits =
      body.mode === "FULL"
        ? [inc.proposedUnits?.ambulance?.unitId, inc.proposedUnits?.police?.unitId].filter(
            (u): u is string => Boolean(u)
          )
        : [];

    inc.alertResults = alertResults;
    inc.dispatchedUnits = dispatchedUnits;

    for (const unitId of dispatchedUnits) {
      const unit = this.responders.find((r) => r.unitId === unitId);
      if (unit) unit.status = "EN_ROUTE";
    }

    this.appendAudit(inc.incidentId, {
      actorType: "SYSTEM",
      actorId: "sns-publisher",
      action: "ALERT_SENT",
      reasoning: "",
      payloadSummary: `${alertResults.length}/${alertResults.length} sent: ${alertResults
        .map((r) => `${r.topic}:ok`)
        .join(",")}`,
    });

    return {
      status: "DISPATCHED",
      mode: body.mode,
      alertResults: clone(alertResults),
    };
  }

  async rejectIncident(
    id: string,
    body: RejectIncidentInput
  ): Promise<RejectIncidentResponse> {
    const inc = this.findIncident(id);
    if (inc.status !== "PENDING_APPROVAL") {
      throw new ApiError(409, "incident is no longer pending approval");
    }

    const now = new Date().toISOString();
    inc.status = "FALSE_ALARM";
    inc.rejectedBy = body.operatorId;
    inc.rejectedAt = now;
    inc.rejectionReason = body.reason;
    inc.updatedAt = now;
    inc.version += 1;

    this.appendAudit(inc.incidentId, {
      actorType: "DISPATCHER",
      actorId: body.operatorId,
      action: "OPERATOR_REJECTED",
      reasoning: body.reason,
      payloadSummary: body.isPrank ? "flagged as PRANK" : "false alarm",
    });

    const flaggedReporters: string[] = [];
    if (body.isPrank) {
      for (const rid of inc.reporters) {
        let rec = this.flagged.find((f) => f.reporterId === rid);
        if (!rec) {
          rec = {
            reporterId: rid,
            prankCount: 0,
            incidents: [],
            legalReview: false,
            lastFlaggedAt: now,
          };
          this.flagged.push(rec);
        }
        rec.prankCount += 1;
        rec.incidents.push(inc.incidentId);
        rec.legalReview = rec.prankCount >= 2;
        rec.lastFlaggedAt = now;
        flaggedReporters.push(rid);
      }
    }

    return {
      status: "FALSE_ALARM",
      flaggedReporters,
    };
  }

  async resendAlerts(id: string, operatorId: string): Promise<ResendAlertsResponse> {
    const inc = this.findIncident(id);
    if (inc.status === "PENDING_APPROVAL" || !inc.alertResults) {
      throw new ApiError(409, "nothing was dispatched yet");
    }
    const failed = inc.alertResults.filter((r) => !r.ok);
    if (!failed.length) {
      return { resent: [], message: "no failed alerts" };
    }
    const resent: AlertResult[] = failed.map((f) => ({
      topic: f.topic,
      ok: true,
      messageId: `mock-resend-${f.topic}-${Date.now()}`,
    }));
    inc.alertResults = inc.alertResults.map(
      (r) => resent.find((n) => n.topic === r.topic) || r
    );
    inc.updatedAt = new Date().toISOString();
    inc.version += 1;

    this.appendAudit(inc.incidentId, {
      actorType: "DISPATCHER",
      actorId: operatorId,
      action: "ALERT_SENT",
      reasoning: "",
      payloadSummary: `resend: ${resent.map((r) => `${r.topic}:ok`).join(",")}`,
    });

    return { resent: clone(resent) };
  }

  async updateIncidentStatus(
    id: string,
    body: UpdateStatusInput
  ): Promise<Incident> {
    const inc = this.findIncident(id);
    const allowedFrom: Record<UpdateStatusInput["status"], IncidentStatus[]> = {
      EN_ROUTE: ["DISPATCHED"],
      RESOLVED: ["DISPATCHED", "EN_ROUTE"],
    };
    if (!allowedFrom[body.status].includes(inc.status)) {
      throw new ApiError(409, `cannot move ${inc.status} -> ${body.status}`);
    }
    const prevStatus = inc.status;
    inc.status = body.status;
    inc.updatedAt = new Date().toISOString();
    inc.version += 1;

    this.appendAudit(inc.incidentId, {
      actorType: "SYSTEM",
      actorId: body.unitId || "responder",
      action: "STATUS_CHANGED",
      reasoning: "",
      payloadSummary: `${prevStatus} -> ${body.status}`,
    });

    if (body.status === "RESOLVED" && inc.dispatchedUnits.length) {
      for (const unitId of inc.dispatchedUnits) {
        const unit = this.responders.find((r) => r.unitId === unitId);
        if (unit) unit.status = "AVAILABLE";
      }
    }

    return clone(inc);
  }

  async getAudit(id: string): Promise<AuditEntry[]> {
    this.findIncident(id);
    return clone(this.audits[id] || []);
  }

  async verifyAudit(id: string): Promise<VerifyResult> {
    this.findIncident(id);
    const chain = this.audits[id] || [];
    let prev = "GENESIS";
    for (let i = 0; i < chain.length; i++) {
      const e = chain[i];
      const expectedHash = mockHash(
        [
          e.incidentId,
          e.seq,
          e.timestamp,
          e.actorType,
          e.actorId,
          e.action,
          e.payloadSummary,
          prev,
        ].join("|")
      );
      if (e.seq !== i + 1 || e.prevHash !== prev || e.entryHash !== expectedHash) {
        return { valid: false, firstBrokenSeq: e.seq, entries: chain.length };
      }
      prev = e.entryHash;
    }
    return {
      valid: true,
      entries: chain.length,
      latestHash: prev,
      anchor: chain.length ? { seq: chain.length, matches: true } : null,
    };
  }

  isAuditTampered(id: string): boolean {
    const saved = this.originalAuditPayloads[id];
    return Boolean(saved && Object.keys(saved).length > 0);
  }

  toggleAuditTamper(id: string): boolean {
    const chain = this.audits[id] || [];
    if (!chain.length) return false;
    const saved = this.originalAuditPayloads[id] || {};
    if (Object.keys(saved).length > 0) {
      for (const entry of chain) {
        if (saved[entry.seq] !== undefined) {
          entry.payloadSummary = saved[entry.seq];
        }
      }
      delete this.originalAuditPayloads[id];
      return false;
    }
    const target = chain[Math.min(1, chain.length - 1)];
    this.originalAuditPayloads[id] = { [target.seq]: target.payloadSummary };
    target.payloadSummary = "TAMPERED_PAYLOAD_SUMMARY";
    return true;
  }

  async getResponders(): Promise<Responder[]> {
    return clone(this.responders);
  }

  async getFog(): Promise<FogReading[]> {
    return clone(this.fog);
  }

  async updateFog(body: UpdateFogInput): Promise<FogReading> {
    const seg = this.fog.find((s) => s.segmentId === body.segmentId);
    if (!seg) throw new ApiError(404, `unknown fog segment ${body.segmentId}`);
    const now = new Date().toISOString();
    seg.visibilityMeters = body.visibilityMeters;
    seg.updatedAt = now;

    for (const inc of this.incidents) {
      const incKm = inc.location.kmMarker;
      if (
        inc.status === "PENDING_APPROVAL" &&
        incKm !== null &&
        incKm >= seg.kmStart &&
        incKm <= seg.kmEnd
      ) {
        const speed = safeSpeedFromVis(body.visibilityMeters);
        const len = zoneLengthKm(body.visibilityMeters);
        const dir = inc.location.direction || "UP";
        inc.fogVisibilityMeters = body.visibilityMeters;
        inc.safeSpeedKmph = speed;
        inc.upstreamWarningZone = {
          startKm: dir === "DOWN" ? incKm : incKm - len,
          endKm: dir === "DOWN" ? incKm + len : incKm,
          tollPlaza: inc.upstreamWarningZone?.tollPlaza ?? null,
        };
        inc.planReasoning = `Visibility ${body.visibilityMeters} m gives ${speed} km/h safe speed and a ${len} km upstream zone (mock).`;
        inc.updatedAt = now;
        inc.version += 1;
      }
    }

    return clone(seg);
  }

  private notifications: SimulatedNotification[] = [];

  async getFlagged(): Promise<FlaggedReporter[]> {
    return clone(this.flagged);
  }

  async getNotifications(filters?: {
    incidentId?: string;
    recipientType?: NotificationRecipientType;
    status?: NotificationStatus;
  }): Promise<NotificationListResponse> {
    const list = this.notifications.filter((n) => {
      if (filters?.incidentId && n.incidentId !== filters.incidentId) return false;
      if (filters?.recipientType && n.recipientType !== filters.recipientType) return false;
      if (filters?.status && n.status !== filters.status) return false;
      return true;
    });
    const byRecipientType = { AMBULANCE: 0, POLICE: 0, CITIZEN: 0, TOLL: 0 };
    let delivered = 0;
    let failed = 0;
    for (const n of list) {
      if (n.status === "DELIVERED") delivered += 1;
      else if (n.status === "FAILED") failed += 1;
      byRecipientType[n.recipientType] += 1;
    }
    return {
      notifications: clone(list),
      summary: { total: list.length, delivered, failed, byRecipientType },
    };
  }

  async getNotificationRecipients(): Promise<{ recipients: SimulatedRecipient[] }> {
    const recipients: SimulatedRecipient[] = this.responders.map((r) => ({
      recipientId: r.unitId,
      recipientLabel: r.name,
      recipientType: r.type,
      kmMarker: r.kmMarker,
      direction: r.direction,
      status: r.status,
      simulated: true,
    }));
    return { recipients };
  }

  async getRecipientInbox(
    recipientId: string
  ): Promise<NotificationListResponse & { recipientId: string }> {
    const list = this.notifications.filter((n) => n.recipientId === recipientId);
    const byRecipientType = { AMBULANCE: 0, POLICE: 0, CITIZEN: 0, TOLL: 0 };
    let delivered = 0;
    let failed = 0;
    for (const n of list) {
      if (n.status === "DELIVERED") delivered += 1;
      else if (n.status === "FAILED") failed += 1;
      byRecipientType[n.recipientType] += 1;
    }
    return {
      recipientId,
      notifications: clone(list),
      summary: { total: list.length, delivered, failed, byRecipientType },
    };
  }
}

export const mockStore = new MockStore();
