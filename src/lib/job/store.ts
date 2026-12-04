import { z } from "zod";
import { findStateByCodeOrName } from "@/lib/energy/benchmarks";
import type { SolarPaybackInput } from "@/lib/energy/solar-payback";
import { SOLAR_TILT_LIMITS, TILT_LATITUDE_MAX, TILT_LATITUDE_MIN, type SolarTiltState } from "@/lib/energy/solar-tilt";
import type { SolarQuoteAuditResult } from "@/lib/quote-audit";
import {
  VP_JOB_STORAGE_KEY,
  VP_JOB_VERSION,
  type HomeProfileSource,
  type SavedAuditedQuote,
  type SavedBatterySnapshot,
  type SavedSolarSummary,
  type SavedTiltSnapshot,
  type VoltPaybackJobState,
} from "./types";

const StateCodeSchema = z
  .string()
  .min(2)
  .max(2)
  .transform((s) => s.toUpperCase())
  .refine((code) => findStateByCodeOrName(code) !== null, "Unknown US state code");

const HomeProfileSchema = z.object({
  stateCode: StateCodeSchema,
  updatedFrom: z.enum(["solar", "battery", "ev", "heat-pump"]),
  updatedAt: z.string().max(40),
});

const SolarInputSchema = z.object({
  stateCode: StateCodeSchema,
  usageMode: z.enum(["monthly-bill", "annual-kwh"]),
  monthlyElectricBillUsd: z.number().finite().min(35).max(2500),
  annualKwhOverride: z.number().finite().min(1500).max(60_000),
  roofCondition: z.enum(["optimal-south", "east-west", "partial-shade", "heavy-shade"]),
  financingMode: z.enum(["cash", "solar-loan", "tpo-lease"]),
  cashPricePerWatt: z.number().finite().min(1.5).max(8.0),
  utilityRateCentsKwh: z.number().finite().min(5).max(80),
  utilityInflationPct: z.number().finite().min(0).max(12),
  loanAprPct: z.number().finite().min(0).max(20),
  loanTermYears: z.number().finite().min(5).max(25),
  dealerFeePct: z.number().finite().min(0).max(45),
  tpoAnnualEscalatorPct: z.number().finite().min(0).max(6),
  tpoInitialDiscountPct: z.number().finite().min(5).max(35),
  extraStateUtilityRebateUsd: z.number().finite().min(0).max(40_000),
  includeLegacy25dCredit: z.boolean(),
  pairedWithBatterySelfConsumption: z.boolean(),
  batteryAddOnCostUsd: z.number().finite().min(0).max(45_000).optional(),
  batteryNameplateKwh: z.number().finite().min(5).max(81).optional(),
  systemSizeKwOverride: z.number().finite().min(2.4).max(28.0).optional(),
  plannedLoadKwh: z.number().finite().min(0).max(30_000).optional(),
  roofYieldFactorPct: z.number().finite().min(40).max(100).optional(),
});

const SavedSolarSummarySchema = z.object({
  stateCode: StateCodeSchema,
  stateName: z.string().max(60),
  recommendedSystemKw: z.number().finite().min(0).max(40),
  annualUsageKwh: z.number().finite().min(0).max(100_000),
  wholeHomeDailyKwh: z.number().finite().min(1).max(300),
  utilityRateCentsKwh: z.number().finite().min(1).max(100),
  netMeteringTier: z.string().max(40),
  paybackYears: z.number().finite().min(0).max(50).nullable(),
  netSavings25YrUsd: z.number().finite(),
  updatedAt: z.string().max(40),
});

const SavedBatterySnapshotSchema = z.object({
  stateCode: StateCodeSchema,
  scope: z.enum(["critical-loads", "whole-home"]),
  selectedLoadIds: z.array(z.string().max(40)).max(20),
  autonomyDays: z.number().finite().min(0.5).max(5),
  pairedSolarKw: z.number().finite().min(0).max(25),
  wholeHomeDailyKwh: z.number().finite().min(5).max(160),
  recommendedUnitCount: z.number().finite().min(1).max(10),
  recommendedNameplateKwh: z.number().finite().min(5).max(150),
  continuousInverterKw: z.number().finite().min(0).max(60),
  peakSurgeKw: z.number().finite().min(0).max(100),
  estimatedInstalledCostUsd: z.number().finite().min(0).max(250_000),
  netInstalledCostUsd: z.number().finite().min(0).max(250_000),
  touAnnualSavingsUsd: z.number().finite().min(0).max(50_000),
  touPeakCentsKwh: z.number().finite().min(2).max(120),
  touOffPeakCentsKwh: z.number().finite().min(1).max(100),
  touPaybackYears: z.number().finite().min(0).max(100).nullable(),
  updatedAt: z.string().max(40),
});

