import rawDataset from "../../../data/eia-energy-benchmarks.json";

export type PaddCode = "PADD_1A" | "PADD_1B" | "PADD_1C" | "PADD_2" | "PADD_3" | "PADD_4" | "PADD_5";
export type NetMeteringTier = "full-retail" | "net-billing" | "avoided-cost";
export type ClimateZone = "mild" | "moderate" | "cold" | "severe";

export interface StateEnergyRecord {
  code: string;
  name: string;
  padd: PaddCode;
  electricityCentsKwh: number;
  electricityPriorYearCentsKwh: number;
  natGasUsdMcf: number;
  natGasUsdTherm: number;
  propaneUsdGal: number;
  propaneSource: "eia-state" | "eia-padd" | "baseline-estimate";
  peakSunHours: number;
  benchmarkCashPricePerWatt: number;
  netMeteringTier: NetMeteringTier;
  exportCreditRatio: number;
  netMeteringNote: string;
  stateCreditPct: number;
  stateCreditCapUsd: number;
  annualSrecPerKwUsd: number;
  incentiveSummary: string;
  climateZone: ClimateZone;
}

export interface PropaneRegionRecord {
  id: string;
  label: string;
  latestUsdGal: number;
  priorWeekUsdGal: number;
  weekOverWeekChangeUsd: number;
  weeklySeries: Array<{ date: string; priceUsdGal: number }>;
  isEstimate?: boolean;
}

export interface EnergyBenchmarksDataset {
  schemaVersion: number;
  refreshedAtIso: string;
  feeds: {
    electricity: {
      sourceUrl: string;
      periodLabel: string;
      periodIso: string;
      usAverageCentsKwh: number;
      usPriorYearCentsKwh: number;
      mode: string;
    };
    propane: {
      sourceUrl: string;
      reportDateLabel: string;
      reportDateIso: string;
      usAverageUsdGal: number;
      weekDates: string[];
      mode: string;
    };
    natGas: {
      sourceUrl: string;
      periodLabel: string;
      periodIso: string;
      usAverageUsdMcf: number;
      usAverageUsdTherm: number;
      mode: string;
    };
  };
  propaneRegions: PropaneRegionRecord[];
  states: StateEnergyRecord[];
}

export const ENERGY_BENCHMARKS = rawDataset as EnergyBenchmarksDataset;
export const ALL_STATES: readonly StateEnergyRecord[] = ENERGY_BENCHMARKS.states;
export const PROPANE_REGIONS: readonly PropaneRegionRecord[] = ENERGY_BENCHMARKS.propaneRegions;
export const FEED_METADATA = ENERGY_BENCHMARKS.feeds;

const STATE_MAP = new Map<string, StateEnergyRecord>(
  ALL_STATES.map((state) => [state.code.toUpperCase(), state]),
);

const REGION_MAP = new Map<string, PropaneRegionRecord>(
  PROPANE_REGIONS.map((region) => [region.id.toUpperCase(), region]),
);

export function getStateBenchmark(code: string): StateEnergyRecord {
  return STATE_MAP.get(code.trim().toUpperCase()) ?? STATE_MAP.get("CA") ?? ALL_STATES[0];
}

export function findStateByCodeOrName(input: string): StateEnergyRecord | null {
  const clean = input.trim().toLowerCase();
  if (!clean) return null;
  const byCode = STATE_MAP.get(clean.toUpperCase());
  if (byCode) return byCode;
  return ALL_STATES.find((s) => s.name.toLowerCase() === clean) ?? null;
}

export function getPropaneRegion(id: string): PropaneRegionRecord {
  return REGION_MAP.get(id.trim().toUpperCase()) ?? REGION_MAP.get("US") ?? PROPANE_REGIONS[0];
}
