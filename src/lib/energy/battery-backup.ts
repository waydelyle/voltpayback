export type BackupScope = "critical-loads" | "whole-home";

export interface BackupLoadItem {
  id: string;
  label: string;
  category: "essential" | "comfort" | "heavy";
  runningWatts: number;
  surgeWatts: number;
  dailyHours: number;
  defaultCritical: boolean;
  defaultWholeHome: boolean;
}

export const DEFAULT_BACKUP_LOADS: readonly BackupLoadItem[] = [
  { id: "fridge", label: "Refrigerator / Freezer", category: "essential", runningWatts: 180, surgeWatts: 900, dailyHours: 10, defaultCritical: true, defaultWholeHome: true },
  { id: "wifi-lights", label: "Wi-Fi, Home Office & LED Lighting", category: "essential", runningWatts: 350, surgeWatts: 400, dailyHours: 14, defaultCritical: true, defaultWholeHome: true },
  { id: "furnace-blower", label: "Gas Furnace Blower / Boiler Controls", category: "essential", runningWatts: 550, surgeWatts: 1400, dailyHours: 6, defaultCritical: true, defaultWholeHome: true },
  { id: "sump-pump", label: "Sump Pump (1/2 HP)", category: "essential", runningWatts: 800, surgeWatts: 2200, dailyHours: 1.5, defaultCritical: true, defaultWholeHome: true },
  { id: "well-pump", label: "Deep Well Pump (1 HP, 240V)", category: "heavy", runningWatts: 1500, surgeWatts: 4200, dailyHours: 1.5, defaultCritical: false, defaultWholeHome: true },
  { id: "central-ac", label: "3-Ton Central AC / Heat Pump (w/ Soft Start)", category: "heavy", runningWatts: 3200, surgeWatts: 6800, dailyHours: 6, defaultCritical: false, defaultWholeHome: true },
  { id: "water-heater", label: "Electric / Hybrid Water Heater", category: "comfort", runningWatts: 900, surgeWatts: 1200, dailyHours: 4, defaultCritical: false, defaultWholeHome: true },
  { id: "microwave", label: "Microwave / Induction Cooktop", category: "comfort", runningWatts: 1500, surgeWatts: 1800, dailyHours: 1, defaultCritical: true, defaultWholeHome: true },
];

export interface BatterySizingInput {
  scope: BackupScope;
  selectedLoadIds: string[];
  autonomyDays: number;
  pairedSolarKw: number;
  wholeHomeDailyKwh?: number;
  usableDodPct: number;
  roundTripEfficiencyPct: number;
  touPeakCentsKwh: number;
  touOffPeakCentsKwh: number;
  installedCostPerKwhUsd: number;
  utilityBatteryRebateUsd: number;
}

export interface TouHourBar {
  hour: number;
  label: string;
  loadKw: number;
  batteryKw: number; // positive = discharging during peak, negative = charging off-peak/solar
  isPeak: boolean;
}

export interface BatterySizingResult {
  dailyEnergyKwh: number;
  wholeHomeDailyKwh: number;
  peakWindowLoadKwh: number;
  dailyArbitrageKwh: number;
  netDailyEnergyAfterSolarKwh: number;
  requiredUsableKwh: number;
  requiredNameplateKwh: number;
  recommendedUnitCount: number;
  recommendedNameplateKwh: number;
  continuousInverterKw: number;
  peakSurgeKw: number;
  estimatedInstalledCostUsd: number;
  netInstalledCostUsd: number;
  touEffectiveSpreadCents: number;
  touAnnualSavingsUsd: number;
  touPaybackYears: number | null;
  activeLoads: BackupLoadItem[];
  touHourlyProfile: TouHourBar[];
}

const STANDARD_UNIT_KWH = 13.5;

function clamp(v: number, min: number, max: number): number {
  return Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : min;
}

function roundTo(v: number, decimals = 1): number {
  const f = 10 ** decimals;
  return Math.round(v * f) / f;
}

