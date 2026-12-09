import { findStateByCodeOrName } from "@/lib/energy/benchmarks";
import type { BackupScope } from "@/lib/energy/battery-backup";
import type { FinancingMode, RoofCondition, SolarPaybackInput, UsageInputMode } from "@/lib/energy/solar-payback";
import { SOLAR_TILT_LIMITS, TILT_LATITUDE_MAX, TILT_LATITUDE_MIN, type SolarTiltState } from "@/lib/energy/solar-tilt";
import type { QuoteVerdict, SolarQuoteAuditResult } from "@/lib/quote-audit";
import {
  VP_JOB_STORAGE_KEY,
  VP_JOB_VERSION,
  type HomeProfile,
  type HomeProfileSource,
  type SavedAuditedQuote,
  type SavedBatterySnapshot,
  type SavedSolarSummary,
  type SavedTiltSnapshot,
  type VoltPaybackJobState,
} from "./types";

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseStateCode(value: unknown): string | null {
  if (typeof value !== "string" || value.length !== 2) return null;
  const upper = value.toUpperCase();
  return findStateByCodeOrName(upper) !== null ? upper : null;
}

function parseBoundedString(value: unknown, maxLength: number): string | null {
  if (typeof value !== "string" || value.length > maxLength) return null;
  return value;
}

function parseBoundedNumber(value: unknown, min: number, max: number): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  if (value < min || value > max) return null;
  return value;
}

function parseFiniteNumber(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return value;
}

function parseNullableFiniteNumber(value: unknown): number | null | undefined {
  if (value === null) return null;
  if (typeof value === "number" && Number.isFinite(value)) return value;
  return undefined;
}

function parseEnum<T extends string>(value: unknown, allowed: readonly T[]): T | null {
  if (typeof value !== "string") return null;
  return (allowed as readonly string[]).includes(value) ? (value as T) : null;
}

function parseStringArray(value: unknown, maxItems: number, maxItemLen: number): string[] | null {
  if (!Array.isArray(value) || value.length > maxItems) return null;
  const out: string[] = [];
  for (const item of value) {
    if (typeof item !== "string" || item.length > maxItemLen) return null;
    out.push(item);
  }
  return out;
}

const HOME_SOURCES: readonly HomeProfileSource[] = ["solar", "battery", "ev", "heat-pump"];
const USAGE_MODES: readonly UsageInputMode[] = ["monthly-bill", "annual-kwh"];
const ROOF_CONDITIONS: readonly RoofCondition[] = ["optimal-south", "east-west", "partial-shade", "heavy-shade"];
const FINANCING_MODES: readonly FinancingMode[] = ["cash", "solar-loan", "tpo-lease"];
const BACKUP_SCOPES: readonly BackupScope[] = ["critical-loads", "whole-home"];
const QUOTE_VERDICTS: readonly QuoteVerdict[] = ["fair-benchmark", "negotiate-carefully", "high-markup-trap"];
const TILT_MOUNTS = ["roof", "ground"] as const;
const LENGTH_UNITS = ["m", "ft"] as const;

function parseHomeProfile(raw: unknown): HomeProfile | null {
  if (!isRecord(raw)) return null;
  const stateCode = parseStateCode(raw.stateCode);
  const updatedFrom = parseEnum(raw.updatedFrom, HOME_SOURCES);
  const updatedAt = parseBoundedString(raw.updatedAt, 40);
  if (!stateCode || !updatedFrom || updatedAt === null) return null;
  return { stateCode, updatedFrom, updatedAt };
}

