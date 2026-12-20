import { getStateBenchmark, type StateEnergyRecord } from "./benchmarks";

export type RoofCondition = "optimal-south" | "east-west" | "partial-shade" | "heavy-shade";
export type FinancingMode = "cash" | "solar-loan" | "tpo-lease";
export type UsageInputMode = "monthly-bill" | "annual-kwh";

export const ROOF_FACTORS: Record<RoofCondition, { label: string; multiplier: number; note: string }> = {
  "optimal-south": { label: "South-facing, unshaded", multiplier: 1.0, note: "100% NREL baseline tilt & azimuth" },
  "east-west": { label: "East / West roof planes", multiplier: 0.86, note: "~14% lower annual yield vs due south" },
  "partial-shade": { label: "Partial tree / chimney shade", multiplier: 0.78, note: "~22% annual shading derate" },
  "heavy-shade": { label: "Heavy shade / north-tilted", multiplier: 0.65, note: "~35% derate; verify with shade study" },
};

/** NREL PVWatts standard system performance ratio (14% aggregate inverter/soiling/wiring losses). */
export const NREL_PERFORMANCE_RATIO = 0.86;
export const PANEL_WATTAGE = 410;
export const SOLAR_ANALYSIS_YEARS = 25;
export const DEFAULT_ANNUAL_DEGRADATION = 0.005;
export const STANDARD_SELF_CONSUMPTION_NO_BATTERY = 0.42;
export const DEFAULT_BATTERY_ADDON_USD = 13_500;
export const ROOF_YIELD_FACTOR_PCT_RANGE = { min: 40, max: 100 } as const;

export interface SolarPaybackInput {
  stateCode: string;
  usageMode: UsageInputMode;
  monthlyElectricBillUsd: number;
  annualKwhOverride: number;
  roofCondition: RoofCondition;
  financingMode: FinancingMode;
  cashPricePerWatt: number;
  utilityRateCentsKwh: number;
  utilityInflationPct: number;
  loanAprPct: number;
  loanTermYears: number;
  dealerFeePct: number;
  tpoAnnualEscalatorPct: number;
  tpoInitialDiscountPct: number;
  extraStateUtilityRebateUsd: number;
  includeLegacy25dCredit: boolean;
  pairedWithBatterySelfConsumption: boolean;
  batteryAddOnCostUsd?: number;
  /** Optional sized battery nameplate capacity (kWh) carried from the Battery Backup studio. */
  batteryNameplateKwh?: number;
  /** Optional fixed DC system size (kW). When omitted the system is sized from usage. */
  systemSizeKwOverride?: number;
  /** Optional planned annual electrification load (kWh/yr) from EV charger or heat pump handoff. */
  plannedLoadKwh?: number;
  /**
   * Optional exact tilt & azimuth capture (% of an optimally oriented array) carried from the
   * Tilt Angle studio. When set it replaces the roofCondition preset multiplier.
   */
  roofYieldFactorPct?: number;
}

export interface SolarYearPoint {
  year: number;
  productionKwh: number;
  utilityRateCents: number;
  utilityBillWithoutSolarUsd: number;
  avoidedUtilityUsd: number;
  srecRevenueUsd: number;
  financingOutflowUsd: number;
  maintenanceReserveUsd: number;
  annualNetCashFlowUsd: number;
  cumulativeCashFlowUsd: number;
}

export interface SolarPaybackResult {
  state: StateEnergyRecord;
  annualUsageKwh: number;
  recommendedSystemKw: number;
  panelCount: number;
  year1ProductionKwh: number;
  targetOffsetPct: number;
  effectiveBlendedRateCents: number;
  solarOnlyCashCostUsd: number;
  batteryAddOnCostUsd: number;
  grossCashCostUsd: number;
  financedPrincipalUsd: number;
  dealerFeeTrapUsd: number;
  effectiveFinancedPricePerWatt: number;
  stateTaxCreditUsd: number;
  legacyFederalCreditUsd: number;
  totalUpfrontIncentivesUsd: number;
  netCashCostUsd: number;
  monthlyLoanOrLeasePaymentUsd: number;
  totalFinancingCost25YrUsd: number;
  paybackYears: number | null;
  year1SavingsUsd: number;
  netSavings25YrUsd: number;
  utilityCostWithoutSolar25YrUsd: number;
  solarLcoeCentsKwh: number;
  dealerFeeWarning: string | null;
  effectiveInputs: {
    monthlyElectricBillUsd: number;
    annualKwhOverride: number;
    utilityRateCentsKwh: number;
    utilityInflationPct: number;
    cashPricePerWatt: number;
    loanAprPct: number;
    loanTermYears: number;
    dealerFeePct: number;
    tpoInitialDiscountPct: number;
    tpoAnnualEscalatorPct: number;
    extraStateUtilityRebateUsd: number;
    batteryAddOnCostUsd: number;
    /** Roof multiplier actually applied, as a percent (preset or Tilt Angle studio override). */
    roofYieldFactorPct: number;
  };
  schedule: SolarYearPoint[];
}

