#!/usr/bin/env tsx
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  FEED_BOUNDS,
  checkFeedFreshness,
  isSpikeRejected,
  isWithinBounds,
} from "./eia-guards";

const DATA_DIR = path.resolve(process.cwd(), "data");
const BENCHMARKS_PATH = path.join(DATA_DIR, "eia-energy-benchmarks.json");
const MANIFEST_PATH = path.join(DATA_DIR, "manifest.json");

const EIA_ELECTRICITY_URL = "https://www.eia.gov/electricity/monthly/epm_table_grapher.php?t=epmt_5_6_a";
const EIA_PROPANE_URL = "https://www.eia.gov/dnav/pet/pet_pri_wfr_a_EPLLPA_PRS_dpgal_w.htm";
const EIA_NATGAS_URL = "https://www.eia.gov/dnav/ng/ng_pri_sum_a_EPG0_PRS_DMcf_m.htm";

export type PaddCode = "PADD_1A" | "PADD_1B" | "PADD_1C" | "PADD_2" | "PADD_3" | "PADD_4" | "PADD_5";
export type NetMeteringTier = "full-retail" | "net-billing" | "avoided-cost";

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
  climateZone: "mild" | "moderate" | "cold" | "severe";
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
  schemaVersion: 1;
  refreshedAtIso: string;
  feeds: {
    electricity: {
      sourceUrl: string;
      periodLabel: string;
      periodIso: string;
      usAverageCentsKwh: number;
      usPriorYearCentsKwh: number;
      mode: "live" | "prior_preserved" | "baseline_fallback";
    };
    propane: {
      sourceUrl: string;
      reportDateLabel: string;
      reportDateIso: string;
      usAverageUsdGal: number;
      weekDates: string[];
      mode: "live" | "prior_preserved" | "baseline_fallback";
    };
    natGas: {
      sourceUrl: string;
      periodLabel: string;
      periodIso: string;
      usAverageUsdMcf: number;
      usAverageUsdTherm: number;
      mode: "live" | "prior_preserved" | "baseline_fallback";
    };
  };
  propaneRegions: PropaneRegionRecord[];
  states: StateEnergyRecord[];
}

interface StateBaseline {
  code: string;
  name: string;
  padd: PaddCode;
  elec: number;
  elecPrev: number;
  gasMcf: number;
  psh: number;
  ppw: number;
  nemTier: NetMeteringTier;
  exportRatio: number;
  nemNote: string;
  stateCreditPct: number;
  stateCreditCapUsd: number;
  annualSrecPerKwUsd: number;
  incentiveSummary: string;
  climateZone: "mild" | "moderate" | "cold" | "severe";
}