function parseSolarInput(raw: unknown): SolarPaybackInput | null {
  if (!isRecord(raw)) return null;
  const stateCode = parseStateCode(raw.stateCode);
  const usageMode = parseEnum(raw.usageMode, USAGE_MODES);
  const monthlyElectricBillUsd = parseBoundedNumber(raw.monthlyElectricBillUsd, 35, 2500);
  const annualKwhOverride = parseBoundedNumber(raw.annualKwhOverride, 1500, 60_000);
  const roofCondition = parseEnum(raw.roofCondition, ROOF_CONDITIONS);
  const financingMode = parseEnum(raw.financingMode, FINANCING_MODES);
  const cashPricePerWatt = parseBoundedNumber(raw.cashPricePerWatt, 1.5, 8.0);
  const utilityRateCentsKwh = parseBoundedNumber(raw.utilityRateCentsKwh, 5, 80);
  const utilityInflationPct = parseBoundedNumber(raw.utilityInflationPct, 0, 12);
  const loanAprPct = parseBoundedNumber(raw.loanAprPct, 0, 20);
  const loanTermYears = parseBoundedNumber(raw.loanTermYears, 5, 25);
  const dealerFeePct = parseBoundedNumber(raw.dealerFeePct, 0, 45);
  const tpoAnnualEscalatorPct = parseBoundedNumber(raw.tpoAnnualEscalatorPct, 0, 6);
  const tpoInitialDiscountPct = parseBoundedNumber(raw.tpoInitialDiscountPct, 5, 35);
  const extraStateUtilityRebateUsd = parseBoundedNumber(raw.extraStateUtilityRebateUsd, 0, 40_000);
  if (
    !stateCode ||
    !usageMode ||
    monthlyElectricBillUsd === null ||
    annualKwhOverride === null ||
    !roofCondition ||
    !financingMode ||
    cashPricePerWatt === null ||
    utilityRateCentsKwh === null ||
    utilityInflationPct === null ||
    loanAprPct === null ||
    loanTermYears === null ||
    dealerFeePct === null ||
    tpoAnnualEscalatorPct === null ||
    tpoInitialDiscountPct === null ||
    extraStateUtilityRebateUsd === null ||
    typeof raw.includeLegacy25dCredit !== "boolean" ||
    typeof raw.pairedWithBatterySelfConsumption !== "boolean"
  ) {
    return null;
  }

  const result: SolarPaybackInput = {
    stateCode,
    usageMode,
    monthlyElectricBillUsd,
    annualKwhOverride,
    roofCondition,
    financingMode,
    cashPricePerWatt,
    utilityRateCentsKwh,
    utilityInflationPct,
    loanAprPct,
    loanTermYears,
    dealerFeePct,
    tpoAnnualEscalatorPct,
    tpoInitialDiscountPct,
    extraStateUtilityRebateUsd,
    includeLegacy25dCredit: raw.includeLegacy25dCredit,
    pairedWithBatterySelfConsumption: raw.pairedWithBatterySelfConsumption,
  };

  if (raw.batteryAddOnCostUsd !== undefined) {
    const v = parseBoundedNumber(raw.batteryAddOnCostUsd, 0, 45_000);
    if (v === null) return null;
    result.batteryAddOnCostUsd = v;
  }
  if (raw.batteryNameplateKwh !== undefined) {
    const v = parseBoundedNumber(raw.batteryNameplateKwh, 5, 81);
    if (v === null) return null;
    result.batteryNameplateKwh = v;
  }
  if (raw.systemSizeKwOverride !== undefined) {
    const v = parseBoundedNumber(raw.systemSizeKwOverride, 2.4, 28.0);
    if (v === null) return null;
    result.systemSizeKwOverride = v;
  }
  if (raw.plannedLoadKwh !== undefined) {
    const v = parseBoundedNumber(raw.plannedLoadKwh, 0, 30_000);
    if (v === null) return null;
    result.plannedLoadKwh = v;
  }
  if (raw.roofYieldFactorPct !== undefined) {
    const v = parseBoundedNumber(raw.roofYieldFactorPct, 40, 100);
    if (v === null) return null;
    result.roofYieldFactorPct = v;
  }

  return result;
}