function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.min(max, Math.max(min, val));
}

function roundTo(val: number, decimals = 2): number {
  const f = 10 ** decimals;
  return Math.round(val * f) / f;
}

/** Share of annual usage the array is sized to cover: 95% under near-retail export credit, 85% under net billing. */
export function solarOffsetTarget(exportCreditRatio: number): number {
  return exportCreditRatio >= 0.85 ? 0.95 : 0.85;
}

export function buildDefaultSolarInput(stateCode = "CA"): SolarPaybackInput {
  const state = getStateBenchmark(stateCode);
  return {
    stateCode: state.code,
    usageMode: "monthly-bill",
    monthlyElectricBillUsd: 210,
    annualKwhOverride: 10_500,
    roofCondition: "optimal-south",
    financingMode: "cash",
    cashPricePerWatt: state.benchmarkCashPricePerWatt,
    utilityRateCentsKwh: state.electricityCentsKwh,
    utilityInflationPct: 3.5,
    loanAprPct: 6.49,
    loanTermYears: 20,
    dealerFeePct: 22,
    tpoAnnualEscalatorPct: 2.9,
    tpoInitialDiscountPct: 18,
    extraStateUtilityRebateUsd: 0,
    includeLegacy25dCredit: false,
    pairedWithBatterySelfConsumption: false,
    batteryAddOnCostUsd: DEFAULT_BATTERY_ADDON_USD,
  };
}

export function monthlyAmortizedPayment(principal: number, aprPct: number, years: number): number {
  if (principal <= 0 || years <= 0) return 0;
  const n = Math.round(years * 12);
  const r = aprPct / 100 / 12;
  if (r <= 0) return principal / n;
  return (principal * (r * (1 + r) ** n)) / ((1 + r) ** n - 1);
}