const STATE_BASELINES: readonly StateBaseline[] = [
  { code: "AL", name: "Alabama", padd: "PADD_3", elec: 16.64, elecPrev: 16.4, gasMcf: 22.5, psh: 4.85, ppw: 2.95, nemTier: "avoided-cost", exportRatio: 0.35, nemNote: "Avoided-cost buyback; Alabama Power standby fees apply on some tariffs.", stateCreditPct: 0, stateCreditCapUsd: 0, annualSrecPerKwUsd: 0, incentiveSummary: "No state solar tax credit; verify utility interconnection standby charges.", climateZone: "mild" },
  { code: "AK", name: "Alaska", padd: "PADD_5", elec: 28.0, elecPrev: 27.22, gasMcf: 14.5, psh: 3.15, ppw: 3.45, nemTier: "net-billing", exportRatio: 0.65, nemNote: "Railbelt & co-op net metering credits exported kWh at non-firm power rate.", stateCreditPct: 0, stateCreditCapUsd: 0, annualSrecPerKwUsd: 0, incentiveSummary: "Property tax exemptions in select boroughs; high retail kWh speeds summer offset.", climateZone: "severe" },
  { code: "AZ", name: "Arizona", padd: "PADD_5", elec: 14.92, elecPrev: 15.26, gasMcf: 20.1, psh: 6.15, ppw: 2.65, nemTier: "net-billing", exportRatio: 0.58, nemNote: "APS/TEP Resource Comparison Proxy (RCP) net-billing export rate steps down annually.", stateCreditPct: 25, stateCreditCapUsd: 1000, annualSrecPerKwUsd: 0, incentiveSummary: "Arizona 25% state solar credit up to $1,000 plus sales & property tax exemptions.", climateZone: "mild" },
  { code: "AR", name: "Arkansas", padd: "PADD_3", elec: 14.54, elecPrev: 13.82, gasMcf: 18.4, psh: 4.85, ppw: 2.85, nemTier: "net-billing", exportRatio: 0.45, nemNote: "Act 278 transitioned new solar interconnects to avoided-cost net billing.", stateCreditPct: 0, stateCreditCapUsd: 0, annualSrecPerKwUsd: 0, incentiveSummary: "No state solar credit; battery self-consumption helps offset low export rates.", climateZone: "moderate" },
  { code: "CA", name: "California", padd: "PADD_5", elec: 30.86, elecPrev: 31.89, gasMcf: 22.8, psh: 5.65, ppw: 3.05, nemTier: "net-billing", exportRatio: 0.30, nemNote: "CPUC NEM 3.0 (Net Billing Tariff) pays avoided-cost ACC export rates; pairing a battery dramatically boosts ROI.", stateCreditPct: 0, stateCreditCapUsd: 0, annualSrecPerKwUsd: 0, incentiveSummary: "Property tax exclusion + SGIP battery storage rebates for qualifying households.", climateZone: "mild" },
  { code: "CO", name: "Colorado", padd: "PADD_4", elec: 17.88, elecPrev: 16.49, gasMcf: 13.8, psh: 5.55, ppw: 2.95, nemTier: "full-retail", exportRatio: 1.0, nemNote: "IOU full retail 1:1 net metering with annual roll-over options.", stateCreditPct: 0, stateCreditCapUsd: 0, annualSrecPerKwUsd: 0, incentiveSummary: "Sales & property tax exemptions plus Xcel / municipal utility battery incentives.", climateZone: "cold" },
  { code: "CT", name: "Connecticut", padd: "PADD_1A", elec: 27.09, elecPrev: 30.41, gasMcf: 21.6, psh: 4.3, ppw: 3.25, nemTier: "full-retail", exportRatio: 0.95, nemNote: "Residential Renewable Energy Solutions (RRES) offers retail netting or buy-all tariff.", stateCreditPct: 0, stateCreditCapUsd: 0, annualSrecPerKwUsd: 0, incentiveSummary: "Sales & property tax exemptions + Energy Storage Solutions battery rebates.", climateZone: "cold" },
  { code: "DE", name: "Delaware", padd: "PADD_1B", elec: 18.89, elecPrev: 18.14, gasMcf: 19.5, psh: 4.5, ppw: 3.05, nemTier: "full-retail", exportRatio: 1.0, nemNote: "1:1 retail net metering for residential arrays up to 25 kW.", stateCreditPct: 0, stateCreditCapUsd: 0, annualSrecPerKwUsd: 35, incentiveSummary: "Green Energy Program cash grant + Delaware SREC auction revenue.", climateZone: "moderate" },
  { code: "DC", name: "District of Columbia", padd: "PADD_1B", elec: 25.82, elecPrev: 23.64, gasMcf: 19.8, psh: 4.45, ppw: 3.15, nemTier: "full-retail", exportRatio: 1.0, nemNote: "Full 1:1 retail net metering via Pepco.", stateCreditPct: 0, stateCreditCapUsd: 0, annualSrecPerKwUsd: 380, incentiveSummary: "Highest-value SREC market in the US (~$350-$420/MWh) drives rapid payback.", climateZone: "moderate" },
  { code: "FL", name: "Florida", padd: "PADD_1C", elec: 14.74, elecPrev: 15.77, gasMcf: 28.5, psh: 5.35, ppw: 2.7, nemTier: "full-retail", exportRatio: 1.0, nemNote: "Full 1:1 retail net metering for Tier 1 (<=10 kW) and Tier 2 residential systems.", stateCreditPct: 0, stateCreditCapUsd: 0, annualSrecPerKwUsd: 0, incentiveSummary: "100% property tax abatement and 6% sales tax exemption on solar hardware.", climateZone: "mild" },
  { code: "GA", name: "Georgia", padd: "PADD_1C", elec: 16.27, elecPrev: 15.28, gasMcf: 22.9, psh: 5.0, ppw: 2.85, nemTier: "net-billing", exportRatio: 0.45, nemNote: "Georgia Power monthly instantaneous netting credits exports near avoided cost.", stateCreditPct: 0, stateCreditCapUsd: 0, annualSrecPerKwUsd: 0, incentiveSummary: "No state solar tax credit; size system to match daytime load or add storage.", climateZone: "mild" },
  { code: "HI", name: "Hawaii", padd: "PADD_5", elec: 48.31, elecPrev: 39.53, gasMcf: 49.0, psh: 5.75, ppw: 3.4, nemTier: "net-billing", exportRatio: 0.40, nemNote: "Smart DER / Smart Export tariffs strongly reward solar + battery evening dispatch.", stateCreditPct: 35, stateCreditCapUsd: 5000, annualSrecPerKwUsd: 0, incentiveSummary: "Hawaii 35% state solar credit up to $5,000 per system + Battery Bonus incentives.", climateZone: "mild" },
  { code: "ID", name: "Idaho", padd: "PADD_4", elec: 14.39, elecPrev: 12.5, gasMcf: 12.2, psh: 4.95, ppw: 2.95, nemTier: "net-billing", exportRatio: 0.52, nemNote: "Idaho Power Export Credit Rate (ECR) uses time-varying avoided-cost credits.", stateCreditPct: 0, stateCreditCapUsd: 0, annualSrecPerKwUsd: 0, incentiveSummary: "State residential solar income tax deduction (40% yr 1, 20% yrs 2-4, cap $5k/yr).", climateZone: "cold" },
  { code: "IL", name: "Illinois", padd: "PADD_2", elec: 19.14, elecPrev: 19.01, gasMcf: 15.4, psh: 4.35, ppw: 3.05, nemTier: "net-billing", exportRatio: 0.65, nemNote: "Post-2025 Illinois net metering credits supply portion only + distributed generation rebate.", stateCreditPct: 0, stateCreditCapUsd: 0, annualSrecPerKwUsd: 95, incentiveSummary: "Illinois Shines upfront SREC payment + $300/kW smart-inverter DG rebate.", climateZone: "cold" },
  { code: "IN", name: "Indiana", padd: "PADD_2", elec: 17.05, elecPrev: 16.99, gasMcf: 15.2, psh: 4.35, ppw: 2.95, nemTier: "avoided-cost", exportRatio: 0.38, nemNote: "Excess Distributed Generation (EDG) tariff pays wholesale x 1.25 for exported kWh.", stateCreditPct: 0, stateCreditCapUsd: 0, annualSrecPerKwUsd: 0, incentiveSummary: "100% property tax deduction on added solar value; self-consumption is key.", climateZone: "cold" },
  { code: "IA", name: "Iowa", padd: "PADD_2", elec: 14.99, elecPrev: 14.67, gasMcf: 14.4, psh: 4.55, ppw: 2.95, nemTier: "full-retail", exportRatio: 1.0, nemNote: "Full retail net metering for MidAmerican & Alliant Energy residential customers.", stateCreditPct: 0, stateCreditCapUsd: 0, annualSrecPerKwUsd: 0, incentiveSummary: "5-year property tax exemption on solar valuation.", climateZone: "cold" },
  { code: "KS", name: "Kansas", padd: "PADD_2", elec: 15.83, elecPrev: 15.06, gasMcf: 17.5, psh: 5.05, ppw: 2.9, nemTier: "net-billing", exportRatio: 0.72, nemNote: "Evergy credits monthly net excess at utility avoided cost; in-month netting is 1:1.", stateCreditPct: 0, stateCreditCapUsd: 0, annualSrecPerKwUsd: 0, incentiveSummary: "Property tax exemption for residential renewable energy equipment.", climateZone: "moderate" },
  { code: "KY", name: "Kentucky", padd: "PADD_2", elec: 13.54, elecPrev: 13.4, gasMcf: 18.2, psh: 4.5, ppw: 2.95, nemTier: "net-billing", exportRatio: 0.68, nemNote: "NMS-2 tariffs credit exported electricity at PSC-approved avoided-cost rates (~8-10c).", stateCreditPct: 0, stateCreditCapUsd: 0, annualSrecPerKwUsd: 0, incentiveSummary: "Low retail kWh extends payback; verify LG&E/KU or Duke KY NMS-2 export credit.", climateZone: "moderate" },
  { code: "LA", name: "Louisiana", padd: "PADD_3", elec: 13.33, elecPrev: 12.33, gasMcf: 18.9, psh: 4.95, ppw: 2.85, nemTier: "avoided-cost", exportRatio: 0.35, nemNote: "Exports credited at avoided-cost fuel rate (~3-5c/kWh); daytime load matching matters.", stateCreditPct: 0, stateCreditCapUsd: 0, annualSrecPerKwUsd: 0, incentiveSummary: "Property tax exemption; battery backup adds hurricane resilience value.", climateZone: "mild" },
  { code: "ME", name: "Maine", padd: "PADD_1A", elec: 31.29, elecPrev: 27.88, gasMcf: 22.8, psh: 4.2, ppw: 3.2, nemTier: "full-retail", exportRatio: 1.0, nemNote: "Full 1:1 kWh Net Energy Billing credits carry forward up to 12 months.", stateCreditPct: 0, stateCreditCapUsd: 0, annualSrecPerKwUsd: 0, incentiveSummary: "High retail electricity rates + Efficiency Maine heat-pump & battery incentives.", climateZone: "severe" },
  { code: "MD", name: "Maryland", padd: "PADD_1B", elec: 21.54, elecPrev: 21.1, gasMcf: 19.6, psh: 4.5, ppw: 3.05, nemTier: "full-retail", exportRatio: 1.0, nemNote: "1:1 retail net metering with annual cash-out of surplus at supply rate.", stateCreditPct: 0, stateCreditCapUsd: 0, annualSrecPerKwUsd: 55, incentiveSummary: "Maryland SREC market + sales & property tax exemptions + MEA grant programs.", climateZone: "moderate" },
  { code: "MA", name: "Massachusetts", padd: "PADD_1A", elec: 30.97, elecPrev: 30.31, gasMcf: 23.4, psh: 4.25, ppw: 3.3, nemTier: "full-retail", exportRatio: 0.95, nemNote: "Full retail net metering for residential systems <=10 kW AC.", stateCreditPct: 15, stateCreditCapUsd: 1000, annualSrecPerKwUsd: 65, incentiveSummary: "MA 15% state tax credit (up to $1,000), SMART incentives & ConnectedSolutions battery payouts.", climateZone: "cold" },
  { code: "MI", name: "Michigan", padd: "PADD_2", elec: 23.17, elecPrev: 21.22, gasMcf: 14.1, psh: 4.1, ppw: 3.1, nemTier: "net-billing", exportRatio: 0.55, nemNote: "Distributed Generation tariff credits exports at power supply rate (excludes delivery).", stateCreditPct: 0, stateCreditCapUsd: 0, annualSrecPerKwUsd: 0, incentiveSummary: "Rising DTE/Consumers TOU peak rates boost solar + battery self-consumption value.", climateZone: "cold" },
  { code: "MN", name: "Minnesota", padd: "PADD_2", elec: 17.37, elecPrev: 17.07, gasMcf: 13.6, psh: 4.45, ppw: 3.1, nemTier: "full-retail", exportRatio: 1.0, nemNote: "Full retail net metering for residential arrays under 40 kW AC.", stateCreditPct: 0, stateCreditCapUsd: 0, annualSrecPerKwUsd: 0, incentiveSummary: "Sales & property tax exemptions plus Xcel Solar*Rewards where open.", climateZone: "severe" },
  { code: "MS", name: "Mississippi", padd: "PADD_3", elec: 14.47, elecPrev: 13.96, gasMcf: 18.6, psh: 4.9, ppw: 2.9, nemTier: "avoided-cost", exportRatio: 0.40, nemNote: "Exports credited at wholesale avoided cost + 2.5c/kWh adder.", stateCreditPct: 0, stateCreditCapUsd: 0, annualSrecPerKwUsd: 0, incentiveSummary: "No state solar tax credit; Entergy/MS Power net-billing favors right-sized arrays.", climateZone: "mild" },
  { code: "MO", name: "Missouri", padd: "PADD_2", elec: 16.01, elecPrev: 15.62, gasMcf: 18.1, psh: 4.75, ppw: 2.95, nemTier: "net-billing", exportRatio: 0.72, nemNote: "In-month 1:1 netting; monthly net excess credited at avoided fuel cost.", stateCreditPct: 0, stateCreditCapUsd: 0, annualSrecPerKwUsd: 0, incentiveSummary: "Property tax exemption + periodic Ameren / Evergy utility solar rebates.", climateZone: "moderate" },
  { code: "MT", name: "Montana", padd: "PADD_4", elec: 15.69, elecPrev: 14.64, gasMcf: 11.8, psh: 4.65, ppw: 3.05, nemTier: "full-retail", exportRatio: 1.0, nemNote: "1:1 retail net metering for residential systems up to 50 kW.", stateCreditPct: 0, stateCreditCapUsd: 0, annualSrecPerKwUsd: 0, incentiveSummary: "10-year property tax exemption on residential solar installations.", climateZone: "severe" },
  { code: "NE", name: "Nebraska", padd: "PADD_2", elec: 13.87, elecPrev: 13.46, gasMcf: 14.5, psh: 4.85, ppw: 2.95, nemTier: "net-billing", exportRatio: 0.75, nemNote: "Public power districts net 1:1 inside each month; surplus pays avoided cost.", stateCreditPct: 0, stateCreditCapUsd: 0, annualSrecPerKwUsd: 0, incentiveSummary: "Low-interest Dollar and Energy Saving Loans through Nebraska Energy Office.", climateZone: "cold" },
  { code: "NV", name: "Nevada", padd: "PADD_5", elec: 13.25, elecPrev: 13.28, gasMcf: 15.6, psh: 6.0, ppw: 2.75, nemTier: "net-billing", exportRatio: 0.75, nemNote: "NV Energy Tier 4 net metering credits excess exports at 75% of retail rate.", stateCreditPct: 0, stateCreditCapUsd: 0, annualSrecPerKwUsd: 0, incentiveSummary: "Exceptional 6.0 peak sun hours keep LCOE very low despite 75% export ratio.", climateZone: "mild" },
  { code: "NH", name: "New Hampshire", padd: "PADD_1A", elec: 29.17, elecPrev: 27.74, gasMcf: 21.1, psh: 4.25, ppw: 3.2, nemTier: "net-billing", exportRatio: 0.82, nemNote: "NEM 2.0 credits full energy + transmission + 25% of distribution charge.", stateCreditPct: 0, stateCreditCapUsd: 0, annualSrecPerKwUsd: 0, incentiveSummary: "High retail rates + municipal property tax exemptions + NH Saves rebates.", climateZone: "cold" },
  { code: "NJ", name: "New Jersey", padd: "PADD_1B", elec: 24.64, elecPrev: 23.32, gasMcf: 16.4, psh: 4.45, ppw: 3.05, nemTier: "full-retail", exportRatio: 1.0, nemNote: "Full 1:1 retail net metering across PSE&G, JCP&L, and ACE.", stateCreditPct: 0, stateCreditCapUsd: 0, annualSrecPerKwUsd: 100, incentiveSummary: "SuSI SREC-II pays $85/MWh fixed for 15 yrs (~$100/kW-yr) + sales & property tax exemptions.", climateZone: "moderate" },
  { code: "NM", name: "New Mexico", padd: "PADD_3", elec: 16.96, elecPrev: 16.26, gasMcf: 12.6, psh: 6.05, ppw: 2.85, nemTier: "full-retail", exportRatio: 0.92, nemNote: "PNM & EPE offer strong monthly kWh netting with annual true-up.", stateCreditPct: 10, stateCreditCapUsd: 6000, annualSrecPerKwUsd: 0, incentiveSummary: "New Mexico 10% state solar tax credit up to $6,000 + property tax exemption.", climateZone: "moderate" },
  { code: "NY", name: "New York", padd: "PADD_1B", elec: 28.42, elecPrev: 27.28, gasMcf: 20.4, psh: 4.2, ppw: 3.25, nemTier: "full-retail", exportRatio: 0.92, nemNote: "Phase One NEM with small Customer Benefit Contribution (~$1-$1.50/kW-mo).", stateCreditPct: 25, stateCreditCapUsd: 5000, annualSrecPerKwUsd: 0, incentiveSummary: "NY 25% state solar credit up to $5,000 + NY-Sun upfront rebates + NYC abatement.", climateZone: "cold" },
  { code: "NC", name: "North Carolina", padd: "PADD_1C", elec: 15.41, elecPrev: 15.08, gasMcf: 19.3, psh: 4.85, ppw: 2.85, nemTier: "net-billing", exportRatio: 0.62, nemNote: "Duke Energy Residential Solar Choice uses TOU netting with avoided-cost export.", stateCreditPct: 0, stateCreditCapUsd: 0, annualSrecPerKwUsd: 0, incentiveSummary: "Property tax exemption + Duke PowerPair solar & battery incentive (when open).", climateZone: "mild" },
  { code: "ND", name: "North Dakota", padd: "PADD_2", elec: 14.29, elecPrev: 13.65, gasMcf: 11.6, psh: 4.6, ppw: 3.1, nemTier: "net-billing", exportRatio: 0.65, nemNote: "Monthly netting with surplus paid at utility avoided cost.", stateCreditPct: 0, stateCreditCapUsd: 0, annualSrecPerKwUsd: 0, incentiveSummary: "5-year property tax exemption on residential solar installations.", climateZone: "severe" },
  { code: "OH", name: "Ohio", padd: "PADD_2", elec: 19.09, elecPrev: 17.53, gasMcf: 16.9, psh: 4.2, ppw: 2.95, nemTier: "net-billing", exportRatio: 0.72, nemNote: "Net metering credits generation/supply portion of bill (excludes distribution).", stateCreditPct: 0, stateCreditCapUsd: 0, annualSrecPerKwUsd: 8, incentiveSummary: "Modest Ohio SREC revenue + local Energy Special Improvement Districts.", climateZone: "cold" },
  { code: "OK", name: "Oklahoma", padd: "PADD_2", elec: 15.22, elecPrev: 14.89, gasMcf: 17.8, psh: 5.2, ppw: 2.85, nemTier: "net-billing", exportRatio: 0.55, nemNote: "OG&E and PSO net within billing month; excess exports pay avoided fuel cost.", stateCreditPct: 0, stateCreditCapUsd: 0, annualSrecPerKwUsd: 0, incentiveSummary: "Strong solar resource keeps payback competitive when sized to 85-95% offset.", climateZone: "moderate" },
  { code: "OR", name: "Oregon", padd: "PADD_5", elec: 15.73, elecPrev: 16.04, gasMcf: 17.4, psh: 4.1, ppw: 3.0, nemTier: "full-retail", exportRatio: 1.0, nemNote: "Full 1:1 retail net metering across PGE and Pacific Power.", stateCreditPct: 0, stateCreditCapUsd: 0, annualSrecPerKwUsd: 0, incentiveSummary: "Energy Trust of Oregon cash rebates + Oregon Solar + Storage Rebate Program.", climateZone: "moderate" },
  { code: "PA", name: "Pennsylvania", padd: "PADD_1B", elec: 22.2, elecPrev: 20.43, gasMcf: 16.5, psh: 4.25, ppw: 3.05, nemTier: "full-retail", exportRatio: 1.0, nemNote: "Full 1:1 retail net metering with annual cash-out at Price-to-Compare.", stateCreditPct: 0, stateCreditCapUsd: 0, annualSrecPerKwUsd: 35, incentiveSummary: "Pennsylvania SREC market (~$30-$38/MWh) + rising utility rates improve ROI.", climateZone: "cold" },
  { code: "RI", name: "Rhode Island", padd: "PADD_1A", elec: 29.93, elecPrev: 28.33, gasMcf: 22.1, psh: 4.35, ppw: 3.25, nemTier: "full-retail", exportRatio: 0.95, nemNote: "Full retail net metering or Renewable Energy Growth (REG) feed-in tariff.", stateCreditPct: 0, stateCreditCapUsd: 0, annualSrecPerKwUsd: 0, incentiveSummary: "RI Renewable Energy Fund grants + sales & property tax exemptions.", climateZone: "cold" },
  { code: "SC", name: "South Carolina", padd: "PADD_1C", elec: 16.5, elecPrev: 15.51, gasMcf: 20.2, psh: 4.95, ppw: 2.85, nemTier: "net-billing", exportRatio: 0.68, nemNote: "Duke & Dominion Solar Choice TOU netting with seasonal excess credits.", stateCreditPct: 25, stateCreditCapUsd: 3500, annualSrecPerKwUsd: 0, incentiveSummary: "South Carolina 25% state solar credit (up to $3,500/yr, 10-yr carryforward).", climateZone: "mild" },
  { code: "SD", name: "South Dakota", padd: "PADD_2", elec: 16.31, elecPrev: 14.68, gasMcf: 12.9, psh: 4.75, ppw: 3.05, nemTier: "avoided-cost", exportRatio: 0.42, nemNote: "No statewide net metering mandate; utilities pay avoided-cost buyback.", stateCreditPct: 0, stateCreditCapUsd: 0, annualSrecPerKwUsd: 0, incentiveSummary: "Property tax assessment exemption on residential renewable systems.", climateZone: "severe" },
  { code: "TN", name: "Tennessee", padd: "PADD_2", elec: 13.29, elecPrev: 13.3, gasMcf: 16.8, psh: 4.65, ppw: 2.9, nemTier: "avoided-cost", exportRatio: 0.35, nemNote: "TVA Dispersed Power Production pays wholesale fuel rate (~3-4c/kWh) on exports.", stateCreditPct: 0, stateCreditCapUsd: 0, annualSrecPerKwUsd: 0, incentiveSummary: "Green Energy Property Tax Assessment caps taxable solar valuation.", climateZone: "moderate" },
  { code: "TX", name: "Texas", padd: "PADD_3", elec: 15.91, elecPrev: 15.77, gasMcf: 19.4, psh: 5.35, ppw: 2.7, nemTier: "net-billing", exportRatio: 0.65, nemNote: "ERCOT retail solar buyback plans vary widely (avoided cost to capped 1:1).", stateCreditPct: 0, stateCreditCapUsd: 0, annualSrecPerKwUsd: 0, incentiveSummary: "100% property tax exemption + municipal rebates (Austin Energy, CPS Energy).", climateZone: "mild" },
  { code: "UT", name: "Utah", padd: "PADD_4", elec: 13.41, elecPrev: 14.03, gasMcf: 12.1, psh: 5.45, ppw: 2.8, nemTier: "net-billing", exportRatio: 0.48, nemNote: "Rocky Mountain Power Schedule 137 Export Credit Rate (~4-6c/kWh).", stateCreditPct: 0, stateCreditCapUsd: 0, annualSrecPerKwUsd: 0, incentiveSummary: "High sun hours + RMP Wattsmart Battery bill credit program.", climateZone: "cold" },
  { code: "VT", name: "Vermont", padd: "PADD_1A", elec: 24.83, elecPrev: 23.79, gasMcf: 19.6, psh: 4.1, ppw: 3.2, nemTier: "net-billing", exportRatio: 0.88, nemNote: "Blended net-metering rate with siting adjustors; GMP battery programs shine.", stateCreditPct: 0, stateCreditCapUsd: 0, annualSrecPerKwUsd: 0, incentiveSummary: "Sales & property tax exemptions + Green Mountain Power BYOD battery rebates.", climateZone: "severe" },
  { code: "VA", name: "Virginia", padd: "PADD_1C", elec: 17.74, elecPrev: 16.61, gasMcf: 18.8, psh: 4.6, ppw: 2.95, nemTier: "full-retail", exportRatio: 1.0, nemNote: "Dominion & APCo offer 1:1 retail net metering for residential systems <=25 kW.", stateCreditPct: 0, stateCreditCapUsd: 0, annualSrecPerKwUsd: 32, incentiveSummary: "Virginia SREC income (~$30-$35/MWh) + local county property tax exemptions.", climateZone: "moderate" },
  { code: "WA", name: "Washington", padd: "PADD_5", elec: 15.0, elecPrev: 13.8, gasMcf: 16.1, psh: 3.9, ppw: 2.95, nemTier: "full-retail", exportRatio: 1.0, nemNote: "Full 1:1 retail net metering across PSE, Seattle City Light, and PUDs.", stateCreditPct: 0, stateCreditCapUsd: 0, annualSrecPerKwUsd: 0, incentiveSummary: "100% Washington state sales tax exemption on residential solar systems <=100 kW.", climateZone: "moderate" },
  { code: "WV", name: "West Virginia", padd: "PADD_1C", elec: 16.23, elecPrev: 16.11, gasMcf: 16.2, psh: 4.25, ppw: 3.0, nemTier: "net-billing", exportRatio: 0.72, nemNote: "New tariffs transitioning toward avoided-cost export credits; verify PSC docket.", stateCreditPct: 0, stateCreditCapUsd: 0, annualSrecPerKwUsd: 0, incentiveSummary: "No state solar tax credit; rising utility tariffs shorten self-consumption payback.", climateZone: "cold" },
  { code: "WI", name: "Wisconsin", padd: "PADD_2", elec: 19.42, elecPrev: 18.63, gasMcf: 14.3, psh: 4.3, ppw: 3.05, nemTier: "net-billing", exportRatio: 0.75, nemNote: "Monthly netting varies by utility (WE Energies, MG&E, Alliant); surplus pays avoided cost.", stateCreditPct: 0, stateCreditCapUsd: 0, annualSrecPerKwUsd: 0, incentiveSummary: "Focus on Energy $300-$600 solar rebate + sales & property tax exemptions.", climateZone: "severe" },
  { code: "WY", name: "Wyoming", padd: "PADD_4", elec: 14.96, elecPrev: 14.97, gasMcf: 13.4, psh: 5.15, ppw: 3.05, nemTier: "full-retail", exportRatio: 0.92, nemNote: "Monthly 1:1 retail net metering up to 25 kW; annual surplus paid at avoided cost.", stateCreditPct: 0, stateCreditCapUsd: 0, annualSrecPerKwUsd: 0, incentiveSummary: "Strong solar irradiance helps offset lower retail utility rates.", climateZone: "severe" },
];