function parseSavedSolarSummary(raw: unknown): SavedSolarSummary | null {
  if (!isRecord(raw)) return null;
  const stateCode = parseStateCode(raw.stateCode);
  const stateName = parseBoundedString(raw.stateName, 60);
  const recommendedSystemKw = parseBoundedNumber(raw.recommendedSystemKw, 0, 40);
  const annualUsageKwh = parseBoundedNumber(raw.annualUsageKwh, 0, 100_000);
  const wholeHomeDailyKwh = parseBoundedNumber(raw.wholeHomeDailyKwh, 1, 300);
  const utilityRateCentsKwh = parseBoundedNumber(raw.utilityRateCentsKwh, 1, 100);
  const netMeteringTier = parseBoundedString(raw.netMeteringTier, 40);
  const paybackYears =
    raw.paybackYears === null ? null : parseBoundedNumber(raw.paybackYears, 0, 50);
  const netSavings25YrUsd = parseFiniteNumber(raw.netSavings25YrUsd);
  const updatedAt = parseBoundedString(raw.updatedAt, 40);
  if (
    !stateCode ||
    stateName === null ||
    recommendedSystemKw === null ||
    annualUsageKwh === null ||
    wholeHomeDailyKwh === null ||
    utilityRateCentsKwh === null ||
    netMeteringTier === null ||
    (raw.paybackYears !== null && paybackYears === null) ||
    netSavings25YrUsd === null ||
    updatedAt === null
  ) {
    return null;
  }
  return {
    stateCode,
    stateName,
    recommendedSystemKw,
    annualUsageKwh,
    wholeHomeDailyKwh,
    utilityRateCentsKwh,
    netMeteringTier,
    paybackYears,
    netSavings25YrUsd,
    updatedAt,
  };
}

function parseSavedBatterySnapshot(raw: unknown): SavedBatterySnapshot | null {
  if (!isRecord(raw)) return null;
  const stateCode = parseStateCode(raw.stateCode);
  const scope = parseEnum(raw.scope, BACKUP_SCOPES);
  const selectedLoadIds = parseStringArray(raw.selectedLoadIds, 20, 40);
  const autonomyDays = parseBoundedNumber(raw.autonomyDays, 0.5, 5);
  const pairedSolarKw = parseBoundedNumber(raw.pairedSolarKw, 0, 25);
  const wholeHomeDailyKwh = parseBoundedNumber(raw.wholeHomeDailyKwh, 5, 160);
  const recommendedUnitCount = parseBoundedNumber(raw.recommendedUnitCount, 0, 10);
  const recommendedNameplateKwh = parseBoundedNumber(raw.recommendedNameplateKwh, 0, 150);
  const continuousInverterKw = parseBoundedNumber(raw.continuousInverterKw, 0, 60);
  const peakSurgeKw = parseBoundedNumber(raw.peakSurgeKw, 0, 100);
  const estimatedInstalledCostUsd = parseBoundedNumber(raw.estimatedInstalledCostUsd, 0, 250_000);
  const netInstalledCostUsd = parseBoundedNumber(raw.netInstalledCostUsd, 0, 250_000);
  const touAnnualSavingsUsd = parseBoundedNumber(raw.touAnnualSavingsUsd, 0, 50_000);
  const touPeakCentsKwh = parseBoundedNumber(raw.touPeakCentsKwh, 2, 120);
  const touOffPeakCentsKwh = parseBoundedNumber(raw.touOffPeakCentsKwh, 1, 100);
  const touPaybackYears =
    raw.touPaybackYears === null ? null : parseBoundedNumber(raw.touPaybackYears, 0, 100);
  const updatedAt = parseBoundedString(raw.updatedAt, 40);
  if (
    !stateCode ||
    !scope ||
    !selectedLoadIds ||
    autonomyDays === null ||
    pairedSolarKw === null ||
    wholeHomeDailyKwh === null ||
    recommendedUnitCount === null ||
    recommendedNameplateKwh === null ||
    continuousInverterKw === null ||
    peakSurgeKw === null ||
    estimatedInstalledCostUsd === null ||
    netInstalledCostUsd === null ||
    touAnnualSavingsUsd === null ||
    touPeakCentsKwh === null ||
    touOffPeakCentsKwh === null ||
    (raw.touPaybackYears !== null && touPaybackYears === null) ||
    updatedAt === null
  ) {
    return null;
  }
  return {
    stateCode,
    scope,
    selectedLoadIds,
    autonomyDays,
    pairedSolarKw,
    wholeHomeDailyKwh,
    recommendedUnitCount,
    recommendedNameplateKwh,
    continuousInverterKw,
    peakSurgeKw,
    estimatedInstalledCostUsd,
    netInstalledCostUsd,
    touAnnualSavingsUsd,
    touPeakCentsKwh,
    touOffPeakCentsKwh,
    touPaybackYears,
    updatedAt,
  };
}

