export const FEED_BOUNDS = {
  electricityCentsKwh: { min: 6.0, max: 65.0 },
  propaneUsdGal: { min: 1.2, max: 7.5 },
  natGasUsdMcf: { min: 5.0, max: 65.0 },
} as const;

export const MAX_WEEKLY_PROPANE_STALE_DAYS = 28;
export const MAX_MONTHLY_FEED_STALE_DAYS = 135;

export function isWithinBounds(value: number, range: { min: number; max: number }): boolean {
  return Number.isFinite(value) && value >= range.min && value <= range.max;
}

/**
 * Time-scaled spike guard against corrupted upstream HTML scrapes.
 * Allows up to 25% move within 14 days, scaling up to 45% over 90+ days
 * so real seasonal winter propane or summer electric rate moves are never falsely blocked.
 */
export function maxAllowedMovePct(priorIsoDate: string | null, nowMs: number): number {
  if (!priorIsoDate) return 0.45;
  const priorMs = Date.parse(priorIsoDate);
  if (Number.isNaN(priorMs)) return 0.35;
  const elapsedDays = Math.max(0, (nowMs - priorMs) / 86_400_000);
  if (elapsedDays <= 14) return 0.25;
  if (elapsedDays <= 45) return 0.35;
  return 0.45;
}

export function isSpikeRejected(
  candidate: number,
  prior: number | null,
  priorIsoDate: string | null,
  nowMs: number,
  allowLargeMove = false,
): boolean {
  if (allowLargeMove || prior === null || prior <= 0) return false;
  const pctMove = Math.abs(candidate - prior) / prior;
  return pctMove > maxAllowedMovePct(priorIsoDate, nowMs);
}

export function ageInDays(isoDate: string | null, nowMs: number): number | null {
  if (!isoDate) return null;
  const parsed = Date.parse(isoDate);
  if (Number.isNaN(parsed)) return null;
  return (nowMs - parsed) / 86_400_000;
}

/**
 * EIA SHOPP weekly propane survey publishes October through March; April–September is the planned off-season.
 */
export function isPropaneHeatingSeason(nowDate: Date): boolean {
  const month = nowDate.getUTCMonth() + 1; // 1..12
  const day = nowDate.getUTCDate();
  // Grace window Oct 1–14 before the first mid-October EIA SHOPP weekly release.
  return (month === 10 && day >= 15) || month >= 11 || month <= 3;
}

export function checkFeedFreshness(
  feeds: {
    electricityPeriodIso: string;
    propaneReportIso: string;
    natGasPeriodIso: string;
  },
  nowMs: number,
): string[] {
  const errors: string[] = [];
  const elecAge = ageInDays(feeds.electricityPeriodIso, nowMs);
  if (elecAge === null || elecAge > MAX_MONTHLY_FEED_STALE_DAYS) {
    errors.push(`EIA electricity period ${feeds.electricityPeriodIso} exceeds ${MAX_MONTHLY_FEED_STALE_DAYS}d staleness limit`);
  }
  const gasAge = ageInDays(feeds.natGasPeriodIso, nowMs);
  if (gasAge === null || gasAge > MAX_MONTHLY_FEED_STALE_DAYS) {
    errors.push(`EIA natural gas period ${feeds.natGasPeriodIso} exceeds ${MAX_MONTHLY_FEED_STALE_DAYS}d staleness limit`);
  }
  const propaneAge = ageInDays(feeds.propaneReportIso, nowMs);
  const nowDate = new Date(nowMs);
  const propaneLimit = isPropaneHeatingSeason(nowDate) ? MAX_WEEKLY_PROPANE_STALE_DAYS : 230;
  if (propaneAge === null || propaneAge > propaneLimit) {
    errors.push(`EIA propane report ${feeds.propaneReportIso} exceeds ${propaneLimit}d staleness limit`);
  }
  return errors;
}