const PADD_5_STATE_PROPANE_ESTIMATES: Record<string, number> = {
  HI: 4.85,
  AK: 3.95,
  CA: 3.45,
  AZ: 3.20,
  NV: 3.20,
  OR: 3.15,
  WA: 3.15,
};

const PADD_BASELINE_PROPANE: Record<string, { label: string; price: number }> = {
  US: { label: "U.S. National Average", price: 2.804 },
  PADD_1: { label: "East Coast (PADD 1)", price: 3.768 },
  PADD_1A: { label: "New England (PADD 1A)", price: 3.912 },
  PADD_1B: { label: "Central Atlantic (PADD 1B)", price: 3.68 },
  PADD_1C: { label: "Lower Atlantic (PADD 1C)", price: 3.59 },
  PADD_2: { label: "Midwest (PADD 2)", price: 2.34 },
  PADD_3: { label: "Gulf Coast (PADD 3)", price: 2.65 },
  PADD_4: { label: "Rocky Mountain (PADD 4)", price: 2.48 },
  PADD_5: { label: "West Coast (PADD 5)", price: 3.25 },
};

const EIA_PROPANE_REGION_MAP: Record<string, string> = {
  "U.S.": "US",
  "East Coast (PADD 1)": "PADD_1",
  "New England (PADD 1A)": "PADD_1A",
  "Central Atlantic (PADD 1B)": "PADD_1B",
  "Lower Atlantic (PADD 1C)": "PADD_1C",
  "Midwest (PADD 2)": "PADD_2",
  "Gulf Coast (PADD 3)": "PADD_3",
  "Rocky Mountain (PADD 4)": "PADD_4",
  "West Coast (PADD 5)": "PADD_5",
};