function parseSavedAuditedQuote(raw: unknown): SavedAuditedQuote | null {
  if (!isRecord(raw)) return null;
  const stateCode = parseStateCode(raw.stateCode);
  const stateName = parseBoundedString(raw.stateName, 60);
  const verdict = parseEnum(raw.verdict, QUOTE_VERDICTS);
  const verdictHeadline = parseBoundedString(raw.verdictHeadline, 180);
  const summary = parseBoundedString(raw.summary, 600);
  const systemSizeKw = parseNullableFiniteNumber(raw.systemSizeKw);
  const quotedTotalUsd = parseNullableFiniteNumber(raw.quotedTotalUsd);
  const cashPriceUsd = parseNullableFiniteNumber(raw.cashPriceUsd);
  const pricePerWattUsd = parseNullableFiniteNumber(raw.pricePerWattUsd);
  const estimatedAnnualKwh = parseNullableFiniteNumber(raw.estimatedAnnualKwh);
  const loanAprPct = parseNullableFiniteNumber(raw.loanAprPct);
  const estimatedDealerFeePct = parseNullableFiniteNumber(raw.estimatedDealerFeePct);
  const estimatedDealerFeeUsd = parseNullableFiniteNumber(raw.estimatedDealerFeeUsd);
  const redFlags = parseStringArray(raw.redFlags, 6, 320);
  const negotiationQuestions = parseStringArray(raw.negotiationQuestions, 6, 320);
  const updatedAt = parseBoundedString(raw.updatedAt, 40);
  if (
    !stateCode ||
    stateName === null ||
    !verdict ||
    verdictHeadline === null ||
    summary === null ||
    systemSizeKw === undefined ||
    quotedTotalUsd === undefined ||
    cashPriceUsd === undefined ||
    pricePerWattUsd === undefined ||
    estimatedAnnualKwh === undefined ||
    loanAprPct === undefined ||
    estimatedDealerFeePct === undefined ||
    estimatedDealerFeeUsd === undefined ||
    typeof raw.mentionsExpiredFederal25d !== "boolean" ||
    !redFlags ||
    !negotiationQuestions ||
    updatedAt === null
  ) {
    return null;
  }
  return {
    stateCode,
    stateName,
    verdict,
    verdictHeadline,
    summary,
    systemSizeKw,
    quotedTotalUsd,
    cashPriceUsd,
    pricePerWattUsd,
    estimatedAnnualKwh,
    loanAprPct,
    estimatedDealerFeePct,
    estimatedDealerFeeUsd,
    mentionsExpiredFederal25d: raw.mentionsExpiredFederal25d,
    redFlags,
    negotiationQuestions,
    updatedAt,
  };
}