export function calculateSolarPayback(rawInput: SolarPaybackInput): SolarPaybackResult {
  const state = getStateBenchmark(rawInput.stateCode);
  const utilityRateCents = clamp(rawInput.utilityRateCentsKwh, 5, 80);
  const utilityRateUsd = utilityRateCents / 100;
  const inflationPct = clamp(rawInput.utilityInflationPct, 0, 12);
  const inflation = inflationPct / 100;
  const hasRoofYieldOverride =
    rawInput.roofYieldFactorPct !== undefined && Number.isFinite(rawInput.roofYieldFactorPct);
  const roofMult = hasRoofYieldOverride
    ? clamp(rawInput.roofYieldFactorPct as number, ROOF_YIELD_FACTOR_PCT_RANGE.min, ROOF_YIELD_FACTOR_PCT_RANGE.max) / 100
    : (ROOF_FACTORS[rawInput.roofCondition]?.multiplier ?? 1.0);
  const cashPpw = clamp(rawInput.cashPricePerWatt, 1.5, 8.0);
  const dealerFeePct = rawInput.financingMode === "solar-loan" ? clamp(rawInput.dealerFeePct, 0, 45) : 0;
  const loanAprPct = clamp(rawInput.loanAprPct, 0, 20);
  const loanTermYears = Math.round(clamp(rawInput.loanTermYears, 5, 25));
  const extraRebate = clamp(rawInput.extraStateUtilityRebateUsd, 0, 40_000);
  const tpoDiscountPct = clamp(rawInput.tpoInitialDiscountPct, 5, 35);
  const tpoEscalatorPct = clamp(rawInput.tpoAnnualEscalatorPct, 0, 6);
  const tpoEscalator = tpoEscalatorPct / 100;
  const requestedBatteryCost = Math.round(
    clamp(rawInput.batteryAddOnCostUsd ?? DEFAULT_BATTERY_ADDON_USD, 0, 45_000),
  );

  // Annual household kWh from either monthly bill (excluding ~$18/mo fixed utility customer charge) or direct kWh.
  const monthlyBill = clamp(rawInput.monthlyElectricBillUsd, 35, 2500);
  const clampedAnnualOverride = Math.round(clamp(rawInput.annualKwhOverride, 1500, 60_000));
  const fixedChargeMonthly = Math.min(18, monthlyBill * 0.15);
  const inferredAnnualKwh = ((monthlyBill - fixedChargeMonthly) / utilityRateUsd) * 12;
  const plannedLoadKwh = Math.round(clamp(rawInput.plannedLoadKwh ?? 0, 0, 30_000));
  const baseAnnualUsageKwh =
    rawInput.usageMode === "annual-kwh"
      ? clampedAnnualOverride
      : clamp(inferredAnnualKwh, 1500, 60_000);
  const annualUsageKwh = Math.round(clamp(baseAnnualUsageKwh + plannedLoadKwh, 1500, 60_000));

  // NREL PVWatts production yield: kWh per 1 kW DC in Year 1.
  const yieldPerKwYear1 = state.peakSunHours * 365 * NREL_PERFORMANCE_RATIO * roofMult;

  // Target 95% offset in full-retail NEM states, 85% in low-export net-billing states to avoid under-compensated exports.
  const targetOffset = solarOffsetTarget(state.exportCreditRatio);
  const rawSystemKw = (annualUsageKwh * targetOffset) / yieldPerKwYear1;
  const sizedSystemKw =
    rawInput.systemSizeKwOverride !== undefined && Number.isFinite(rawInput.systemSizeKwOverride)
      ? rawInput.systemSizeKwOverride
      : rawSystemKw;
  const recommendedSystemKw = roundTo(clamp(sizedSystemKw, 2.4, 28.0), 1);
  const panelCount = Math.max(6, Math.round((recommendedSystemKw * 1000) / PANEL_WATTAGE));
  const actualSystemKw = roundTo((panelCount * PANEL_WATTAGE) / 1000, 2);
  const year1ProductionKwh = Math.round(actualSystemKw * yieldPerKwYear1);
  const targetOffsetPct = roundTo(Math.min(115, (year1ProductionKwh / annualUsageKwh) * 100), 1);

  // Effective blended kWh value under state net-metering vs net-billing rules.
  // Self-consumed solar saves 100% retail; exported solar earns state exportCreditRatio.
  const hasBattery = Boolean(rawInput.pairedWithBatterySelfConsumption);
  const selfConsumption = hasBattery ? 0.78 : STANDARD_SELF_CONSUMPTION_NO_BATTERY;
  const effectiveCreditFactor =
    state.exportCreditRatio >= 0.99
      ? 1.0
      : selfConsumption * 1.0 + (1 - selfConsumption) * state.exportCreditRatio;
  const effectiveBlendedRateCents = roundTo(utilityRateCents * effectiveCreditFactor, 2);

  // Always include explicit battery hardware cost when battery self-consumption is enabled.
  const solarOnlyCashCostUsd = Math.round(actualSystemKw * 1000 * cashPpw);
  const batteryAddOnCostUsd = hasBattery ? requestedBatteryCost : 0;
  const grossCashCostUsd = solarOnlyCashCostUsd + batteryAddOnCostUsd;

  // Solar loan dealer fee trap: dealers quote a "low APR" by marking up principal = cashPrice / (1 - dealerFee).
  const financedPrincipalUsd =
    rawInput.financingMode === "solar-loan"
      ? Math.round(grossCashCostUsd / (1 - dealerFeePct / 100))
      : grossCashCostUsd;
  const dealerFeeTrapUsd =
    rawInput.financingMode === "solar-loan" ? Math.max(0, financedPrincipalUsd - grossCashCostUsd) : 0;
  const effectiveFinancedPricePerWatt = roundTo(financedPrincipalUsd / (actualSystemKw * 1000), 2);

  // 2026 Incentives: Federal 25D expired Dec 31, 2025 for homeowner-owned purchases (P.L. 119-21 / IRS FS-2025-05).
  // State credits & utility rebates remain active; legacy 25D is opt-in only for 2025-installed comparisons,
  // and is computed on cash hardware cost (excluding loan dealer fees).
  const basisForStateCredit = rawInput.financingMode === "tpo-lease" ? 0 : solarOnlyCashCostUsd;
  const stateTaxCreditUsd =
    state.stateCreditPct > 0 && rawInput.financingMode !== "tpo-lease"
      ? Math.round(Math.min(state.stateCreditCapUsd, (basisForStateCredit * state.stateCreditPct) / 100))
      : 0;
  const legacyFederalCreditUsd =
    rawInput.includeLegacy25dCredit && rawInput.financingMode !== "tpo-lease"
      ? Math.round(grossCashCostUsd * 0.3)
      : 0;
  const totalUpfrontIncentivesUsd =
    rawInput.financingMode === "tpo-lease"
      ? 0
      : Math.min(grossCashCostUsd, stateTaxCreditUsd + legacyFederalCreditUsd + Math.round(extraRebate));

  const netCashCostUsd = Math.max(0, grossCashCostUsd - totalUpfrontIncentivesUsd);

  // Financing monthly payment
  let monthlyPaymentYear1 = 0;
  if (rawInput.financingMode === "solar-loan") {
    const netLoanPrincipal = Math.max(0, financedPrincipalUsd - totalUpfrontIncentivesUsd);
    monthlyPaymentYear1 = monthlyAmortizedPayment(netLoanPrincipal, loanAprPct, loanTermYears);
  } else if (rawInput.financingMode === "tpo-lease") {
    // TPO Lease/PPA retains commercial Section 48E through 2027 (batteries through 2033), typically starting 12-22% below avoided utility cost.
    const discount = tpoDiscountPct / 100;
    const year1Covered = Math.min(year1ProductionKwh, annualUsageKwh);
    const year1Excess = Math.max(0, year1ProductionKwh - annualUsageKwh);
    const year1Avoided =
      year1Covered * (effectiveBlendedRateCents / 100) +
      year1Excess * utilityRateUsd * state.exportCreditRatio;
    const batteryLeaseAdderMonthly = hasBattery ? (batteryAddOnCostUsd * 0.7) / 240 : 0;
    monthlyPaymentYear1 = (year1Avoided * (1 - discount)) / 12 + batteryLeaseAdderMonthly;
  }

  // Build 25-year schedule
  const schedule: SolarYearPoint[] = [];
  let cumulative = rawInput.financingMode === "cash" ? -netCashCostUsd : 0;
  let totalUtilityWithoutSolar = 0;
  let totalFinancing25Yr = rawInput.financingMode === "cash" ? netCashCostUsd : 0;
  let totalProduction25Yr = 0;
  let totalAllInSolarCost = rawInput.financingMode === "cash" ? netCashCostUsd : 0;
  let paybackYears: number | null = null;
  let prevCum = cumulative;

  // Realistic Year-13 reserve: $1,800 string inverter replacement, or $3,200 when paired with a battery.
  const year13ReserveAmount = hasBattery ? 3200 : 1800;

  for (let year = 1; year <= SOLAR_ANALYSIS_YEARS; year += 1) {
    const prodKwh = Math.round(year1ProductionKwh * (1 - DEFAULT_ANNUAL_DEGRADATION) ** (year - 1));
    totalProduction25Yr += prodKwh;

    const rateUsd = utilityRateUsd * (1 + inflation) ** (year - 1);
    const blendedUsd = rateUsd * effectiveCreditFactor;
    const utilityBillWithoutSolarUsd = Math.round(annualUsageKwh * rateUsd + fixedChargeMonthly * 12);
    totalUtilityWithoutSolar += utilityBillWithoutSolarUsd;

    // Production above annual household usage earns export credit rate rather than retail self-consumption rate.
    const coveredKwh = Math.min(prodKwh, annualUsageKwh);
    const excessKwh = Math.max(0, prodKwh - annualUsageKwh);
    const avoidedUtilityUsd = Math.round(
      coveredKwh * blendedUsd + excessKwh * rateUsd * state.exportCreditRatio,
    );

    // SRECs typically pay for 15 years in SREC states (NJ SuSI, DC, MD, PA, MA, IL, VA, DE, OH)
    const srecRevenueUsd =
      rawInput.financingMode !== "tpo-lease" && year <= 15 && state.annualSrecPerKwUsd > 0
        ? Math.round(actualSystemKw * state.annualSrecPerKwUsd * (1 - DEFAULT_ANNUAL_DEGRADATION) ** (year - 1))
        : 0;

    let financingOutflowUsd = 0;
    if (rawInput.financingMode === "solar-loan" && year <= loanTermYears) {
      financingOutflowUsd = Math.round(monthlyPaymentYear1 * 12);
    } else if (rawInput.financingMode === "tpo-lease") {
      financingOutflowUsd = Math.round(monthlyPaymentYear1 * 12 * (1 + tpoEscalator) ** (year - 1));
    }
    totalFinancing25Yr += financingOutflowUsd;

    const maintenanceReserveUsd =
      rawInput.financingMode !== "tpo-lease" && year === 13 ? year13ReserveAmount : 0;
    totalAllInSolarCost += financingOutflowUsd + maintenanceReserveUsd;

    const annualNetCashFlowUsd = avoidedUtilityUsd + srecRevenueUsd - financingOutflowUsd - maintenanceReserveUsd;
    prevCum = cumulative;
    cumulative += annualNetCashFlowUsd;

    if (paybackYears === null && cumulative >= 0) {
      if (rawInput.financingMode === "cash") {
        const fraction = annualNetCashFlowUsd > 0 ? Math.max(0, -prevCum / annualNetCashFlowUsd) : 0;
        paybackYears = roundTo(year - 1 + fraction, 1);
      } else {
        // For $0-down loan or TPO, break-even is first year cumulative net cash flow turns and stays positive.
        paybackYears = year;
      }
    }

    schedule.push({
      year,
      productionKwh: prodKwh,
      utilityRateCents: roundTo(rateUsd * 100, 2),
      utilityBillWithoutSolarUsd,
      avoidedUtilityUsd,
      srecRevenueUsd,
      financingOutflowUsd,
      maintenanceReserveUsd,
      annualNetCashFlowUsd,
      cumulativeCashFlowUsd: Math.round(cumulative),
    });
  }

  // Re-verify loan/TPO break-even if cumulative dipped negative later (e.g. heavy dealer fee loan)
  if (rawInput.financingMode !== "cash") {
    const lastNegIdx = schedule.map((p) => p.cumulativeCashFlowUsd < 0).lastIndexOf(true);
    if (lastNegIdx === schedule.length - 1) {
      paybackYears = null;
    } else if (lastNegIdx >= 0) {
      const prevPoint = schedule[lastNegIdx];
      const nextPoint = schedule[lastNegIdx + 1];
      const delta = nextPoint.cumulativeCashFlowUsd - prevPoint.cumulativeCashFlowUsd;
      const frac = delta > 0 ? -prevPoint.cumulativeCashFlowUsd / delta : 0;
      paybackYears = roundTo(prevPoint.year + frac, 1);
    } else {
      paybackYears = 0; // Immediate positive cash flow from Month 1
    }
  }

  const solarLcoeCentsKwh =
    totalProduction25Yr > 0 ? roundTo((totalAllInSolarCost / totalProduction25Yr) * 100, 2) : 0;

  let dealerFeeWarning: string | null = null;
  if (rawInput.financingMode === "solar-loan" && dealerFeePct >= 15) {
    const basePpw = roundTo(grossCashCostUsd / (actualSystemKw * 1000), 2);
    dealerFeeWarning = `Dealer-Fee Trap Detected: A ${dealerFeePct}% dealer fee inflates your loan principal by $${dealerFeeTrapUsd.toLocaleString("en-US")} (pushing effective cost from $${basePpw.toFixed(2)}/W to $${effectiveFinancedPricePerWatt.toFixed(2)}/W). Ask the installer for their cash price and compare a local credit-union or HELOC loan.`;
  }

  return {
    state,
    annualUsageKwh,
    recommendedSystemKw: actualSystemKw,
    panelCount,
    year1ProductionKwh,
    targetOffsetPct,
    effectiveBlendedRateCents,
    solarOnlyCashCostUsd,
    batteryAddOnCostUsd,
    grossCashCostUsd,
    financedPrincipalUsd,
    dealerFeeTrapUsd,
    effectiveFinancedPricePerWatt,
    stateTaxCreditUsd,
    legacyFederalCreditUsd,
    totalUpfrontIncentivesUsd,
    netCashCostUsd,
    monthlyLoanOrLeasePaymentUsd: Math.round(monthlyPaymentYear1),
    totalFinancingCost25YrUsd: Math.round(totalFinancing25Yr),
    paybackYears,
    year1SavingsUsd: schedule[0]?.annualNetCashFlowUsd ?? 0,
    netSavings25YrUsd: Math.round(cumulative),
    utilityCostWithoutSolar25YrUsd: Math.round(totalUtilityWithoutSolar),
    solarLcoeCentsKwh,
    dealerFeeWarning,
    effectiveInputs: {
      monthlyElectricBillUsd: monthlyBill,
      annualKwhOverride: clampedAnnualOverride,
      utilityRateCentsKwh: utilityRateCents,
      utilityInflationPct: inflationPct,
      cashPricePerWatt: cashPpw,
      loanAprPct,
      loanTermYears,
      dealerFeePct,
      tpoInitialDiscountPct: tpoDiscountPct,
      tpoAnnualEscalatorPct: tpoEscalatorPct,
      extraStateUtilityRebateUsd: Math.round(extraRebate),
      batteryAddOnCostUsd: requestedBatteryCost,
      roofYieldFactorPct: roundTo(roofMult * 100, 1),
    },
    schedule,
  };
}

