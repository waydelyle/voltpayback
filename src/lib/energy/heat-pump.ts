import { getStateBenchmark, type ClimateZone } from "./benchmarks";
import { KWH_BTU, PROPANE_BTU_PER_GALLON } from "./propane";

export const THERM_BTU = 100_000;

export type InsulationLevel = "poor" | "average" | "tight";

const CLIMATE_LOAD_MMBTU_PER_1000_SQFT: Record<ClimateZone, number> = {
  mild: 16,
  moderate: 28,
  cold: 42,
  severe: 56,
};

const INSULATION_MULTIPLIER: Record<InsulationLevel, number> = {
  poor: 1.25,
  average: 1.0,
  tight: 0.76,
};

export interface HeatPumpComparisonInput {
  stateCode: string;
  homeSqft: number;
  climateZone: ClimateZone;
  insulation: InsulationLevel;
  electricityCentsKwh: number;
  natGasUsdTherm: number;
  propaneUsdGal: number;
  heatPumpHspf2: number;
  gasFurnaceAfuePct: number;
  propaneFurnaceAfuePct: number;
  heatPumpUpgradeCostUsd: number;
  stateUtilityRebateUsd: number;
}

export interface HeatPumpComparisonResult {
  stateName: string;
  annualHeatingLoadMmbtu: number;
  annualHeatPumpKwh: number;
  seasonalCop: number;
  costPerMmbtuUsd: {
    heatPump: number;
    natGas: number;
    propane: number;
  };
  annualCostUsd: {
    heatPump: number;
    natGas: number;
    propane: number;
  };
  cumulative15YrUsd: {
    heatPump: number;
    natGas: number;
    propane: number;
  };
  annualSavingsVsGasUsd: number;
  annualSavingsVsPropaneUsd: number;
  netUpgradeCostUsd: number;
  paybackYearsVsGas: number | null;
  paybackYearsVsPropane: number | null;
  lowestOperatingCostFuel: "heat-pump" | "nat-gas" | "propane";
  annualCo2SavingsVsPropaneLbs: number;
  effectiveInputs: {
    heatPumpHspf2: number;
    gasFurnaceAfuePct: number;
    propaneFurnaceAfuePct: number;
  };
}

function clamp(v: number, min: number, max: number): number {
  return Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : min;
}

function roundTo(v: number, decimals = 2): number {
  const f = 10 ** decimals;
  return Math.round(v * f) / f;
}

export function calculateHeatPumpComparison(input: HeatPumpComparisonInput): HeatPumpComparisonResult {
  const state = getStateBenchmark(input.stateCode);
  const sqft = clamp(input.homeSqft, 500, 8000);
  const baseLoad = CLIMATE_LOAD_MMBTU_PER_1000_SQFT[input.climateZone] ?? 30;
  const insMult = INSULATION_MULTIPLIER[input.insulation] ?? 1.0;
  const annualHeatingLoadMmbtu = roundTo((sqft / 1000) * baseLoad * insMult, 1);

  // Seasonal Heating COP = HSPF2 / 3.412 (with mild cold-climate derate in severe zones)
  const hspf2 = clamp(input.heatPumpHspf2, 6.5, 13.0);
  const coldZoneDerate = input.climateZone === "severe" ? 0.88 : input.climateZone === "cold" ? 0.94 : 1.0;
  const seasonalCop = roundTo((hspf2 / 3.412) * coldZoneDerate, 2);

  const elecUsd = clamp(input.electricityCentsKwh, 5, 80) / 100;
  const gasTherm = clamp(input.natGasUsdTherm, 0.5, 7.0);
  const propaneGal = clamp(input.propaneUsdGal, 1.0, 9.0);
  const gasAfue = clamp(input.gasFurnaceAfuePct, 65, 98) / 100;
  const propaneAfue = clamp(input.propaneFurnaceAfuePct, 65, 98) / 100;

  const hpMmbtu = roundTo((elecUsd / (KWH_BTU * seasonalCop)) * 1_000_000, 2);
  const gasMmbtu = roundTo((gasTherm / (THERM_BTU * gasAfue)) * 1_000_000, 2);
  const propaneMmbtu = roundTo((propaneGal / (PROPANE_BTU_PER_GALLON * propaneAfue)) * 1_000_000, 2);

  const annualHp = Math.round(annualHeatingLoadMmbtu * hpMmbtu);
  const annualGas = Math.round(annualHeatingLoadMmbtu * gasMmbtu);
  const annualPropane = Math.round(annualHeatingLoadMmbtu * propaneMmbtu);

  // 15-year cumulative operating cost assuming 2.5% annual energy inflation
  let cumHp = 0;
  let cumGas = 0;
  let cumPropane = 0;
  for (let yr = 0; yr < 15; yr += 1) {
    const f = 1.025 ** yr;
    cumHp += annualHp * f;
    cumGas += annualGas * f;
    cumPropane += annualPropane * f;
  }

  const netUpgradeCostUsd = Math.max(
    0,
    Math.round(clamp(input.heatPumpUpgradeCostUsd, 2000, 45_000) - clamp(input.stateUtilityRebateUsd, 0, 20_000)),
  );
  const annualSavingsVsGasUsd = annualGas - annualHp;
  const annualSavingsVsPropaneUsd = annualPropane - annualHp;

  const paybackYearsVsGas =
    annualSavingsVsGasUsd > 0 ? roundTo(netUpgradeCostUsd / annualSavingsVsGasUsd, 1) : null;
  const paybackYearsVsPropane =
    annualSavingsVsPropaneUsd > 0 ? roundTo(netUpgradeCostUsd / annualSavingsVsPropaneUsd, 1) : null;

  const lowestOperatingCostFuel: "heat-pump" | "nat-gas" | "propane" =
    annualHp <= annualGas && annualHp <= annualPropane
      ? "heat-pump"
      : annualGas <= annualPropane
        ? "nat-gas"
        : "propane";

  // EPA emission factors: Propane ~12.68 lb CO2/gal; US grid average ~0.82 lb CO2/kWh
  const propaneGallonsPerYr = (annualHeatingLoadMmbtu * 1_000_000) / (PROPANE_BTU_PER_GALLON * propaneAfue);
  const hpKwhPerYr = (annualHeatingLoadMmbtu * 1_000_000) / (KWH_BTU * seasonalCop);
  const annualCo2SavingsVsPropaneLbs = Math.round(propaneGallonsPerYr * 12.68 - hpKwhPerYr * 0.82);

  return {
    stateName: state.name,
    annualHeatingLoadMmbtu,
    annualHeatPumpKwh: Math.round(hpKwhPerYr),
    seasonalCop,
    costPerMmbtuUsd: {
      heatPump: hpMmbtu,
      natGas: gasMmbtu,
      propane: propaneMmbtu,
    },
    annualCostUsd: {
      heatPump: annualHp,
      natGas: annualGas,
      propane: annualPropane,
    },
    cumulative15YrUsd: {
      heatPump: Math.round(cumHp),
      natGas: Math.round(cumGas),
      propane: Math.round(cumPropane),
    },
    annualSavingsVsGasUsd,
    annualSavingsVsPropaneUsd,
    netUpgradeCostUsd,
    paybackYearsVsGas,
    paybackYearsVsPropane,
    lowestOperatingCostFuel,
    annualCo2SavingsVsPropaneLbs,
    effectiveInputs: {
      heatPumpHspf2: roundTo(hspf2, 2),
      gasFurnaceAfuePct: Math.round(gasAfue * 100),
      propaneFurnaceAfuePct: Math.round(propaneAfue * 100),
    },
  };
}