function parseSavedTiltSnapshot(raw: unknown): SavedTiltSnapshot | null {
  if (!isRecord(raw)) return null;
  const cityId = raw.cityId === null ? null : parseBoundedString(raw.cityId, 40);
  const latitudeDeg = parseBoundedNumber(raw.latitudeDeg, TILT_LATITUDE_MIN, TILT_LATITUDE_MAX);
  const mount = parseEnum(raw.mount, TILT_MOUNTS);
  const roofPitchDeg = parseBoundedNumber(
    raw.roofPitchDeg,
    SOLAR_TILT_LIMITS.roofPitchDeg.min,
    SOLAR_TILT_LIMITS.roofPitchDeg.max,
  );
  const azimuthDeg = parseBoundedNumber(raw.azimuthDeg, 0, 360);
  const systemSizeKw = parseBoundedNumber(
    raw.systemSizeKw,
    SOLAR_TILT_LIMITS.systemSizeKw.min,
    SOLAR_TILT_LIMITS.systemSizeKw.max,
  );
  const electricityRateCentsKwh = parseBoundedNumber(
    raw.electricityRateCentsKwh,
    SOLAR_TILT_LIMITS.electricityRateCentsKwh.min,
    SOLAR_TILT_LIMITS.electricityRateCentsKwh.max,
  );
  const peakSunHours = parseBoundedNumber(
    raw.peakSunHours,
    SOLAR_TILT_LIMITS.peakSunHours.min,
    SOLAR_TILT_LIMITS.peakSunHours.max,
  );
  const panelLengthM = parseBoundedNumber(
    raw.panelLengthM,
    SOLAR_TILT_LIMITS.panelLengthM.min,
    SOLAR_TILT_LIMITS.panelLengthM.max,
  );
  const lengthUnit = parseEnum(raw.lengthUnit, LENGTH_UNITS);
  const rowTiltDeg =
    raw.rowTiltDeg === null
      ? null
      : parseBoundedNumber(raw.rowTiltDeg, SOLAR_TILT_LIMITS.rowTiltDeg.min, SOLAR_TILT_LIMITS.rowTiltDeg.max);
  const updatedAt = parseBoundedString(raw.updatedAt, 40);
  if (
    (raw.cityId !== null && cityId === null) ||
    latitudeDeg === null ||
    !mount ||
    roofPitchDeg === null ||
    azimuthDeg === null ||
    systemSizeKw === null ||
    electricityRateCentsKwh === null ||
    peakSunHours === null ||
    panelLengthM === null ||
    !lengthUnit ||
    (raw.rowTiltDeg !== null && rowTiltDeg === null) ||
    updatedAt === null
  ) {
    return null;
  }
  return {
    cityId,
    latitudeDeg,
    mount,
    roofPitchDeg,
    azimuthDeg,
    systemSizeKw,
    electricityRateCentsKwh,
    peakSunHours,
    panelLengthM,
    lengthUnit,
    rowTiltDeg,
    updatedAt,
  };
}

function validateVpJob(raw: unknown): VoltPaybackJobState | null {
  if (!isRecord(raw)) return null;
  if (raw.version !== VP_JOB_VERSION) return null;
  const updatedAt = parseBoundedString(raw.updatedAt, 40);
  if (updatedAt === null) return null;

  const job: VoltPaybackJobState = {
    version: VP_JOB_VERSION,
    updatedAt,
  };

  if (raw.homeProfile !== undefined) {
    const parsed = parseHomeProfile(raw.homeProfile);
    if (!parsed) return null;
    job.homeProfile = parsed;
  }
  if (raw.solarInput !== undefined) {
    const parsed = parseSolarInput(raw.solarInput);
    if (!parsed) return null;
    job.solarInput = parsed;
  }
  if (raw.solarSummary !== undefined) {
    const parsed = parseSavedSolarSummary(raw.solarSummary);
    if (!parsed) return null;
    job.solarSummary = parsed;
  }
  if (raw.battery !== undefined) {
    const parsed = parseSavedBatterySnapshot(raw.battery);
    if (!parsed) return null;
    job.battery = parsed;
  }
  if (raw.auditedQuote !== undefined) {
    const parsed = parseSavedAuditedQuote(raw.auditedQuote);
    if (!parsed) return null;
    job.auditedQuote = parsed;
  }
  if (raw.tilt !== undefined) {
    const parsed = parseSavedTiltSnapshot(raw.tilt);
    if (!parsed) return null;
    job.tilt = parsed;
  }

  return job;
}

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
    return validateVpJob(parsed);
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
    const validated = validateVpJob(next);
    if (!validated) return prev;
    storage.setItem(VP_JOB_STORAGE_KEY, JSON.stringify(validated));
    return validated;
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