const SavedAuditedQuoteSchema = z.object({
  stateCode: StateCodeSchema,
  stateName: z.string().max(60),
  verdict: z.enum(["fair-benchmark", "negotiate-carefully", "high-markup-trap"]),
  verdictHeadline: z.string().max(180),
  summary: z.string().max(600),
  systemSizeKw: z.number().finite().nullable(),
  quotedTotalUsd: z.number().finite().nullable(),
  cashPriceUsd: z.number().finite().nullable(),
  pricePerWattUsd: z.number().finite().nullable(),
  estimatedAnnualKwh: z.number().finite().nullable(),
  loanAprPct: z.number().finite().nullable(),
  estimatedDealerFeePct: z.number().finite().nullable(),
  estimatedDealerFeeUsd: z.number().finite().nullable(),
  mentionsExpiredFederal25d: z.boolean(),
  redFlags: z.array(z.string().max(320)).max(6),
  negotiationQuestions: z.array(z.string().max(320)).max(6),
  updatedAt: z.string().max(40),
});

const SavedTiltSnapshotSchema = z.object({
  // Preset ids are resolved (and unknown ones ignored) by the Tilt Angle studio itself.
  cityId: z.string().max(40).nullable(),
  latitudeDeg: z.number().finite().min(TILT_LATITUDE_MIN).max(TILT_LATITUDE_MAX),
  mount: z.enum(["roof", "ground"]),
  roofPitchDeg: z.number().finite().min(SOLAR_TILT_LIMITS.roofPitchDeg.min).max(SOLAR_TILT_LIMITS.roofPitchDeg.max),
  azimuthDeg: z.number().finite().min(0).max(360),
  systemSizeKw: z.number().finite().min(SOLAR_TILT_LIMITS.systemSizeKw.min).max(SOLAR_TILT_LIMITS.systemSizeKw.max),
  electricityRateCentsKwh: z
    .number()
    .finite()
    .min(SOLAR_TILT_LIMITS.electricityRateCentsKwh.min)
    .max(SOLAR_TILT_LIMITS.electricityRateCentsKwh.max),
  peakSunHours: z.number().finite().min(SOLAR_TILT_LIMITS.peakSunHours.min).max(SOLAR_TILT_LIMITS.peakSunHours.max),
  panelLengthM: z.number().finite().min(SOLAR_TILT_LIMITS.panelLengthM.min).max(SOLAR_TILT_LIMITS.panelLengthM.max),
  lengthUnit: z.enum(["m", "ft"]),
  rowTiltDeg: z
    .number()
    .finite()
    .min(SOLAR_TILT_LIMITS.rowTiltDeg.min)
    .max(SOLAR_TILT_LIMITS.rowTiltDeg.max)
    .nullable(),
  updatedAt: z.string().max(40),
});

const VoltPaybackJobSchema = z.object({
  version: z.literal(VP_JOB_VERSION),
  updatedAt: z.string().max(40),
  homeProfile: HomeProfileSchema.optional(),
  solarInput: SolarInputSchema.optional(),
  solarSummary: SavedSolarSummarySchema.optional(),
  battery: SavedBatterySnapshotSchema.optional(),
  auditedQuote: SavedAuditedQuoteSchema.optional(),
  tilt: SavedTiltSnapshotSchema.optional(),
});

function getStorage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function parseVpJobJson(raw: string | null): VoltPaybackJobState | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    const result = VoltPaybackJobSchema.safeParse(parsed);
    if (!result.success) return null;
    return result.data;
  } catch {
    return null;
  }
}

export function readVpJob(): VoltPaybackJobState | null {
  const storage = getStorage();
  if (!storage) return null;
  try {
    return parseVpJobJson(storage.getItem(VP_JOB_STORAGE_KEY));
  } catch {
    return null;
  }
}

export function writeVpJob(
  updater: (prev: VoltPaybackJobState | null) => VoltPaybackJobState | null,
): VoltPaybackJobState | null {
  const prev = readVpJob();
  const next = updater(prev);
  const storage = getStorage();
  if (!storage) return next;
  try {
    if (next === null) {
      storage.removeItem(VP_JOB_STORAGE_KEY);
      return null;
    }
    const validated = VoltPaybackJobSchema.safeParse(next);
    if (!validated.success) return prev;
    storage.setItem(VP_JOB_STORAGE_KEY, JSON.stringify(validated.data));
    return validated.data;
  } catch {
    return next;
  }
}

export function clearVpJob(): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.removeItem(VP_JOB_STORAGE_KEY);
  } catch {
    // Ignore storage errors in restricted contexts
  }
}

