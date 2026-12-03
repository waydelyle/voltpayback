import { findStateByCodeOrName } from "@/lib/energy/benchmarks";
import {
  buildDefaultSolarInput,
  calculateSolarPayback,
  ROOF_FACTORS,
  type RoofCondition,
} from "@/lib/energy/solar-payback";
import type { WebMcpToolDefinition } from "@/types/webmcp";

type ToolError = { error: string };

const ROOF_CONDITIONS = Object.keys(ROOF_FACTORS) as RoofCondition[];

export interface SolarPaybackToolResult {
  state: string;
  annual_usage_kwh: number;
  system_size_kw: number;
  panel_count: number;
  year1_production_kwh: number;
  usage_offset_pct: number;
  gross_cash_cost_usd: number;
  upfront_incentives_usd: number;
  net_cash_cost_usd: number;
  payback_years: number | null;
  year1_savings_usd: number;
  net_savings_25yr_usd: number;
  utility_cost_without_solar_25yr_usd: number;
  solar_lcoe_cents_kwh: number;
  assumptions: string;
}

/** Pure, deterministic cash-purchase solar payback (no network). */
export function calculateSolarPaybackForAgent(input: Record<string, unknown>): SolarPaybackToolResult | ToolError {
  const state = typeof input.state === "string" && input.state.length <= 40 ? findStateByCodeOrName(input.state) : null;
  if (!state) return { error: "state must be a US state code or name, e.g. CA or California." };

  const bill = Number(input.monthly_electric_bill_usd);
  if (!Number.isFinite(bill) || bill < 35 || bill > 2500) {
    return { error: "monthly_electric_bill_usd must be between 35 and 2500." };
  }

  let systemSizeKw: number | undefined;
  if (input.system_size_kw !== undefined && input.system_size_kw !== null) {
    systemSizeKw = Number(input.system_size_kw);
    if (!Number.isFinite(systemSizeKw) || systemSizeKw < 2.4 || systemSizeKw > 28) {
      return { error: "system_size_kw must be between 2.4 and 28." };
    }
  }

  const roof = (input.roof_condition ?? "optimal-south") as RoofCondition;
  if (!ROOF_CONDITIONS.includes(roof)) {
    return { error: `roof_condition must be one of: ${ROOF_CONDITIONS.join(", ")}.` };
  }

  const r = calculateSolarPayback({
    ...buildDefaultSolarInput(state.code),
    usageMode: "monthly-bill",
    monthlyElectricBillUsd: bill,
    roofCondition: roof,
    financingMode: "cash",
    systemSizeKwOverride: systemSizeKw,
  });

  return {
    state: r.state.code,
    annual_usage_kwh: r.annualUsageKwh,
    system_size_kw: r.recommendedSystemKw,
    panel_count: r.panelCount,
    year1_production_kwh: r.year1ProductionKwh,
    usage_offset_pct: r.targetOffsetPct,
    gross_cash_cost_usd: r.grossCashCostUsd,
    upfront_incentives_usd: r.totalUpfrontIncentivesUsd,
    net_cash_cost_usd: r.netCashCostUsd,
    payback_years: r.paybackYears,
    year1_savings_usd: r.year1SavingsUsd,
    net_savings_25yr_usd: r.netSavings25YrUsd,
    utility_cost_without_solar_25yr_usd: r.utilityCostWithoutSolar25YrUsd,
    solar_lcoe_cents_kwh: r.solarLcoeCentsKwh,
    assumptions:
      "Cash purchase at state benchmark $/W and EIA retail rate, 3.5%/yr utility inflation, 0.5%/yr panel degradation, 410 W panels. Federal 25D credit expired for 2026 installs; state credits included.",
  };
}

export const solarPaybackWebMcpTools: WebMcpToolDefinition[] = [
  {
    name: "calculate_solar_payback",
    title: "Calculate Solar Panel Payback",
    description:
      "Estimates home solar payback for a cash purchase using 2026 state electricity rates, sun hours, install prices and net-metering rules: system size, cash cost after state incentives, payback year and 25-year net savings. Runs entirely in the browser.",
    inputSchema: {
      type: "object",
      properties: {
        state: { type: "string", description: "US state code or name, e.g. CA." },
        monthly_electric_bill_usd: { type: "number", minimum: 35, maximum: 2500, description: "Average monthly electric bill in USD." },
        system_size_kw: { type: "number", minimum: 2.4, maximum: 28, description: "Optional DC system size in kW. Sized from usage if omitted." },
        roof_condition: { type: "string", enum: ROOF_CONDITIONS, description: "Roof orientation/shading. Defaults to optimal-south." },
      },
      required: ["state", "monthly_electric_bill_usd"],
    },
    annotations: { readOnlyHint: true },
    execute: (input) => calculateSolarPaybackForAgent(input),
  },
];