const MONTH_MAP: Record<string, string> = {
  january: "01", jan: "01",
  february: "02", feb: "02",
  march: "03", mar: "03",
  april: "04", apr: "04",
  may: "05",
  june: "06", jun: "06",
  july: "07", jul: "07",
  august: "08", aug: "08",
  september: "09", sep: "09",
  october: "10", oct: "10",
  november: "11", nov: "11",
  december: "12", dec: "12",
};

function roundTo(val: number, decimals: number): number {
  const f = 10 ** decimals;
  return Math.round(val * f) / f;
}

function sha256(content: string): string {
  return crypto.createHash("sha256").update(content, "utf8").digest("hex");
}

function stripTags(html: string): string {
  return html.replace(/<[^>]+>/g, " ").replace(/&nbsp;/gi, " ").replace(/\s+/g, " ").trim();
}

function parseMonthYearToIso(label: string): string | null {
  const full = label.match(/([A-Za-z]+)\s+(\d{4})/);
  if (full) {
    const mm = MONTH_MAP[full[1].toLowerCase()];
    if (mm) return `${full[2]}-${mm}-28`;
  }
  const abbr = label.match(/([A-Za-z]{3})-(\d{2})/);
  if (abbr) {
    const mm = MONTH_MAP[abbr[1].toLowerCase()];
    if (mm) return `20${abbr[2]}-${mm}-28`;
  }
  return null;
}

