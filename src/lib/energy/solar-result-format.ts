import {
  buildDefaultSolarInput,
  calculateSolarPayback,
  NREL_PERFORMANCE_RATIO,
  PANEL_WATTAGE,
  solarOffsetTarget,
} from "./solar-payback";

export function formatPaybackYears(paybackYears: number | null): string {
  if (paybackYears === null) return "> 25 yrs";
  if (paybackYears === 0) return "Month 1";
  return `${paybackYears.toFixed(1)} yrs`;
}

export function formatSignedUsd(value: number): string {
  const rounded = Math.round(value);
  return `${rounded >= 0 ? "+" : "-"}$${Math.abs(rounded).toLocaleString("en-US")}`;
}

export function formatPanelCount(panelCount: number): string {
  return `${panelCount} ${panelCount === 1 ? "panel" : "panels"}`;
}

export interface PanelCountExample {
  stateCode: string;
  stateName: string;
  monthlyBillUsd: number;
  rateCentsKwh: number;
  annualUsageKwh: number;
  peakSunHours: number;
  offsetTargetPct: number;
  /** Year-1 kWh produced per kW DC on an unshaded south-facing roof. */
  yieldPerKwYear1: number;
  systemKw: number;
  panelCount: number;
  panelWattage: number;
  year1ProductionKwh: number;
}

/**
 * Worked panel-count example for a state, produced by the same engine the calculator runs with
 * its default inputs, so the published numbers always match what the tool shows.
 */
export function buildPanelCountExample(stateCode: string): PanelCountExample {
  const result = calculateSolarPayback(buildDefaultSolarInput(stateCode));
  return {
    stateCode: result.state.code,
    stateName: result.state.name,
    monthlyBillUsd: result.effectiveInputs.monthlyElectricBillUsd,
    rateCentsKwh: result.effectiveInputs.utilityRateCentsKwh,
    annualUsageKwh: result.annualUsageKwh,
    peakSunHours: result.state.peakSunHours,
    offsetTargetPct: Math.round(solarOffsetTarget(result.state.exportCreditRatio) * 100),
    yieldPerKwYear1: Math.round(
      result.state.peakSunHours * 365 * NREL_PERFORMANCE_RATIO * (result.effectiveInputs.roofYieldFactorPct / 100),
    ),
    systemKw: result.recommendedSystemKw,
    panelCount: result.panelCount,
    panelWattage: PANEL_WATTAGE,
    year1ProductionKwh: result.year1ProductionKwh,
  };
}