export function serializeSolarInputToParams(input: SolarPaybackInput): URLSearchParams {
  const p = new URLSearchParams();
  p.set("st", input.stateCode);
  p.set("um", input.usageMode);
  p.set("bill", String(Math.round(input.monthlyElectricBillUsd)));
  p.set("kwh", String(Math.round(input.annualKwhOverride)));
  p.set("roof", input.roofCondition);
  p.set("fin", input.financingMode);
  p.set("ppw", input.cashPricePerWatt.toFixed(2));
  p.set("rate", input.utilityRateCentsKwh.toFixed(2));
  p.set("inf", input.utilityInflationPct.toFixed(1));
  if (input.financingMode === "solar-loan") {
    p.set("apr", input.loanAprPct.toFixed(2));
    p.set("term", String(input.loanTermYears));
    p.set("df", String(input.dealerFeePct));
  } else if (input.financingMode === "tpo-lease") {
    p.set("tpod", String(input.tpoInitialDiscountPct));
    p.set("tpoe", input.tpoAnnualEscalatorPct.toFixed(1));
  }
  if (input.extraStateUtilityRebateUsd > 0) {
    p.set("reb", String(Math.round(input.extraStateUtilityRebateUsd)));
  }
  if (input.systemSizeKwOverride !== undefined && Number.isFinite(input.systemSizeKwOverride)) {
    p.set("kw", String(roundTo(clamp(input.systemSizeKwOverride, 2.4, 28.0), 2)));
  }
  if (input.plannedLoadKwh !== undefined && Number.isFinite(input.plannedLoadKwh) && input.plannedLoadKwh > 0) {
    p.set("add", String(Math.round(clamp(input.plannedLoadKwh, 0, 30_000))));
  }
  if (input.roofYieldFactorPct !== undefined && Number.isFinite(input.roofYieldFactorPct)) {
    p.set("yf", String(clampRoofYieldFactorPct(input.roofYieldFactorPct)));
  }
  if (input.pairedWithBatterySelfConsumption) {
    p.set("bat", "1");
    const batCost = Math.round(input.batteryAddOnCostUsd ?? DEFAULT_BATTERY_ADDON_USD);
    if (batCost !== DEFAULT_BATTERY_ADDON_USD) {
      p.set("batc", String(batCost));
    }
    if (input.batteryNameplateKwh !== undefined && Number.isFinite(input.batteryNameplateKwh)) {
      p.set("batkwh", String(roundTo(clamp(input.batteryNameplateKwh, 5, 81), 1)));
    }
  }
  if (input.includeLegacy25dCredit) {
    p.set("itc25", "1");
  }
  return p;
}

