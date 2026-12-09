import type { ClimateZone } from "./benchmarks";

/** Exact propane Higher Heating Value (HHV) per EIA/NFPA engineering standards. */
export const PROPANE_BTU_PER_GALLON = 91_500;
/** NFPA 58 mandatory 80% safe-fill ceiling to allow liquid thermal expansion. */
export const NFPA_SAFE_FILL_MAX_PCT = 80;
export const KWH_BTU = 3_412;

export const STANDARD_TANK_SIZES = [100, 250, 500, 1000] as const;
export type StandardTankSize = (typeof STANDARD_TANK_SIZES)[number];

const CLIMATE_ANNUAL_MMBTU_PER_1000_SQFT: Record<ClimateZone, number> = {
  mild: 16,
  moderate: 28,
  cold: 42,
  severe: 56,
};

export interface PropaneCalcInput {
  pricePerGallonUsd: number;
  tankSizeGallons: number;
  currentGaugePct: number;
  targetFillPct: number;
  homeSqft: number;
  climateZone: ClimateZone;
  furnaceAfuePct: number;
  electricityCentsKwh: number;
  comparisonHeatPumpCop: number;
}

export interface PropaneCalcResult {
  safeFillCapacityGallons: number;
  effectiveCurrentPct: number;
  effectiveTargetPct: number;
  gallonsNeeded: number;
  fillCostUsd: number;
  deliveredCostPerMmbtuUsd: number;
  heatPumpCostPerMmbtuUsd: number;
  annualHeatingLoadMmbtu: number;
  annualPropaneGallons: number;
  annualPropaneCostUsd: number;
  peakWinterMonthlyGallons: number;
  peakWinterMonthlyCostUsd: number;
  daysPerFillPeakWinter: number;
  annualHeatPumpCostUsd: number;
  annualSavingsWithHeatPumpUsd: number;
}

function clamp(v: number, min: number, max: number): number {
  return Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : min;
}

function roundTo(v: number, decimals = 2): number {
  const f = 10 ** decimals;
  return Math.round(v * f) / f;
}

export function calculatePropaneMetrics(input: PropaneCalcInput): PropaneCalcResult {
  const pricePerGal = clamp(input.pricePerGallonUsd, 1.0, 9.0);
  const tankSize = clamp(input.tankSizeGallons, 20, 2000);
  const currentPct = clamp(input.currentGaugePct, 0, NFPA_SAFE_FILL_MAX_PCT);
  // Enforce NFPA 58 80% safe-fill ceiling
  const effectiveTargetPct = clamp(input.targetFillPct, currentPct, NFPA_SAFE_FILL_MAX_PCT);

  const safeFillCapacityGallons = roundTo(tankSize * (NFPA_SAFE_FILL_MAX_PCT / 100), 1);
  const gallonsNeeded = roundTo(Math.max(0, (tankSize * (effectiveTargetPct - currentPct)) / 100), 1);
  const fillCostUsd = roundTo(gallonsNeeded * pricePerGal, 2);

  const afue = clamp(input.furnaceAfuePct, 65, 98) / 100;
  const usefulBtuPerGallon = PROPANE_BTU_PER_GALLON * afue;
  const deliveredCostPerMmbtuUsd = roundTo((pricePerGal / usefulBtuPerGallon) * 1_000_000, 2);

  const elecUsd = clamp(input.electricityCentsKwh, 5, 80) / 100;
  const cop = clamp(input.comparisonHeatPumpCop, 1.5, 4.5);
  const heatPumpCostPerMmbtuUsd = roundTo((elecUsd / (KWH_BTU * cop)) * 1_000_000, 2);

  const sqft = clamp(input.homeSqft, 500, 8000);
  const mmbtuPer1000 = CLIMATE_ANNUAL_MMBTU_PER_1000_SQFT[input.climateZone] ?? 32;
  const annualHeatingLoadMmbtu = roundTo((sqft / 1000) * mmbtuPer1000, 1);

  const annualPropaneGallons = Math.round((annualHeatingLoadMmbtu * 1_000_000) / usefulBtuPerGallon);
  const annualPropaneCostUsd = Math.round(annualPropaneGallons * pricePerGal);

  // Peak winter month (January) typically consumes ~24% of total annual heating load
  const peakWinterMonthlyGallons = Math.round(annualPropaneGallons * 0.24);
  const peakWinterMonthlyCostUsd = Math.round(peakWinterMonthlyGallons * pricePerGal);

  // Days of winter autonomy between 80% full and 20% reorder threshold (60% usable tank span)
  const usableTankSpanGal = tankSize * 0.6;
  const dailyWinterBurnGal = Math.max(0.5, peakWinterMonthlyGallons / 30);
  const daysPerFillPeakWinter = Math.round(usableTankSpanGal / dailyWinterBurnGal);

  const annualHeatPumpCostUsd = Math.round(annualHeatingLoadMmbtu * heatPumpCostPerMmbtuUsd);
  const annualSavingsWithHeatPumpUsd = annualPropaneCostUsd - annualHeatPumpCostUsd;

  return {
    safeFillCapacityGallons,
    effectiveCurrentPct: roundTo(currentPct, 1),
    effectiveTargetPct,
    gallonsNeeded,
    fillCostUsd,
    deliveredCostPerMmbtuUsd,
    heatPumpCostPerMmbtuUsd,
    annualHeatingLoadMmbtu,
    annualPropaneGallons,
    annualPropaneCostUsd,
    peakWinterMonthlyGallons,
    peakWinterMonthlyCostUsd,
    daysPerFillPeakWinter,
    annualHeatPumpCostUsd,
    annualSavingsWithHeatPumpUsd,
  };
}
