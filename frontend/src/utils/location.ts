import type { UpstreamWarningZone } from "../types";

export function hasValidKm(km: number | null | undefined): km is number {
  return typeof km === "number" && Number.isFinite(km);
}

export function formatKmLabel(km: number | null | undefined): string {
  return hasValidKm(km) ? `KM ${km}` : "KM unavailable";
}

export function hasValidWarningZone(
  zone: UpstreamWarningZone | null | undefined
): zone is UpstreamWarningZone & { startKm: number; endKm: number } {
  return Boolean(zone && hasValidKm(zone.startKm) && hasValidKm(zone.endKm));
}