function clampRoofYieldFactorPct(val: number): number {
  return roundTo(clamp(val, ROOF_YIELD_FACTOR_PCT_RANGE.min, ROOF_YIELD_FACTOR_PCT_RANGE.max), 1);
}

/**
 * Reads a numeric URL/handoff param. Missing, empty and whitespace-only values return null;
 * Number("") and Number(" ") are 0, which would otherwise be clamped up to a field's minimum.
 */
function readNumericParam(params: URLSearchParams, key: string): number | null {
  const raw = params.get(key);
  if (raw === null || raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

function isInRange(val: number, min: number, max: number): boolean {
  return Number.isFinite(val) && val >= min && val <= max;
}

/**
 * The input as it should be written to vp_job_v1. Any half-typed or out-of-range numeric field
 * is replaced by the clamped value the engine actually applied, and non-finite optional overrides
 * are dropped, so an in-progress edit can never fail job-store validation and freeze persistence.
 * Inputs whose fields are all already in range pass through untouched.
 */
export function toStorableSolarInput(
  input: SolarPaybackInput,
  result: Pick<SolarPaybackResult, "effectiveInputs">,
): SolarPaybackInput {
  const eff = result.effectiveInputs;
  let next: SolarPaybackInput | null = null;
  const ensureCopy = (): SolarPaybackInput => {
    if (!next) next = { ...input };
    return next;
  };

  if (!isInRange(input.monthlyElectricBillUsd, 35, 2500)) {
    ensureCopy().monthlyElectricBillUsd = eff.monthlyElectricBillUsd;
  }
  if (!isInRange(input.annualKwhOverride, 1500, 60_000)) {
    ensureCopy().annualKwhOverride = eff.annualKwhOverride;
  }
  if (!isInRange(input.cashPricePerWatt, 1.5, 8.0)) {
    ensureCopy().cashPricePerWatt = eff.cashPricePerWatt;
  }
  if (!isInRange(input.utilityRateCentsKwh, 5, 80)) {
    ensureCopy().utilityRateCentsKwh = eff.utilityRateCentsKwh;
  }
  if (!isInRange(input.utilityInflationPct, 0, 12)) {
    ensureCopy().utilityInflationPct = eff.utilityInflationPct;
  }
  if (!isInRange(input.loanAprPct, 0, 20)) {
    ensureCopy().loanAprPct = eff.loanAprPct;
  }
  if (!isInRange(input.loanTermYears, 5, 25)) {
    ensureCopy().loanTermYears = eff.loanTermYears;
  }
  if (!isInRange(input.dealerFeePct, 0, 45)) {
    ensureCopy().dealerFeePct = clamp(input.dealerFeePct, 0, 45);
  }
  if (!isInRange(input.tpoInitialDiscountPct, 5, 35)) {
    ensureCopy().tpoInitialDiscountPct = eff.tpoInitialDiscountPct;
  }
  if (!isInRange(input.tpoAnnualEscalatorPct, 0, 6)) {
    ensureCopy().tpoAnnualEscalatorPct = eff.tpoAnnualEscalatorPct;
  }
  if (!isInRange(input.extraStateUtilityRebateUsd, 0, 40_000)) {
    ensureCopy().extraStateUtilityRebateUsd = eff.extraStateUtilityRebateUsd;
  }
  if (input.batteryAddOnCostUsd !== undefined && !isInRange(input.batteryAddOnCostUsd, 0, 45_000)) {
    ensureCopy().batteryAddOnCostUsd = Number.isFinite(input.batteryAddOnCostUsd)
      ? Math.round(clamp(input.batteryAddOnCostUsd, 0, 45_000))
      : eff.batteryAddOnCostUsd;
  }
  if (input.batteryNameplateKwh !== undefined && !isInRange(input.batteryNameplateKwh, 5, 81)) {
    if (Number.isFinite(input.batteryNameplateKwh)) {
      ensureCopy().batteryNameplateKwh = roundTo(clamp(input.batteryNameplateKwh, 5, 81), 1);
    } else {
      delete ensureCopy().batteryNameplateKwh;
    }
  }
  if (input.systemSizeKwOverride !== undefined && !isInRange(input.systemSizeKwOverride, 2.4, 28.0)) {
    if (Number.isFinite(input.systemSizeKwOverride)) {
      ensureCopy().systemSizeKwOverride = roundTo(clamp(input.systemSizeKwOverride, 2.4, 28.0), 2);
    } else {
      delete ensureCopy().systemSizeKwOverride;
    }
  }
  if (input.plannedLoadKwh !== undefined && !isInRange(input.plannedLoadKwh, 0, 30_000)) {
    if (Number.isFinite(input.plannedLoadKwh)) {
      ensureCopy().plannedLoadKwh = Math.round(clamp(input.plannedLoadKwh, 0, 30_000));
    } else {
      delete ensureCopy().plannedLoadKwh;
    }
  }
  if (
    input.roofYieldFactorPct !== undefined &&
    !isInRange(input.roofYieldFactorPct, ROOF_YIELD_FACTOR_PCT_RANGE.min, ROOF_YIELD_FACTOR_PCT_RANGE.max)
  ) {
    if (Number.isFinite(input.roofYieldFactorPct)) {
      ensureCopy().roofYieldFactorPct = clampRoofYieldFactorPct(eff.roofYieldFactorPct);
    } else {
      delete ensureCopy().roofYieldFactorPct;
    }
  }
  return next ?? input;
}

export function parseSolarInputFromParams(params: URLSearchParams): SolarPaybackInput {
  const st = params.get("st") || "CA";
  const base = buildDefaultSolarInput(st);
  const num = (key: string, fallback: number): number => readNumericParam(params, key) ?? fallback;
  const kwParam = readNumericParam(params, "kw");
  const batkwhParam = readNumericParam(params, "batkwh");
  const addParam = readNumericParam(params, "add");
  const yfParam = readNumericParam(params, "yf");
  const roofRaw = params.get("roof");
  const finRaw = params.get("fin");
  const umRaw = params.get("um");

  return {
    ...base,
    usageMode: umRaw === "annual-kwh" ? "annual-kwh" : "monthly-bill",
    monthlyElectricBillUsd: clamp(num("bill", base.monthlyElectricBillUsd), 35, 2500),
    annualKwhOverride: clamp(num("kwh", base.annualKwhOverride), 1500, 60_000),
    roofCondition:
      roofRaw && roofRaw in ROOF_FACTORS ? (roofRaw as RoofCondition) : base.roofCondition,
    financingMode:
      finRaw === "cash" || finRaw === "solar-loan" || finRaw === "tpo-lease"
        ? finRaw
        : base.financingMode,
    cashPricePerWatt: clamp(num("ppw", base.cashPricePerWatt), 1.5, 8.0),
    utilityRateCentsKwh: clamp(num("rate", base.utilityRateCentsKwh), 5, 80),
    utilityInflationPct: clamp(num("inf", base.utilityInflationPct), 0, 12),
    loanAprPct: clamp(num("apr", base.loanAprPct), 0, 20),
    loanTermYears: Math.round(clamp(num("term", base.loanTermYears), 5, 25)),
    dealerFeePct: clamp(num("df", base.dealerFeePct), 0, 45),
    tpoInitialDiscountPct: clamp(num("tpod", base.tpoInitialDiscountPct), 5, 35),
    tpoAnnualEscalatorPct: clamp(num("tpoe", base.tpoAnnualEscalatorPct), 0, 6),
    extraStateUtilityRebateUsd: clamp(num("reb", base.extraStateUtilityRebateUsd), 0, 40_000),
    pairedWithBatterySelfConsumption: params.has("bat")
      ? params.get("bat") === "1"
      : base.pairedWithBatterySelfConsumption,
    batteryAddOnCostUsd: Math.round(clamp(num("batc", DEFAULT_BATTERY_ADDON_USD), 0, 45_000)),
    ...(batkwhParam !== null ? { batteryNameplateKwh: roundTo(clamp(batkwhParam, 5, 81), 1) } : {}),
    ...(kwParam !== null ? { systemSizeKwOverride: roundTo(clamp(kwParam, 2.4, 28.0), 2) } : {}),
    ...(addParam !== null && addParam > 0 ? { plannedLoadKwh: Math.round(clamp(addParam, 0, 30_000)) } : {}),
    ...(yfParam !== null ? { roofYieldFactorPct: clampRoofYieldFactorPct(yfParam) } : {}),
    includeLegacy25dCredit: params.get("itc25") === "1",
  };
}

/**
 * Merges partial cross-tool fragment handoff params (e.g., from Battery Backup, EV Charger, Heat Pump, or Tilt Angle)
 * onto an existing SolarPaybackInput without wiping the homeowner's bill or financing setup.
 */
export function applySolarHandoffParams(
  current: SolarPaybackInput,
  params: URLSearchParams,
): SolarPaybackInput {
  let next: SolarPaybackInput = { ...current };
  const rawSt = params.get("st");
  if (rawSt) {
    const st = getStateBenchmark(rawSt);
    if (st.code !== next.stateCode) {
      next = {
        ...next,
        stateCode: st.code,
        cashPricePerWatt: st.benchmarkCashPricePerWatt,
        utilityRateCentsKwh: st.electricityCentsKwh,
      };
    }
  }
  const kw = readNumericParam(params, "kw");
  if (kw !== null) {
    next.systemSizeKwOverride = roundTo(clamp(kw, 2.4, 28.0), 2);
  }
  if (params.has("bat")) {
    next.pairedWithBatterySelfConsumption = params.get("bat") === "1";
  }
  const batc = readNumericParam(params, "batc");
  if (batc !== null) {
    next.batteryAddOnCostUsd = Math.round(clamp(batc, 0, 45_000));
  }
  const batkwh = readNumericParam(params, "batkwh");
  if (batkwh !== null) {
    next.batteryNameplateKwh = roundTo(clamp(batkwh, 5, 81), 1);
  }
  const add = readNumericParam(params, "add");
  if (add !== null && add > 0) {
    next.plannedLoadKwh = Math.round(clamp(add, 0, 30_000));
  }
  const yf = readNumericParam(params, "yf");
  if (yf !== null) {
    next.roofYieldFactorPct = clampRoofYieldFactorPct(yf);
  }
  return next;
}

export interface AuditedQuoteHandoffInput {
  stateCode: string;
  extracted: {
    systemSizeKw: number | null;
    quotedTotalUsd: number | null;
    cashPriceUsd: number | null;
    pricePerWattUsd: number | null;
    estimatedAnnualKwh: number | null;
    loanAprPct: number | null;
    estimatedDealerFeePct: number | null;
  };
}

/**
 * Applies extracted forensic quote audit terms onto a SolarPaybackInput while avoiding
 * double-counting estimated loan dealer fees in $/W.
 */
export function applyAuditedQuoteToSolarInput(
  current: SolarPaybackInput,
  audit: AuditedQuoteHandoffInput,
): SolarPaybackInput {
  const st = getStateBenchmark(audit.stateCode);
  const stateChanged = st.code !== current.stateCode;
  const ext = audit.extracted;

  const isLoan =
    ext.loanAprPct !== null ||
    (ext.estimatedDealerFeePct !== null && ext.estimatedDealerFeePct > 0);

  let nextCashPpw = stateChanged ? st.benchmarkCashPricePerWatt : current.cashPricePerWatt;
  if (ext.cashPriceUsd !== null && ext.systemSizeKw !== null && ext.systemSizeKw > 0) {
    nextCashPpw = roundTo(clamp(ext.cashPriceUsd / (ext.systemSizeKw * 1000), 1.5, 8.0), 2);
  } else if (ext.pricePerWattUsd !== null) {
    if (isLoan && ext.estimatedDealerFeePct !== null && ext.estimatedDealerFeePct > 0 && ext.estimatedDealerFeePct < 45) {
      // Back out the dealer fee so financedPrincipal = cashCost / (1 - df) reproduces the quoted total
      nextCashPpw = roundTo(clamp(ext.pricePerWattUsd * (1 - ext.estimatedDealerFeePct / 100), 1.5, 8.0), 2);
    } else {
      nextCashPpw = roundTo(clamp(ext.pricePerWattUsd, 1.5, 8.0), 2);
    }
  }

  const next: SolarPaybackInput = {
    ...current,
    stateCode: st.code,
    utilityRateCentsKwh: stateChanged ? st.electricityCentsKwh : current.utilityRateCentsKwh,
    cashPricePerWatt: nextCashPpw,
  };

  if (ext.systemSizeKw !== null && Number.isFinite(ext.systemSizeKw)) {
    next.systemSizeKwOverride = roundTo(clamp(ext.systemSizeKw, 2.4, 28.0), 2);
  }

  if (ext.estimatedAnnualKwh !== null && Number.isFinite(ext.estimatedAnnualKwh)) {
    next.usageMode = "annual-kwh";
    next.annualKwhOverride = Math.round(clamp(ext.estimatedAnnualKwh, 1500, 60_000));
  }

  if (isLoan) {
    next.financingMode = "solar-loan";
    if (ext.loanAprPct !== null && Number.isFinite(ext.loanAprPct)) {
      next.loanAprPct = roundTo(clamp(ext.loanAprPct, 0, 20), 2);
    }
    next.dealerFeePct =
      ext.estimatedDealerFeePct !== null && Number.isFinite(ext.estimatedDealerFeePct)
        ? roundTo(clamp(ext.estimatedDealerFeePct, 0, 45), 1)
        : 0;
  } else if (ext.cashPriceUsd !== null || ext.pricePerWattUsd !== null) {
    next.financingMode = "cash";
  }

  return next;
}
