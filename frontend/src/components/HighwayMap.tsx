import { useMemo, useState } from "react";
import type {
  FogReading,
  IncidentSummary,
  Responder,
  ResponderStatus,
  Severity,
} from "../types";
import { hasValidKm, hasValidWarningZone } from "../utils/location";

interface HighwayMapProps {
  incidents: IncidentSummary[];
  selectedId: string | null;
  onSelectIncident: (inc: IncidentSummary) => void;
  responders: Responder[];
  fog: FogReading[];
  isStale?: boolean;
}

const SVG_WIDTH = 760;
const SVG_HEIGHT = 250;
const PAD_LEFT = 36;
const PAD_RIGHT = 36;
const TRACK_Y = 128;

const SEVERITY_COLOR: Record<Severity, string> = {
  CRITICAL: "#ef4444",
  HIGH: "#f97316",
  MEDIUM: "#f59e0b",
  LOW: "#64748b",
};

const SEVERITY_RADIUS: Record<Severity, number> = {
  CRITICAL: 10,
  HIGH: 8,
  MEDIUM: 7,
  LOW: 6,
};

const RESPONDER_COLOR: Record<ResponderStatus, string> = {
  AVAILABLE: "#34d399",
  EN_ROUTE: "#fbbf24",
  BUSY: "#f87171",
};

function fogBandStyle(visMeters: number): { fill: string; stroke: string; label: string } {
  if (visMeters < 30) {
    return { fill: "rgba(30, 58, 95, 0.85)", stroke: "#38bdf8", label: "<30m dense" };
  }
  if (visMeters <= 100) {
    return { fill: "rgba(51, 85, 119, 0.60)", stroke: "#60a5fa", label: "30-100m fog" };
  }
  return { fill: "rgba(100, 116, 139, 0.28)", stroke: "#94a3b8", label: ">100m clear" };
}

