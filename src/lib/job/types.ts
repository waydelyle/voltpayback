import type { BackupScope } from "@/lib/energy/battery-backup";
import type { SolarPaybackInput } from "@/lib/energy/solar-payback";
import type { SolarTiltState } from "@/lib/energy/solar-tilt";
import type { QuoteVerdict } from "@/lib/quote-audit";

export const VP_JOB_STORAGE_KEY = "vp_job_v1" as const;
export const VP_JOB_VERSION = 1 as const;

export type HomeProfileSource = "solar" | "battery" | "ev" | "heat-pump";

export interface HomeProfile {
  stateCode: string;
  updatedFrom: HomeProfileSource;
  updatedAt: string;
}

export interface SavedSolarSummary {
  stateCode: string;
  stateName: string;
  recommendedSystemKw: number;
  annualUsageKwh: number;
  wholeHomeDailyKwh: number;
  utilityRateCentsKwh: number;
  netMeteringTier: string;
  paybackYears: number | null;
  netSavings25YrUsd: number;
  updatedAt: string;
}

export interface SavedBatterySnapshot {
  stateCode: string;
  scope: BackupScope;
  selectedLoadIds: string[];
  autonomyDays: number;
  pairedSolarKw: number;
  wholeHomeDailyKwh: number;
  recommendedUnitCount: number;
  recommendedNameplateKwh: number;
  continuousInverterKw: number;
  peakSurgeKw: number;
  estimatedInstalledCostUsd: number;
  netInstalledCostUsd: number;
  touAnnualSavingsUsd: number;
  touPeakCentsKwh: number;
  touOffPeakCentsKwh: number;
  touPaybackYears: number | null;
  updatedAt: string;
}

export interface SavedAuditedQuote {
  stateCode: string;
  stateName: string;
  verdict: QuoteVerdict;
  verdictHeadline: string;
  summary: string;
  systemSizeKw: number | null;
  quotedTotalUsd: number | null;
  cashPriceUsd: number | null;
  pricePerWattUsd: number | null;
  estimatedAnnualKwh: number | null;
  loanAprPct: number | null;
  estimatedDealerFeePct: number | null;
  estimatedDealerFeeUsd: number | null;
  mentionsExpiredFederal25d: boolean;
  redFlags: string[];
  negotiationQuestions: string[];
  updatedAt: string;
}

/** Tilt Angle studio inputs, so a Solar Payback round-trip returns to the same roof. */
export interface SavedTiltSnapshot extends SolarTiltState {
  updatedAt: string;
}

export interface VoltPaybackJobState {
  version: typeof VP_JOB_VERSION;
  updatedAt: string;
  homeProfile?: HomeProfile;
  solarInput?: SolarPaybackInput;
  solarSummary?: SavedSolarSummary;
  battery?: SavedBatterySnapshot;
  auditedQuote?: SavedAuditedQuote;
  tilt?: SavedTiltSnapshot;
}