export function calculateBatterySizing(input: BatterySizingInput): BatterySizingResult {
  const selectedSet = new Set(input.selectedLoadIds);
  const activeLoads = DEFAULT_BACKUP_LOADS.filter((l) => selectedSet.has(l.id));
  const autonomyDays = clamp(input.autonomyDays, 0.5, 5);
  const usableDod = clamp(input.usableDodPct, 70, 100) / 100;
  const rte = clamp(input.roundTripEfficiencyPct, 75, 98) / 100;
  const solarKw = clamp(input.pairedSolarKw, 0, 25);
  const costPerKwh = clamp(input.installedCostPerKwhUsd, 550, 2200);
  const rebate = clamp(input.utilityBatteryRebateUsd, 0, 25_000);

  // Daily backed-up kWh sum
  const dailyEnergyKwh = roundTo(
    activeLoads.reduce((sum, l) => sum + (l.runningWatts * l.dailyHours) / 1000, 0),
    2,
  );

  // Total daily household electricity usage (for realistic 4-9 PM TOU load shifting; cannot be less than backed-up loads).
  const defaultWholeHome = input.scope === "whole-home" ? 38 : 24;
  const wholeHomeDailyKwh = roundTo(
    clamp(input.wholeHomeDailyKwh ?? defaultWholeHome, Math.max(dailyEnergyKwh, 5), 160),
    1,
  );

  // Conservative winter cloudy-day solar recharge contribution (1.8 effective peak sun hours)
  const conservativeSolarRechargeKwh = solarKw > 0 ? solarKw * 1.8 * 0.85 : 0;
  // Minimum 1 overnight reserve (65% of 1 day) even when paired with solar
  const multiDayDrain = Math.max(
    dailyEnergyKwh * 0.65,
    dailyEnergyKwh * autonomyDays - conservativeSolarRechargeKwh * Math.max(0, autonomyDays - 0.5),
  );
  const netDailyEnergyAfterSolarKwh = roundTo(
    Math.max(0, dailyEnergyKwh - conservativeSolarRechargeKwh),
    2,
  );

  // Usable energy must deliver multiDayDrain after inverter discharge efficiency (~sqrt(rte))
  const dischargeEff = Math.sqrt(rte);
  const requiredUsableKwh = roundTo(multiDayDrain / dischargeEff, 1);
  const requiredNameplateKwh = roundTo(requiredUsableKwh / usableDod, 1);

  // Continuous inverter sizing (sum of running loads × 0.72 coincidence factor, min highest single load)
  const rawRunningW = activeLoads.reduce((s, l) => s + l.runningWatts, 0);
  const maxSingleRunningW = activeLoads.reduce((m, l) => Math.max(m, l.runningWatts), 0);
  const continuousW = Math.max(maxSingleRunningW, rawRunningW * 0.72);
  const continuousInverterKw = roundTo(continuousW / 1000, 1);

  // Peak surge kW: largest single motor/compressor surge + 50% of remaining running loads
  const largestSurgeItem = activeLoads.reduce<BackupLoadItem | null>(
    (best, item) => (!best || item.surgeWatts > best.surgeWatts ? item : best),
    null,
  );
  const otherRunningW = activeLoads
    .filter((l) => l.id !== largestSurgeItem?.id)
    .reduce((s, l) => s + l.runningWatts, 0);
  const peakSurgeKw = roundTo(((largestSurgeItem?.surgeWatts ?? 0) + otherRunningW * 0.5) / 1000, 1);

  // Standard 13.5 kWh LFP battery blocks (~10.5 kW continuous / ~16.0 kW LRA surge per unit)
  const unitsForEnergy = Math.max(1, Math.ceil(requiredNameplateKwh / STANDARD_UNIT_KWH));
  const unitsForPower = Math.max(1, Math.ceil(continuousInverterKw / 10.5), Math.ceil(peakSurgeKw / 16.0));
  const recommendedUnitCount = Math.max(unitsForEnergy, unitsForPower);
  const recommendedNameplateKwh = roundTo(recommendedUnitCount * STANDARD_UNIT_KWH, 1);

  const estimatedInstalledCostUsd = Math.round(recommendedNameplateKwh * costPerKwh);
  const netInstalledCostUsd = Math.max(0, estimatedInstalledCostUsd - Math.round(rebate));

  // TOU peak-shaving arbitrage math:
  // Charging 1 usable kWh off-peak costs (offPeakRate / RTE) due to round-trip conversion losses.
  // Daily arbitrage discharge is capped by BOTH usable battery reserve (85% of usable capacity)
  // AND actual household load during the 5-hour 4-9 PM peak window (35% of daily household kWh).
  const peakCents = clamp(input.touPeakCentsKwh, 5, 100);
  const offPeakCents = clamp(input.touOffPeakCentsKwh, 2, 80);
  const effectiveSpreadCents = roundTo(Math.max(0, peakCents - offPeakCents / rte), 2);
  const peakWindowLoadKwh = roundTo(wholeHomeDailyKwh * 0.35, 2);
  const maxBatteryShiftKwh = recommendedNameplateKwh * usableDod * 0.85;
  const dailyArbitrageKwh = roundTo(Math.min(maxBatteryShiftKwh, peakWindowLoadKwh), 2);
  const touAnnualSavingsUsd = Math.round((dailyArbitrageKwh * 330 * effectiveSpreadCents) / 100);
  const touPaybackYears =
    touAnnualSavingsUsd > 0 ? roundTo(netInstalledCostUsd / touAnnualSavingsUsd, 1) : null;

  // 24-hour TOU load-shift profile (Peak window: 4 PM - 9 PM / hours 16..20)
  // Normalized weights sum to 24.0: 5 peak hrs * 1.68 (35.0%) + 9 daytime hrs * 1.0 (37.5%) + 10 night hrs * 0.66 (27.5%).
  const peakDischargePerHr = roundTo(dailyArbitrageKwh / 5, 2);
  const chargePerHr = roundTo(-(dailyArbitrageKwh / rte / 6), 2);
  const baseLoad = wholeHomeDailyKwh / 24;
  const touHourlyProfile: TouHourBar[] = Array.from({ length: 24 }, (_, hour) => {
    const isPeak = hour >= 16 && hour <= 20;
    const isCharge = solarKw > 0 ? hour >= 10 && hour <= 15 : hour >= 0 && hour <= 5;
    const shape = isPeak ? 1.68 : hour >= 7 && hour <= 15 ? 1.0 : 0.66;
    const loadKw = roundTo(baseLoad * shape, 2);
    const batteryKw = isPeak ? Math.min(loadKw, peakDischargePerHr) : isCharge ? chargePerHr : 0;
    return {
      hour,
      label: hour === 0 ? "12a" : hour < 12 ? `${hour}a` : hour === 12 ? "12p" : `${hour - 12}p`,
      loadKw,
      batteryKw: roundTo(batteryKw, 2),
      isPeak,
    };
  });

  return {
    dailyEnergyKwh,
    wholeHomeDailyKwh,
    peakWindowLoadKwh,
    dailyArbitrageKwh,
    netDailyEnergyAfterSolarKwh,
    requiredUsableKwh,
    requiredNameplateKwh,
    recommendedUnitCount,
    recommendedNameplateKwh,
    continuousInverterKw,
    peakSurgeKw,
    estimatedInstalledCostUsd,
    netInstalledCostUsd,
    touEffectiveSpreadCents: effectiveSpreadCents,
    touAnnualSavingsUsd,
    touPaybackYears,
    activeLoads,
    touHourlyProfile,
  };
}