export function HighwayMap({
  incidents,
  selectedId,
  onSelectIncident,
  responders,
  fog,
  isStale = false,
}: HighwayMapProps) {
  const [hoveredResponder, setHoveredResponder] = useState<Responder | null>(null);

  const { minKm, maxKm, ticks } = useMemo(() => {
    const kms: number[] = [];
    for (const f of fog) {
      if (hasValidKm(f.kmStart)) kms.push(f.kmStart);
      if (hasValidKm(f.kmEnd)) kms.push(f.kmEnd);
    }
    for (const r of responders) {
      if (hasValidKm(r.kmMarker)) kms.push(r.kmMarker);
    }
    for (const inc of incidents) {
      if (hasValidKm(inc.location?.kmMarker)) kms.push(inc.location.kmMarker);
      if (hasValidWarningZone(inc.upstreamWarningZone)) {
        kms.push(inc.upstreamWarningZone.startKm, inc.upstreamWarningZone.endKm);
      }
    }
    const rawMin = kms.length ? Math.min(...kms) : 30;
    const rawMax = kms.length ? Math.max(...kms) : 150;
    const min = Math.floor(rawMin / 5) * 5;
    const max = Math.max(min + 10, Math.ceil(rawMax / 5) * 5);

    const t: number[] = [];
    for (let k = min; k <= max; k += 5) {
      t.push(k);
    }
    return { minKm: min, maxKm: max, ticks: t };
  }, [fog, responders, incidents]);

  const kmToX = (km: number): number => {
    const span = maxKm - minKm || 1;
    const clamped = Math.max(minKm, Math.min(maxKm, km));
    return PAD_LEFT + ((clamped - minKm) / span) * (SVG_WIDTH - PAD_LEFT - PAD_RIGHT);
  };

  const selectedIncident = incidents.find((i) => i.incidentId === selectedId) ?? null;

  // Group responders by exact KM so overlapping markers offset slightly vertically
  const responderOffsets = useMemo(() => {
    const seen = new Map<number, number>();
    return responders.map((r) => {
      const count = seen.get(r.kmMarker) ?? 0;
      seen.set(r.kmMarker, count + 1);
      return count;
    });
  }, [responders]);

  return (
    <div className="rounded-md border border-slate-800 bg-slate-950/80 p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
              Highway Corridor Strip (KM {minKm}–{maxKm})
            </h3>
            {isStale && (
              <span className="rounded border border-amber-500/60 bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-amber-300">
                STALE
              </span>
            )}
          </div>
          <p className="text-[11px] text-slate-400">
            Fog visibility &amp; responder telemetry{" "}
            <span className="ml-1 rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
              simulated data
            </span>
          </p>
        </div>

        {hoveredResponder && (
          <div className="rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-[11px] text-slate-200">
            {hoveredResponder.unitId} ({hoveredResponder.type}) · KM{" "}
            {hoveredResponder.kmMarker} · {hoveredResponder.status}
          </div>
        )}
      </div>

      <svg
        viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
        className="w-full rounded border border-slate-800/80 bg-slate-950"
        role="img"
        aria-label="Highway corridor strip showing fog visibility bands, responders, incidents, and upstream warning zone"
      >
        {/* Fog layer bands */}
        <g aria-label="Fog segments (simulated data)">
          {fog.length === 0 && (
            <text
              x={SVG_WIDTH / 2}
              y={64}
              textAnchor="middle"
              fill="#94a3b8"
              fontSize="11"
              fontFamily="ui-monospace, monospace"
            >
              No fog segments configured
            </text>
          )}
          {fog.map((seg) => {
            const x1 = kmToX(seg.kmStart);
            const x2 = kmToX(seg.kmEnd);
            const w = Math.max(4, x2 - x1);
            const style = fogBandStyle(seg.visibilityMeters);
            const midX = x1 + w / 2;
            return (
              <g key={seg.segmentId}>
                <rect
                  x={x1}
                  y={42}
                  width={w}
                  height={128}
                  fill={style.fill}
                  stroke={style.stroke}
                  strokeOpacity={0.45}
                  strokeWidth={1}
                  rx={3}
                >
                  <title>
                    {seg.segmentId}: KM {seg.kmStart}–{seg.kmEnd}, visibility{" "}
                    {seg.visibilityMeters} m (simulated data)
                  </title>
                </rect>
                <text
                  x={midX}
                  y={58}
                  textAnchor="middle"
                  fill="#e2e8f0"
                  fontSize="11"
                  fontFamily="ui-monospace, monospace"
                  fontWeight="600"
                >
                  {seg.visibilityMeters}m
                </text>
                <text
                  x={midX}
                  y={71}
                  textAnchor="middle"
                  fill="#94a3b8"
                  fontSize="9"
                  fontFamily="ui-monospace, monospace"
                >
                  {seg.segmentId}
                </text>
              </g>
            );
          })}
        </g>

        {/* Selected incident upstream warning zone */}
        {hasValidWarningZone(selectedIncident?.upstreamWarningZone) && selectedIncident && (
          <g aria-label="Selected incident upstream warning zone">
            {(() => {
              const zone = selectedIncident.upstreamWarningZone!;
              const x1 = kmToX(zone.startKm!);
              const x2 = kmToX(zone.endKm!);
              const leftX = Math.min(x1, x2);
              const width = Math.max(10, Math.abs(x2 - x1));
              const dir = selectedIncident.location.direction || "UP";
              const arrowLeft = dir === "DOWN";
              const midX = leftX + width / 2;
              return (
                <>
                  <rect
                    x={leftX}
                    y={86}
                    width={width}
                    height={72}
                    fill="rgba(245, 158, 11, 0.22)"
                    stroke="#f59e0b"
                    strokeWidth={1.5}
                    strokeDasharray="4 2"
                    rx={3}
                  />
                  {/* Direction arrow */}
                  <line
                    x1={leftX + 4}
                    y1={98}
                    x2={leftX + width - 4}
                    y2={98}
                    stroke="#fbbf24"
                    strokeWidth={2}
                  />
                  {arrowLeft ? (
                    <polygon
                      points={`${leftX + 3},98 ${leftX + 10},94 ${leftX + 10},102`}
                      fill="#fbbf24"
                    />
                  ) : (
                    <polygon
                      points={`${leftX + width - 3},98 ${leftX + width - 10},94 ${leftX + width - 10},102`}
                      fill="#fbbf24"
                    />
                  )}
                  <text
                    x={midX < 140 ? PAD_LEFT : midX > SVG_WIDTH - 140 ? SVG_WIDTH - PAD_RIGHT : midX}
                    y={24}
                    textAnchor={midX < 140 ? "start" : midX > SVG_WIDTH - 140 ? "end" : "middle"}
                    fill="#fcd34d"
                    fontSize="10"
                    fontFamily="ui-monospace, monospace"
                    fontWeight="600"
                  >
                    ZONE KM {zone.startKm}–{zone.endKm} ({dir})
                    {zone.tollPlaza ? ` · ${zone.tollPlaza}` : ""}
                  </text>
                </>
              );
            })()}
          </g>
        )}

        {/* Highway axis line */}
        <line
          x1={PAD_LEFT}
          y1={TRACK_Y}
          x2={SVG_WIDTH - PAD_RIGHT}
          y2={TRACK_Y}
          stroke="#475569"
          strokeWidth={4}
          strokeLinecap="round"
        />
        <line
          x1={PAD_LEFT}
          y1={TRACK_Y}
          x2={SVG_WIDTH - PAD_RIGHT}
          y2={TRACK_Y}
          stroke="#94a3b8"
          strokeWidth={1}
          strokeDasharray="8 6"
        />

        {/* KM ticks every 5 km */}
        <g aria-label="KM axis ticks">
          {ticks.map((km) => {
            const x = kmToX(km);
            const isMajor = km % 10 === 0;
            return (
              <g key={km}>
                <line
                  x1={x}
                  y1={174}
                  x2={x}
                  y2={isMajor ? 184 : 180}
                  stroke="#64748b"
                  strokeWidth={1}
                />
                <text
                  x={x}
                  y={197}
                  textAnchor="middle"
                  fill={isMajor ? "#cbd5e1" : "#94a3b8"}
                  fontSize="8.5"
                  fontFamily="ui-monospace, monospace"
                >
                  {km}
                </text>
              </g>
            );
          })}
          <text
            x={SVG_WIDTH / 2}
            y={214}
            textAnchor="middle"
            fill="#64748b"
            fontSize="10"
            fontFamily="ui-monospace, monospace"
          >
            KM MARKER (ticks every 5 km)
          </text>
        </g>

        {/* Responder markers (simulated data) */}
        <g aria-label="Responders (simulated data)">
          {responders.map((r, idx) => {
            const x = kmToX(r.kmMarker);
            const stackIdx = responderOffsets[idx];
            const y = 152 + stackIdx * 14;
            const color = RESPONDER_COLOR[r.status];
            return (
              <g
                key={r.unitId}
                className="cursor-pointer"
                onMouseEnter={() => setHoveredResponder(r)}
                onMouseLeave={() => setHoveredResponder(null)}
              >
                <title>
                  {r.unitId} · {r.type} · {r.name} · KM {r.kmMarker} · {r.status}{" "}
                  (simulated data)
                </title>
                {r.type === "AMBULANCE" && (
                  <g>
                    <rect
                      x={x - 6}
                      y={y - 6}
                      width={12}
                      height={12}
                      rx={2}
                      fill={color}
                      stroke="#0f172a"
                      strokeWidth={1.5}
                    />
                    <path
                      d={`M${x - 3} ${y} H${x + 3} M${x} ${y - 3} V${y + 3}`}
                      stroke="#0f172a"
                      strokeWidth={1.6}
                    />
                  </g>
                )}
                {r.type === "POLICE" && (
                  <polygon
                    points={`${x},${y - 7} ${x + 7},${y} ${x},${y + 7} ${x - 7},${y}`}
                    fill={color}
                    stroke="#0f172a"
                    strokeWidth={1.5}
                  />
                )}
                {r.type === "TOLL" && (
                  <rect
                    x={x - 3}
                    y={y - 8}
                    width={6}
                    height={16}
                    rx={1}
                    fill={color}
                    stroke="#0f172a"
                    strokeWidth={1.5}
                  />
                )}
              </g>
            );
          })}
        </g>

        {/* Incident pins */}
        <g aria-label="Incident pins">
          {incidents
            .filter((inc) => hasValidKm(inc.location?.kmMarker))
            .map((inc) => {
            const km = inc.location.kmMarker as number;
            const x = kmToX(km);
            const y = TRACK_Y;
            const r = SEVERITY_RADIUS[inc.severity];
            const fill = SEVERITY_COLOR[inc.severity];
            const isSelected = inc.incidentId === selectedId;
            return (
              <g
                key={inc.incidentId}
                role="button"
                tabIndex={0}
                aria-label={`Select ${inc.incidentId}, ${inc.severity} at KM ${inc.location.kmMarker}`}
                className="cursor-pointer focus:outline-none"
                onClick={() => onSelectIncident(inc)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelectIncident(inc);
                  }
                }}
              >
                <title>
                  {inc.incidentId} · {inc.severity} · {inc.status} · KM{" "}
                  {inc.location.kmMarker} ({inc.reportCount} reports)
                </title>
                {isSelected && (
                  <circle
                    cx={x}
                    cy={y}
                    r={r + 5}
                    fill="none"
                    stroke="#38bdf8"
                    strokeWidth={2.5}
                  />
                )}
                <circle
                  cx={x}
                  cy={y}
                  r={r}
                  fill={fill}
                  stroke="#020617"
                  strokeWidth={2}
                />
                <text
                  x={x}
                  y={y - r - 6}
                  textAnchor="middle"
                  fill={isSelected ? "#f8fafc" : "#cbd5e1"}
                  fontSize="9"
                  fontFamily="ui-monospace, monospace"
                  fontWeight={isSelected ? "700" : "500"}
                >
                  {inc.incidentId.replace("INC-2026-", "#")}
                </text>
              </g>
            );
          })}
        </g>
      </svg>

      {/* Legend */}
      <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-slate-300">
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#1e3a5f] border border-sky-400/50" />
          &lt;30m fog
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#335577] border border-blue-400/50" />
          30–100m
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-sm bg-slate-500/40 border border-slate-400/50" />
          &gt;100m
        </span>
        <span className="text-slate-700">|</span>
        <span className="flex items-center gap-1">
          <span className="inline-block h-2.5 w-2.5 rounded-sm bg-emerald-400" />
          Amb (sq)
        </span>
        <span className="flex items-center gap-1">
          <span className="inline-block h-2.5 w-2.5 rotate-45 bg-emerald-400" />
          Police (dia)
        </span>
        <span className="flex items-center gap-1">
          <span className="inline-block h-3 w-1.5 bg-emerald-400" />
          Toll (bar)
        </span>
        <span className="text-slate-700">|</span>
        <span className="text-emerald-300">Available</span>
        <span className="text-amber-300">En route</span>
        <span className="text-red-300">Busy</span>
      </div>
    </div>
  );
}