function parseUsShortDateToIso(mmddyy: string): string | null {
  const m = mmddyy.match(/(\d{2})\/(\d{2})\/(\d{2})/);
  if (!m) return null;
  return `20${m[3]}-${m[1]}-${m[2]}`;
}

function loadPriorDataset(): EnergyBenchmarksDataset | null {
  if (!fs.existsSync(BENCHMARKS_PATH)) return null;
  try {
    return JSON.parse(fs.readFileSync(BENCHMARKS_PATH, "utf8")) as EnergyBenchmarksDataset;
  } catch {
    return null;
  }
}

async function fetchHtml(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, {
      headers: {
        Accept: "text/html,application/xhtml+xml",
        "User-Agent": "VoltPayback-DataRefresh/1.0 (+https://voltpayback.com/methodology)",
      },
      signal: AbortSignal.timeout(12_000),
    });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  }
}

function parseEiaElectricityHtml(html: string): {
  periodLabel: string;
  periodIso: string;
  byName: Map<string, { current: number; priorYear: number }>;
} | null {
  const periodMatch = html.match(/by State,\s*([A-Za-z]+\s+\d{4})\s+and\s+\d{4}/i);
  if (!periodMatch) return null;
  const periodLabel = periodMatch[1].trim();
  const periodIso = parseMonthYearToIso(periodLabel);
  if (!periodIso) return null;

  const byName = new Map<string, { current: number; priorYear: number }>();
  const rowRegex = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
  let m: RegExpExecArray | null;
  while ((m = rowRegex.exec(html)) !== null) {
    const cells = [...m[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((c) => stripTags(c[1]));
    if (cells.length >= 3) {
      const name = cells[0].trim();
      const current = Number(cells[1]);
      const priorYear = Number(cells[2]);
      if (name && isWithinBounds(current, FEED_BOUNDS.electricityCentsKwh)) {
        byName.set(name.toLowerCase(), {
          current: roundTo(current, 2),
          priorYear: isWithinBounds(priorYear, FEED_BOUNDS.electricityCentsKwh)
            ? roundTo(priorYear, 2)
            : roundTo(current, 2),
        });
      }
    }
  }
  return byName.size >= 45 ? { periodLabel, periodIso, byName } : null;
}

function parseEiaDataRowTable(html: string): {
  headers: string[];
  rows: Map<string, number[]>;
} | null {
  const headers = [...html.matchAll(/<th[^>]*class="Series5"[^>]*>([\s\S]*?)<\/th>/gi)]
    .map((h) => stripTags(h[1]))
    .filter(Boolean);

  const rows = new Map<string, number[]>();
  // EIA wraps DataStub1 inside a nested <table><tr>...</tr></table>, so split by DataRow boundaries.
  const chunks = html.split(/<tr[^>]*class="DataRow"[^>]*>/i).slice(1);
  for (const chunk of chunks) {
    const stubMatch = chunk.match(/<td[^>]*class="DataStub1"[^>]*>([\s\S]*?)<\/td>/i);
    if (!stubMatch) continue;
    const label = stripTags(stubMatch[1]);
    // Trim chunk at closing table or next non-data row so we do not bleed across rows.
    const bounded = chunk.split(/<td[^>]*class="DataHist"/i)[0] ?? chunk;
    const vals = [...bounded.matchAll(/<td[^>]*class="(?:DataB|Current2)"[^>]*>([\s\S]*?)<\/td>/gi)].map(
      (c) => Number(stripTags(c[1])),
    );
    if (label && vals.some((v) => Number.isFinite(v))) {
      rows.set(label, vals);
    }
  }
  return rows.size >= 5 ? { headers, rows } : null;
}

function verifyCheckMode(): void {
  if (!fs.existsSync(BENCHMARKS_PATH) || !fs.existsSync(MANIFEST_PATH)) {
    throw new Error("Missing data/eia-energy-benchmarks.json or data/manifest.json");
  }
  const rawBenchmarks = fs.readFileSync(BENCHMARKS_PATH, "utf8");
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8")) as {
    sha256: string;
    stateCount: number;
    propaneRegionCount: number;
  };
  const actualHash = sha256(rawBenchmarks);
  if (actualHash !== manifest.sha256) {
    throw new Error(`SHA-256 mismatch: manifest=${manifest.sha256} actual=${actualHash}`);
  }
  const dataset = JSON.parse(rawBenchmarks) as EnergyBenchmarksDataset;
  if (dataset.states.length !== 51) {
    throw new Error(`Expected 51 states+DC, got ${dataset.states.length}`);
  }
  if (dataset.propaneRegions.length < 7) {
    throw new Error(`Expected >=7 propane regions, got ${dataset.propaneRegions.length}`);
  }
  for (const s of dataset.states) {
    if (!isWithinBounds(s.electricityCentsKwh, FEED_BOUNDS.electricityCentsKwh)) {
      throw new Error(`Out-of-bounds electricity rate for ${s.code}: ${s.electricityCentsKwh}`);
    }
    if (!isWithinBounds(s.propaneUsdGal, FEED_BOUNDS.propaneUsdGal)) {
      throw new Error(`Out-of-bounds propane rate for ${s.code}: ${s.propaneUsdGal}`);
    }
    if (!isWithinBounds(s.natGasUsdMcf, FEED_BOUNDS.natGasUsdMcf)) {
      throw new Error(`Out-of-bounds natural gas rate for ${s.code}: ${s.natGasUsdMcf}`);
    }
    if (s.peakSunHours < 2.8 || s.peakSunHours > 6.8) {
      throw new Error(`Out-of-bounds PSH for ${s.code}: ${s.peakSunHours}`);
    }
  }
  const stalenessErrors = checkFeedFreshness(
    {
      electricityPeriodIso: dataset.feeds.electricity.periodIso,
      propaneReportIso: dataset.feeds.propane.reportDateIso,
      natGasPeriodIso: dataset.feeds.natGas.periodIso,
    },
    Date.now(),
  );
  if (stalenessErrors.length > 0) {
    throw new Error(`Feed staleness check failed: ${stalenessErrors.join("; ")}`);
  }
  console.log(
    `[VoltPayback data:check] OK — 51 jurisdictions, ${dataset.propaneRegions.length} propane regions, sha256=${actualHash.slice(0, 12)}..., elec=${dataset.feeds.electricity.periodLabel}, propane=${dataset.feeds.propane.reportDateLabel}, gas=${dataset.feeds.natGas.periodLabel}`,
  );
}

async function main() {
  const args = new Set(process.argv.slice(2));
  if (args.has("--check")) {
    verifyCheckMode();
    return;
  }
  const allowLargeMove = args.has("--allow-large-move");
  const nowMs = Date.now();
  const prior = loadPriorDataset();
  const priorStates = new Map((prior?.states ?? []).map((s) => [s.code, s]));

  const [elecHtml, propaneHtml, gasHtml] = await Promise.all([
    fetchHtml(EIA_ELECTRICITY_URL),
    fetchHtml(EIA_PROPANE_URL),
    fetchHtml(EIA_NATGAS_URL),
  ]);

  const elecParsed = elecHtml ? parseEiaElectricityHtml(elecHtml) : null;
  const propaneParsed = propaneHtml ? parseEiaDataRowTable(propaneHtml) : null;
  const gasParsed = gasHtml ? parseEiaDataRowTable(gasHtml) : null;

  const elecMode: "live" | "prior_preserved" | "baseline_fallback" = elecParsed
    ? "live"
    : prior
      ? "prior_preserved"
      : "baseline_fallback";
  const propaneMode: "live" | "prior_preserved" | "baseline_fallback" = propaneParsed
    ? "live"
    : prior
      ? "prior_preserved"
      : "baseline_fallback";
  const gasMode: "live" | "prior_preserved" | "baseline_fallback" = gasParsed
    ? "live"
    : prior
      ? "prior_preserved"
      : "baseline_fallback";

  const propaneWeekDates =
    propaneParsed && propaneParsed.headers.length > 0
      ? propaneParsed.headers.slice(-6)
      : prior?.feeds.propane.weekDates ?? ["10/26/26", "11/02/26", "11/09/26", "11/16/26", "11/23/26", "11/30/26"];

  const latestPropaneDateLabel = propaneWeekDates[propaneWeekDates.length - 1] ?? "11/30/26";
  const latestPropaneDateIso = parseUsShortDateToIso(latestPropaneDateLabel) ?? "2026-11-30";

  const paddLatestMap = new Map<string, number>();
  const propaneRegions: PropaneRegionRecord[] = [];
  const priorRegionMap = new Map((prior?.propaneRegions ?? []).map((r) => [r.id, r]));

  for (const [eiaName, regionId] of Object.entries(EIA_PROPANE_REGION_MAP)) {
    const rawSeries = propaneParsed?.rows.get(eiaName);
    const priorRegion = priorRegionMap.get(regionId);
    const baseline = PADD_BASELINE_PROPANE[regionId];

    const validPairs: Array<{ date: string; priceUsdGal: number }> = [];
    if (rawSeries && rawSeries.length > 0) {
      const aligned = rawSeries.slice(-propaneWeekDates.length);
      aligned.forEach((v, idx) => {
        if (isWithinBounds(v, FEED_BOUNDS.propaneUsdGal)) {
          validPairs.push({ date: propaneWeekDates[idx] ?? latestPropaneDateLabel, priceUsdGal: roundTo(v, 3) });
        }
      });
    }

    const spikeRejected =
      validPairs.length > 0 &&
      isSpikeRejected(
        validPairs[validPairs.length - 1].priceUsdGal,
        priorRegion?.latestUsdGal ?? null,
        prior?.feeds.propane.reportDateIso ?? null,
        nowMs,
        allowLargeMove,
      );
    const isEstimate = validPairs.length === 0 && (regionId === "PADD_5" || Boolean(priorRegion?.isEstimate));
    const latest = spikeRejected
      ? priorRegion?.latestUsdGal ?? baseline.price
      : validPairs[validPairs.length - 1]?.priceUsdGal ?? priorRegion?.latestUsdGal ?? baseline.price;
    const priorWeek = spikeRejected
      ? priorRegion?.priorWeekUsdGal ?? latest
      : validPairs.length >= 2
        ? validPairs[validPairs.length - 2].priceUsdGal
        : priorRegion?.priorWeekUsdGal ?? latest;
    const weeklySeries = spikeRejected
      ? priorRegion?.weeklySeries ?? [{ date: latestPropaneDateLabel, priceUsdGal: roundTo(latest, 3) }]
      : validPairs.length > 0
        ? validPairs
        : priorRegion?.weeklySeries ?? [{ date: latestPropaneDateLabel, priceUsdGal: roundTo(latest, 3) }];

    paddLatestMap.set(regionId, roundTo(latest, 3));
    propaneRegions.push({
      id: regionId,
      label: baseline.label,
      latestUsdGal: roundTo(latest, 3),
      priorWeekUsdGal: roundTo(priorWeek, 3),
      weekOverWeekChangeUsd: roundTo(latest - priorWeek, 3),
      weeklySeries,
      ...(isEstimate ? { isEstimate: true } : {}),
    });
  }

  const statePropaneLive = new Map<string, number>();
  if (propaneParsed) {
    for (const [rowLabel, vals] of propaneParsed.rows.entries()) {
      const cleanVals = vals.filter((v) => isWithinBounds(v, FEED_BOUNDS.propaneUsdGal));
      if (cleanVals.length > 0) {
        statePropaneLive.set(rowLabel.toLowerCase(), roundTo(cleanVals[cleanVals.length - 1], 3));
      }
    }
  }

  const gasHeaders = gasParsed?.headers ?? [];
  const latestGasLabel = gasHeaders[gasHeaders.length - 1] ?? prior?.feeds.natGas.periodLabel ?? "Sep-26";
  const latestGasIso = parseMonthYearToIso(latestGasLabel) ?? prior?.feeds.natGas.periodIso ?? "2026-09-28";

  const stateGasLive = new Map<string, number>();
  if (gasParsed) {
    for (const [rowLabel, vals] of gasParsed.rows.entries()) {
      const cleanVals = vals.filter((v) => isWithinBounds(v, FEED_BOUNDS.natGasUsdMcf));
      if (cleanVals.length > 0) {
        stateGasLive.set(rowLabel.toLowerCase(), roundTo(cleanVals[cleanVals.length - 1], 2));
      }
    }
  }

  const states: StateEnergyRecord[] = STATE_BASELINES.map((b) => {
    const prev = priorStates.get(b.code);
    const liveElec = elecParsed?.byName.get(b.name.toLowerCase());
    let electricityCentsKwh = liveElec?.current ?? prev?.electricityCentsKwh ?? b.elec;
    if (
      liveElec &&
      isSpikeRejected(liveElec.current, prev?.electricityCentsKwh ?? null, prior?.feeds.electricity.periodIso ?? null, nowMs, allowLargeMove)
    ) {
      electricityCentsKwh = prev?.electricityCentsKwh ?? b.elec;
    }
    const electricityPriorYearCentsKwh =
      liveElec?.priorYear ?? prev?.electricityPriorYearCentsKwh ?? b.elecPrev;

    const liveGas = stateGasLive.get(b.name.toLowerCase());
    let natGasUsdMcf = liveGas ?? prev?.natGasUsdMcf ?? b.gasMcf;
    if (
      liveGas !== undefined &&
      isSpikeRejected(liveGas, prev?.natGasUsdMcf ?? null, prior?.feeds.natGas.periodIso ?? null, nowMs, allowLargeMove)
    ) {
      natGasUsdMcf = prev?.natGasUsdMcf ?? b.gasMcf;
    }
    const natGasUsdTherm = roundTo(natGasUsdMcf / 10.38, 3);

    const liveStatePropane = statePropaneLive.get(b.name.toLowerCase());
    const paddRegion = propaneRegions.find((r) => r.id === b.padd);
    const paddFallback = paddLatestMap.get(b.padd) ?? paddLatestMap.get("US") ?? 2.804;
    const padd5Estimate = PADD_5_STATE_PROPANE_ESTIMATES[b.code];
    let propaneUsdGal: number;
    let propaneSource: "eia-state" | "eia-padd" | "baseline-estimate";
    if (liveStatePropane !== undefined) {
      propaneUsdGal = liveStatePropane;
      propaneSource = "eia-state";
    } else if (paddRegion?.isEstimate || padd5Estimate !== undefined) {
      propaneUsdGal = padd5Estimate ?? paddFallback;
      propaneSource = "baseline-estimate";
    } else {
      propaneUsdGal = paddFallback;
      propaneSource = "eia-padd";
    }
    if (
      liveStatePropane !== undefined &&
      isSpikeRejected(liveStatePropane, prev?.propaneUsdGal ?? null, prior?.feeds.propane.reportDateIso ?? null, nowMs, allowLargeMove)
    ) {
      propaneUsdGal = prev?.propaneUsdGal ?? paddFallback;
      propaneSource = prev?.propaneSource ?? "eia-padd";
    }

    return {
      code: b.code,
      name: b.name,
      padd: b.padd,
      electricityCentsKwh: roundTo(electricityCentsKwh, 2),
      electricityPriorYearCentsKwh: roundTo(electricityPriorYearCentsKwh, 2),
      natGasUsdMcf: roundTo(natGasUsdMcf, 2),
      natGasUsdTherm,
      propaneUsdGal: roundTo(propaneUsdGal, 3),
      propaneSource,
      peakSunHours: b.psh,
      benchmarkCashPricePerWatt: b.ppw,
      netMeteringTier: b.nemTier,
      exportCreditRatio: b.exportRatio,
      netMeteringNote: b.nemNote,
      stateCreditPct: b.stateCreditPct,
      stateCreditCapUsd: b.stateCreditCapUsd,
      annualSrecPerKwUsd: b.annualSrecPerKwUsd,
      incentiveSummary: b.incentiveSummary,
      climateZone: b.climateZone,
    };
  });

  const usElec = elecParsed?.byName.get("u.s. total") ?? {
    current: prior?.feeds.electricity.usAverageCentsKwh ?? 18.17,
    priorYear: prior?.feeds.electricity.usPriorYearCentsKwh ?? 18.05,
  };
  const usGasMcf = stateGasLive.get("u.s.") ?? prior?.feeds.natGas.usAverageUsdMcf ?? 19.2;
  const usPropane = paddLatestMap.get("US") ?? 2.804;

  const dataset: EnergyBenchmarksDataset = {
    schemaVersion: 1,
    refreshedAtIso: new Date(nowMs).toISOString(),
    feeds: {
      electricity: {
        sourceUrl: EIA_ELECTRICITY_URL,
        periodLabel: elecParsed?.periodLabel ?? prior?.feeds.electricity.periodLabel ?? "September 2026",
        periodIso: elecParsed?.periodIso ?? prior?.feeds.electricity.periodIso ?? "2026-09-28",
        usAverageCentsKwh: roundTo(usElec.current, 2),
        usPriorYearCentsKwh: roundTo(usElec.priorYear, 2),
        mode: elecMode,
      },
      propane: {
        sourceUrl: EIA_PROPANE_URL,
        reportDateLabel: latestPropaneDateLabel,
        reportDateIso: latestPropaneDateIso,
        usAverageUsdGal: roundTo(usPropane, 3),
        weekDates: propaneWeekDates,
        mode: propaneMode,
      },
      natGas: {
        sourceUrl: EIA_NATGAS_URL,
        periodLabel: latestGasLabel,
        periodIso: latestGasIso,
        usAverageUsdMcf: roundTo(usGasMcf, 2),
        usAverageUsdTherm: roundTo(usGasMcf / 10.38, 3),
        mode: gasMode,
      },
    },
    propaneRegions,
    states,
  };

  fs.mkdirSync(DATA_DIR, { recursive: true });
  const serialized = JSON.stringify(dataset, null, 2) + "\n";
  fs.writeFileSync(BENCHMARKS_PATH, serialized, "utf8");

  const manifest = {
    schemaVersion: 1,
    generatedAtIso: dataset.refreshedAtIso,
    file: "data/eia-energy-benchmarks.json",
    sha256: sha256(serialized),
    stateCount: dataset.states.length,
    propaneRegionCount: dataset.propaneRegions.length,
    feedModes: {
      electricity: dataset.feeds.electricity.mode,
      propane: dataset.feeds.propane.mode,
      natGas: dataset.feeds.natGas.mode,
    },
    feedPeriods: {
      electricity: dataset.feeds.electricity.periodLabel,
      propane: dataset.feeds.propane.reportDateLabel,
      natGas: dataset.feeds.natGas.periodLabel,
    },
  };
  fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2) + "\n", "utf8");
  console.log(
    `[VoltPayback data:refresh] Wrote ${dataset.states.length} states + ${dataset.propaneRegions.length} propane regions | elec=${dataset.feeds.electricity.usAverageCentsKwh}c (${elecMode}) | propane=$${dataset.feeds.propane.usAverageUsdGal}/gal (${propaneMode}) | gas=$${dataset.feeds.natGas.usAverageUsdTherm}/therm (${gasMode})`,
  );
}

main().catch((err) => {
  console.error("[VoltPayback data:refresh] FAILED:", err instanceof Error ? err.message : err);
  process.exit(1);
});