function nowIso(): string {
  return new Date().toISOString();
}

export function saveHomeState(
  stateCode: string,
  updatedFrom: HomeProfileSource,
): VoltPaybackJobState | null {
  const st = findStateByCodeOrName(stateCode);
  if (!st) return readVpJob();
  const ts = nowIso();
  return writeVpJob((prev) => ({
    ...(prev ?? { version: VP_JOB_VERSION, updatedAt: ts }),
    version: VP_JOB_VERSION,
    updatedAt: ts,
    homeProfile: {
      stateCode: st.code,
      updatedFrom,
      updatedAt: ts,
    },
  }));
}

export function saveSolarJobSnapshot(
  solarInput: SolarPaybackInput,
  solarSummary: Omit<SavedSolarSummary, "updatedAt">,
): VoltPaybackJobState | null {
  const st = findStateByCodeOrName(solarInput.stateCode);
  if (!st) return readVpJob();
  const ts = nowIso();
  return writeVpJob((prev) => ({
    ...(prev ?? { version: VP_JOB_VERSION, updatedAt: ts }),
    version: VP_JOB_VERSION,
    updatedAt: ts,
    homeProfile: {
      stateCode: st.code,
      updatedFrom: "solar",
      updatedAt: ts,
    },
    solarInput: { ...solarInput, stateCode: st.code },
    solarSummary: { ...solarSummary, stateCode: st.code, updatedAt: ts },
  }));
}

export function saveBatteryJobSnapshot(
  battery: Omit<SavedBatterySnapshot, "updatedAt">,
): VoltPaybackJobState | null {
  const st = findStateByCodeOrName(battery.stateCode);
  if (!st) return readVpJob();
  const ts = nowIso();
  return writeVpJob((prev) => ({
    ...(prev ?? { version: VP_JOB_VERSION, updatedAt: ts }),
    version: VP_JOB_VERSION,
    updatedAt: ts,
    homeProfile: {
      stateCode: st.code,
      updatedFrom: "battery",
      updatedAt: ts,
    },
    battery: { ...battery, stateCode: st.code, updatedAt: ts },
  }));
}

export function saveAuditedQuoteSnapshot(
  audit: SolarQuoteAuditResult,
): VoltPaybackJobState | null {
  const st = findStateByCodeOrName(audit.stateCode);
  if (!st) return readVpJob();
  const ts = nowIso();
  const record: SavedAuditedQuote = {
    stateCode: st.code,
    stateName: audit.stateName.slice(0, 60),
    verdict: audit.verdict,
    verdictHeadline: audit.verdictHeadline.slice(0, 180),
    summary: audit.summary.slice(0, 600),
    systemSizeKw: audit.extracted.systemSizeKw,
    quotedTotalUsd: audit.extracted.quotedTotalUsd,
    cashPriceUsd: audit.extracted.cashPriceUsd,
    pricePerWattUsd: audit.extracted.pricePerWattUsd,
    estimatedAnnualKwh: audit.extracted.estimatedAnnualKwh,
    loanAprPct: audit.extracted.loanAprPct,
    estimatedDealerFeePct: audit.extracted.estimatedDealerFeePct,
    estimatedDealerFeeUsd: audit.extracted.estimatedDealerFeeUsd,
    mentionsExpiredFederal25d: audit.extracted.mentionsExpiredFederal25d,
    redFlags: audit.redFlags.slice(0, 6).map((f) => f.slice(0, 320)),
    negotiationQuestions: audit.negotiationQuestions.slice(0, 6).map((q) => q.slice(0, 320)),
    updatedAt: ts,
  };
  return writeVpJob((prev) => ({
    ...(prev ?? { version: VP_JOB_VERSION, updatedAt: ts }),
    version: VP_JOB_VERSION,
    updatedAt: ts,
    auditedQuote: record,
  }));
}

/** Saves Tilt Angle studio inputs. Deliberately leaves homeProfile alone: browsing cities is not moving house. */
export function saveTiltJobSnapshot(tilt: SolarTiltState): VoltPaybackJobState | null {
  const ts = nowIso();
  const record: SavedTiltSnapshot = { ...tilt, updatedAt: ts };
  return writeVpJob((prev) => ({
    ...(prev ?? { version: VP_JOB_VERSION, updatedAt: ts }),
    version: VP_JOB_VERSION,
    updatedAt: ts,
    tilt: record,
  }));
}

/** Drops only the Tilt Angle studio snapshot, leaving any solar, battery, or quote-audit work intact. */
export function clearTiltJobSnapshot(): VoltPaybackJobState | null {
  return writeVpJob((prev) => {
    if (!prev) return null;
    const next = { ...prev };
    delete next.tilt;
    return next;
  });
}
