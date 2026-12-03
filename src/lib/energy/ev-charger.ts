import { getStateBenchmark } from "./benchmarks";

export type ChargerCircuitTier = "40a-32a" | "50a-40a" | "60a-48a";
export type PanelUpgradeOption = "none" | "load-management" | "200a-upgrade";
export type HardwareTier = "budget" | "mid" | "premium";

export const CIRCUIT_TIERS: Record<
  ChargerCircuitTier,
  {
    label: string;
    breakerAmps: number;
    continuousAmps: number;
    powerKw: number;
    copperPerFootUsd: number;
    breakerAndRoughUsd: number;
    connectionNote: string;
  }
> = {
  "40a-32a": {
    label: "40A Circuit → 32A Continuous (7.7 kW)",
    breakerAmps: 40,
    continuousAmps: 32,
    powerKw: 7.68,
    copperPerFootUsd: 7.5,
    breakerAndRoughUsd: 260,
    connectionNote: "8 AWG copper, NEC 625.41 80% rule",
  },
  "50a-40a": {
    label: "50A Circuit → 40A Continuous (9.6 kW)",
    breakerAmps: 50,
    continuousAmps: 40,
    powerKw: 9.6,
    copperPerFootUsd: 10.5,
    breakerAndRoughUsd: 340,
    connectionNote: "6 AWG copper + NEMA 14-50 EV-rated receptacle or hardwired",
  },
  "60a-48a": {
    label: "60A Circuit → 48A Continuous (11.5 kW)",
    breakerAmps: 60,
    continuousAmps: 48,
    powerKw: 11.52,
    copperPerFootUsd: 12.0,
    breakerAndRoughUsd: 390,
    connectionNote: "6 AWG THHN in conduit, hardwired required (NEC 625.44)",
  },
};

const HARDWARE_PRICES: Record<HardwareTier, number> = {
  budget: 450,
  mid: 650,
  premium: 850,
};

export interface EvChargerInput {
  stateCode: string;
  electricityCentsKwh: number;
  touOffPeakDiscountPct: number;
  circuitTier: ChargerCircuitTier;
  wireRunFeet: number;
  needsTrenching: boolean;
  trenchFeet: number;
  panelUpgrade: PanelUpgradeOption;
  hardwareTier: HardwareTier;
  utilityRebateUsd: number;
  annualMiles: number;
  evEfficiencyMiPerKwh: number;
  gasMpg: number;
  gasPricePerGalUsd: number;
}

export interface EvChargerResult {
  stateName: string;
  powerKw: number;
  milesAddedPerHour: number;
  hoursFor200Miles: number;
  effectiveEvRateCentsKwh: number;
  breakdown: {
    hardwareUsd: number;
    wireAndBreakerUsd: number;
    electricianLaborUsd: number;
    permitAndInspectionUsd: number;
    trenchingUsd: number;
    panelWorkUsd: number;
  };
  grossInstallCostUsd: number;
  netInstallCostUsd: number;
  evCostPerMileCents: number;
  gasCostPerMileCents: number;
  annualEvKwh: number;
  annualEvFuelCostUsd: number;
  annualGasFuelCostUsd: number;
  annualFuelSavingsUsd: number;
  paybackMonths: number | null;
}

function clamp(v: number, min: number, max: number): number {
  return Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : min;
}

function roundTo(v: number, decimals = 2): number {
  const f = 10 ** decimals;
  return Math.round(v * f) / f;
}

export function calculateEvChargerCost(input: EvChargerInput): EvChargerResult {
  const state = getStateBenchmark(input.stateCode);
  const tier = CIRCUIT_TIERS[input.circuitTier] ?? CIRCUIT_TIERS["50a-40a"];
  const wireRunFeet = clamp(input.wireRunFeet, 5, 200);
  const trenchFeet = input.needsTrenching ? clamp(input.trenchFeet, 5, 150) : 0;

  const hardwareUsd = HARDWARE_PRICES[input.hardwareTier] ?? 650;
  const wireAndBreakerUsd = Math.round(tier.breakerAndRoughUsd + wireRunFeet * tier.copperPerFootUsd);
  const electricianLaborUsd = Math.round(450 + wireRunFeet * 5.2);
  const permitAndInspectionUsd = 185;
  const trenchingUsd = input.needsTrenching ? Math.round(450 + trenchFeet * 28) : 0;
  const panelWorkUsd =
    input.panelUpgrade === "200a-upgrade"
      ? 3200
      : input.panelUpgrade === "load-management"
        ? 950
        : 0;

  const grossInstallCostUsd =
    hardwareUsd + wireAndBreakerUsd + electricianLaborUsd + permitAndInspectionUsd + trenchingUsd + panelWorkUsd;
  const rebate = clamp(input.utilityRebateUsd, 0, 4000);
  const netInstallCostUsd = Math.max(0, grossInstallCostUsd - Math.round(rebate));

  const elecCents = clamp(input.electricityCentsKwh, 5, 80);
  const touDiscount = clamp(input.touOffPeakDiscountPct, 0, 60) / 100;
  const effectiveEvRateCentsKwh = roundTo(elecCents * (1 - touDiscount), 2);

  // Account for ~10% AC-to-DC onboard charger efficiency losses (wall kWh vs battery kWh)
  const evEff = clamp(input.evEfficiencyMiPerKwh, 1.8, 5.5);
  const wallEffMiPerKwh = evEff * 0.9;
  const milesAddedPerHour = roundTo(tier.powerKw * wallEffMiPerKwh, 1);
  const hoursFor200Miles = roundTo(200 / milesAddedPerHour, 1);

  const evCostPerMileCents = roundTo(effectiveEvRateCentsKwh / wallEffMiPerKwh, 2);
  const gasMpg = clamp(input.gasMpg, 10, 65);
  const gasPrice = clamp(input.gasPricePerGalUsd, 1.8, 8.0);
  const gasCostPerMileCents = roundTo((gasPrice / gasMpg) * 100, 2);

  const annualMiles = clamp(input.annualMiles, 1000, 50_000);
  const annualEvKwh = Math.round(annualMiles / wallEffMiPerKwh);
  const annualEvFuelCostUsd = Math.round((annualMiles * evCostPerMileCents) / 100);
  const annualGasFuelCostUsd = Math.round((annualMiles * gasCostPerMileCents) / 100);
  const annualFuelSavingsUsd = annualGasFuelCostUsd - annualEvFuelCostUsd;

  const paybackMonths =
    annualFuelSavingsUsd > 0 ? Math.max(1, Math.round((netInstallCostUsd / annualFuelSavingsUsd) * 12)) : null;

  return {
    stateName: state.name,
    powerKw: tier.powerKw,
    milesAddedPerHour,
    hoursFor200Miles,
    effectiveEvRateCentsKwh,
    breakdown: {
      hardwareUsd,
      wireAndBreakerUsd,
      electricianLaborUsd,
      permitAndInspectionUsd,
      trenchingUsd,
      panelWorkUsd,
    },
    grossInstallCostUsd,
    netInstallCostUsd,
    evCostPerMileCents,
    gasCostPerMileCents,
    annualEvKwh,
    annualEvFuelCostUsd,
    annualGasFuelCostUsd,
    annualFuelSavingsUsd,
    paybackMonths,
  };
}
