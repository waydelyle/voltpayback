export type BatteryChemistryId = "lifepo4" | "agm" | "flooded" | "nmc";

export type CapacityInputUnit = "ah" | "wh";
export type LoadMode = "dc" | "ac-inverter";
export type DcInputUnit = "watts" | "amps";
export type DevicePowerType = "dc" | "ac";

export interface BatteryChemistrySpec {
  id: BatteryChemistryId;
  name: string;
  shortName: string;
  defaultDodPct: number;
  recommendedDodRange: string;
  peukertExponent: number;
  ratedHours: number;
  maxRecommendedCRate: number;
  cycleLifeNote: string;
  nominalCellNote: string;
}

export const BATTERY_CHEMISTRIES: Record<BatteryChemistryId, BatteryChemistrySpec> = {
  lifepo4: {
    id: "lifepo4",
    name: "LiFePO4 (Lithium Iron Phosphate)",
    shortName: "LiFePO4",
    defaultDodPct: 85,
    recommendedDodRange: "80–90%",
    peukertExponent: 1.03,
    ratedHours: 20,
    maxRecommendedCRate: 1.0,
    cycleLifeNote: "3,000–5,000+ cycles @ 80% DoD",
    nominalCellNote: "Flat discharge curve (~12.8V nominal per 4S pack)",
  },
  agm: {
    id: "agm",
    name: "AGM (Absorbent Glass Mat)",
    shortName: "AGM",
    defaultDodPct: 50,
    recommendedDodRange: "50% max",
    peukertExponent: 1.15,
    ratedHours: 20,
    maxRecommendedCRate: 0.25,
    cycleLifeNote: "400–600 cycles @ 50% DoD",
    nominalCellNote: "Sealed lead-acid; moderate Peukert drop under high loads",
  },
  flooded: {
    id: "flooded",
    name: "Flooded Lead-Acid (FLA)",
    shortName: "Flooded LA",
    defaultDodPct: 50,
    recommendedDodRange: "50% max",
    peukertExponent: 1.2,
    ratedHours: 20,
    maxRecommendedCRate: 0.2,
    cycleLifeNote: "500–800 cycles @ 50% DoD",
    nominalCellNote: "Steep Peukert loss above C/5; requires periodic watering",
  },
  nmc: {
    id: "nmc",
    name: "Lithium-Ion NMC",
    shortName: "Li-ion NMC",
    defaultDodPct: 80,
    recommendedDodRange: "80%",
    peukertExponent: 1.05,
    ratedHours: 20,
    maxRecommendedCRate: 1.0,
    cycleLifeNote: "1,000–2,000 cycles @ 80% DoD",
    nominalCellNote: "High energy density; common in portable power stations",
  },
};

export const BATTERY_CHEMISTRY_LIST: BatteryChemistrySpec[] = [
  BATTERY_CHEMISTRIES.lifepo4,
  BATTERY_CHEMISTRIES.agm,
  BATTERY_CHEMISTRIES.flooded,
  BATTERY_CHEMISTRIES.nmc,
];

export const STANDARD_SYSTEM_VOLTAGES = [12, 24, 36, 48] as const;

export interface DeviceLoadPreset {
  id: string;
  label: string;
  watts: number;
  powerType: DevicePowerType;
  dutyCyclePct: number;
  note: string;
}

export const DEVICE_LOAD_PRESETS: DeviceLoadPreset[] = [
  {
    id: "cpap",
    label: "CPAP machine",
    watts: 45,
    powerType: "dc",
    dutyCyclePct: 100,
    note: "12V DC adapter, humidifier off (~70W with heated tube)",
  },
  {
    id: "rv-fridge",
    label: "12V RV fridge",
    watts: 50,
    powerType: "dc",
    dutyCyclePct: 35,
    note: "Compressor draws ~50W running, ~35% average duty cycle",
  },
  {
    id: "starlink-mini",
    label: "Starlink Mini",
    watts: 30,
    powerType: "dc",
    dutyCyclePct: 100,
    note: "25–40W continuous DC satellite dish + built-in Wi-Fi",
  },
  {
    id: "trolling-motor",
    label: "Trolling motor",
    watts: 360,
    powerType: "dc",
    dutyCyclePct: 100,
    note: "~30A @ 12V medium thrust (55 lb full thrust ~600W)",
  },
  {
    id: "laptop-router",
    label: "Laptop / Wi-Fi router",
    watts: 55,
    powerType: "ac",
    dutyCyclePct: 100,
    note: "45W laptop charger + 10W home router on AC inverter",
  },
  {
    id: "sump-pump",
    label: "Sump pump",
    watts: 600,
    powerType: "ac",
    dutyCyclePct: 20,
    note: "1/3–1/2 HP AC pump (~600W running, intermittent 20% duty)",
  },
  {
    id: "led-lights",
    label: "LED lights",
    watts: 18,
    powerType: "dc",
    dutyCyclePct: 100,
    note: "4–6 RV / cabin 12V LED strips or puck fixtures",
  },
];

export interface ActiveLoadDevice {
  id: string;
  label: string;
  watts: number;
  qty: number;
  powerType: DevicePowerType;
  dutyCyclePct: number;
}

export interface ScenarioBundle {
  id: string;
  label: string;
  description: string;
  deviceIds: string[];
}

export const SCENARIO_BUNDLES: ScenarioBundle[] = [
  {
    id: "rv-camp",
    label: "Overnight RV Camp",
    description: "12V RV fridge + Starlink Mini + LED lights",
    deviceIds: ["rv-fridge", "starlink-mini", "led-lights"],
  },
  {
    id: "cpap-outage",
    label: "CPAP + Comms Outage",
    description: "CPAP machine + Laptop / Wi-Fi router + LED lights",
    deviceIds: ["cpap", "laptop-router", "led-lights"],
  },
  {
    id: "trolling",
    label: "Trolling Motor Run",
    description: "Medium-thrust 12V/24V trolling motor",
    deviceIds: ["trolling-motor"],
  },
  {
    id: "storm-sump",
    label: "Storm Sump & Wi-Fi",
    description: "Intermittent AC sump pump + Laptop / Wi-Fi router",
    deviceIds: ["sump-pump", "laptop-router"],
  },
];

export interface BankConfiguration {
  enabled: boolean;
  unitVoltage: number;
  unitAh: number;
  seriesCount: number;
  parallelCount: number;
}

export interface BatteryRuntimeInput {
  chemistry: BatteryChemistryId;
  /** Depth of discharge percentage (10..100). Defaults to chemistry preset. */
  dodPct?: number;
  /** Peukert exponent (1.00..1.40). Defaults to chemistry preset. */
  peukertExponent?: number;
  /** Rated capacity hour basis H (typically 20 for C20). */
  ratedHours?: number;
  /** System DC bus voltage (3..120V). Ignored if bankConfig.enabled is true. */
  systemVoltage: number;
  /** Whether primary capacity input is specified in Ah or Wh. */
  capacityUnit: CapacityInputUnit;
  /** Nominal capacity in Ah (used when capacityUnit === "ah" and bankConfig disabled). */
  capacityAh: number;
  /** Nominal energy in Wh (used when capacityUnit === "wh" and bankConfig disabled). */
  capacityWh: number;
  /** Optional series/parallel bank configuration helper. */
  bankConfig?: BankConfiguration;
  /** Primary single-load mode when activeDevices is empty. */
  loadMode: LoadMode;
  /** Whether DC single-load input is in watts or amps. */
  dcInputUnit: DcInputUnit;
  /** Direct DC load in watts (used when loadMode === "dc" and dcInputUnit === "watts"). */
  dcLoadWatts: number;
  /** Direct DC load in amps (used when loadMode === "dc" and dcInputUnit === "amps"). */
  dcLoadAmps: number;
  /** AC inverter load in watts (used when loadMode === "ac-inverter"). */
  acLoadWatts: number;
  /** Inverter conversion efficiency percentage (85..95). */
  inverterEfficiencyPct: number;
  /** Inverter no-load standby / idle power draw in watts (0..100). */
  inverterIdleWatts: number;
  /** When non-empty, overrides single-load input with itemized DC + AC devices. */
  activeDevices?: ActiveLoadDevice[];
}

export interface RuntimeCurvePoint {
  loadWatts: number;
  batteryDcWatts: number;
  dcAmps: number;
  cRate: number;
  peukertRuntimeHours: number;
  linearRuntimeHours: number;
  effectiveUsableAh: number;
}

export interface ChemistryComparisonRow {
  chemistry: BatteryChemistryId;
  shortName: string;
  dodPct: number;
  peukertExponent: number;
  effectiveUsableAh: number;
  effectiveUsableWh: number;
  peukertLossPct: number;
  runtimeHours: number;
  runtimeFormatted: string;
}

export interface BatteryRuntimeResult {
  chemistry: BatteryChemistrySpec;
  effectiveVoltage: number;
  dodPct: number;
  peukertExponent: number;
  ratedHours: number;
  totalBatteryCount: number;
  seriesCount: number;
  parallelCount: number;
  nominalAh: number;
  nominalWh: number;
  nominalUsableAh: number;
  nominalUsableWh: number;
  peukertFactor: number;
  peukertEffectiveFullAh: number;
  peukertEffectiveFullWh: number;
  peukertUsableAh: number;
  peukertUsableWh: number;
  peukertCapacityLossAh: number;
  peukertCapacityLossPct: number;
  usesMultiDevice: boolean;
  inverterActive: boolean;
  inverterEfficiencyPct: number;
  inverterIdleWattsApplied: number;
  directDcLoadWatts: number;
  acLoadWatts: number;
  inverterConversionLossWatts: number;
  totalBatteryDcWatts: number;
  totalBatteryDcAmps: number;
  peakSimultaneousDcWatts: number;
  peakSimultaneousDcAmps: number;
  cRate: number;
  peakCRate: number;
  cRateLabel: string;
  cRateStatus: "optimal" | "moderate" | "high";
  runtimeHours: number;
  linearRuntimeHours: number;
  runtimeWholeHours: number;
  runtimeWholeMinutes: number;
  runtimeFormatted: string;
  linearRuntimeFormatted: string;
  runtimeDays: number;
  curvePoints: RuntimeCurvePoint[];
  chemistryComparison: ChemistryComparisonRow[];
}

export interface CommonBatteryReferenceRow {
  loadWatts: number;
  loadType: LoadMode;
  exampleLabel: string;
  ah100Lifepo4: string;
  ah100Agm: string;
  ah100Flooded: string;
  ah200Lifepo4: string;
  ah200Agm: string;
  ah200Flooded: string;
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function roundTo(value: number, digits = 2): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

export function computeBankConfiguration(config: {
  unitVoltage: number;
  unitAh: number;
  seriesCount: number;
  parallelCount: number;
}): {
  bankVoltage: number;
  bankAh: number;
  bankWh: number;
  seriesCount: number;
  parallelCount: number;
  totalBatteries: number;
} {
  const unitV = clamp(config.unitVoltage, 3, 60);
  const unitAh = clamp(config.unitAh, 1, 2000);
  const series = Math.round(clamp(config.seriesCount, 1, 8));
  const parallel = Math.round(clamp(config.parallelCount, 1, 16));
  const bankVoltage = roundTo(unitV * series, 2);
  const bankAh = roundTo(unitAh * parallel, 2);
  const bankWh = roundTo(bankVoltage * bankAh, 1);
  return {
    bankVoltage,
    bankAh,
    bankWh,
    seriesCount: series,
    parallelCount: parallel,
    totalBatteries: series * parallel,
  };
}

export function formatRuntime(hours: number): string {
  if (!Number.isFinite(hours) || hours <= 0) return "0h 00m";
  const totalMinutes = Math.round(hours * 60);
  if (totalMinutes < 1) return "< 1m";
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  if (h === 0) return `${m}m`;
  return `${h.toLocaleString("en-US")}h ${String(m).padStart(2, "0")}m`;
}

export function formatCRate(cRate: number): string {
  if (!Number.isFinite(cRate) || cRate <= 0) return "0.00C";
  const cStr = cRate >= 0.1 ? `${cRate.toFixed(2)}C` : `${cRate.toFixed(3)}C`;
  if (cRate >= 1) return cStr;
  const inv = 1 / cRate;
  const invLabel = inv >= 100 ? `C/${Math.round(inv)}` : `C/${inv.toFixed(1)}`;
  return `${cStr} (${invLabel})`;
}

/**
 * Computes Peukert derating factor relative to the battery's rated hour basis H (default C20).
 * Capped at 1.0 for currents at or below I_ref = C_nom / H so the model never invents
 * energy above nominal nameplate capacity during ultra-slow trickle discharges.
 */
export function computePeukertFactor(
  nominalAh: number,
  dischargeAmps: number,
  peukertExponent: number,
  ratedHours = 20,
): number {
  if (nominalAh <= 0 || dischargeAmps <= 0) return 1;
  const k = clamp(peukertExponent, 1.0, 1.5);
  const h = clamp(ratedHours, 1, 100);
  const referenceAmps = nominalAh / h;
  if (dischargeAmps <= referenceAmps || k === 1) return 1;
  return Math.pow(referenceAmps / dischargeAmps, k - 1);
}

function evaluateCoreRuntime(params: {
  nominalAh: number;
  voltage: number;
  dodPct: number;
  peukertExponent: number;
  ratedHours: number;
  totalDcWatts: number;
}) {
  const dod = clamp(params.dodPct, 10, 100) / 100;
  const nominalWh = params.nominalAh * params.voltage;
  const nominalUsableAh = params.nominalAh * dod;
  const nominalUsableWh = nominalWh * dod;
  const dcAmps = params.totalDcWatts > 0 ? params.totalDcWatts / params.voltage : 0;

  const peukertFactor = computePeukertFactor(
    params.nominalAh,
    dcAmps,
    params.peukertExponent,
    params.ratedHours,
  );
  const peukertEffectiveFullAh = params.nominalAh * peukertFactor;
  const peukertEffectiveFullWh = peukertEffectiveFullAh * params.voltage;
  const peukertUsableAh = peukertEffectiveFullAh * dod;
  const peukertUsableWh = peukertEffectiveFullWh * dod;
  const peukertCapacityLossAh = Math.max(0, params.nominalAh - peukertEffectiveFullAh);
  const peukertCapacityLossPct = (1 - peukertFactor) * 100;

  const runtimeHours = dcAmps > 0 ? peukertUsableAh / dcAmps : 0;
  const linearRuntimeHours = dcAmps > 0 ? nominalUsableAh / dcAmps : 0;

  return {
    nominalWh,
    nominalUsableAh,
    nominalUsableWh,
    dcAmps,
    peukertFactor,
    peukertEffectiveFullAh,
    peukertEffectiveFullWh,
    peukertUsableAh,
    peukertUsableWh,
    peukertCapacityLossAh,
    peukertCapacityLossPct,
    runtimeHours,
    linearRuntimeHours,
  };
}

export function calculateBatteryRuntime(input: BatteryRuntimeInput): BatteryRuntimeResult {
  const chemistry = BATTERY_CHEMISTRIES[input.chemistry] ?? BATTERY_CHEMISTRIES.lifepo4;
  const dodPct = roundTo(clamp(input.dodPct ?? chemistry.defaultDodPct, 10, 100), 1);
  const peukertExponent = roundTo(clamp(input.peukertExponent ?? chemistry.peukertExponent, 1.0, 1.4), 2);
  const ratedHours = Math.round(clamp(input.ratedHours ?? chemistry.ratedHours, 1, 100));

  let effectiveVoltage: number;
  let nominalAh: number;
  let seriesCount = 1;
  let parallelCount = 1;
  let totalBatteryCount = 1;

  if (input.bankConfig?.enabled) {
    const bank = computeBankConfiguration(input.bankConfig);
    effectiveVoltage = bank.bankVoltage;
    nominalAh = bank.bankAh;
    seriesCount = Math.round(clamp(input.bankConfig.seriesCount, 1, 8));
    parallelCount = Math.round(clamp(input.bankConfig.parallelCount, 1, 16));
    totalBatteryCount = bank.totalBatteries;
  } else {
    effectiveVoltage = roundTo(clamp(input.systemVoltage, 3, 120), 2);
    if (input.capacityUnit === "wh") {
      const wh = clamp(input.capacityWh, 10, 200_000);
      nominalAh = roundTo(wh / effectiveVoltage, 2);
    } else {
      nominalAh = roundTo(clamp(input.capacityAh, 1, 10_000), 2);
    }
  }

  const inverterEfficiencyPct = roundTo(clamp(input.inverterEfficiencyPct, 85, 95), 1);
  const inverterEff = inverterEfficiencyPct / 100;
  const inverterIdleWatts = roundTo(clamp(input.inverterIdleWatts, 0, 100), 1);

  const devices = (input.activeDevices ?? []).filter((d) => d.qty > 0 && d.watts > 0);
  const usesMultiDevice = devices.length > 0;

  let directDcLoadWatts = 0;
  let acLoadWatts = 0;
  let peakDirectDcWatts = 0;
  let peakAcWatts = 0;
  let inverterActive = false;

  if (usesMultiDevice) {
    for (const dev of devices) {
      const watts = clamp(dev.watts, 0, 25_000);
      const qty = Math.round(clamp(dev.qty, 1, 50));
      const duty = clamp(dev.dutyCyclePct, 1, 100) / 100;
      const peakW = watts * qty;
      const avgW = peakW * duty;
      if (dev.powerType === "ac") {
        acLoadWatts += avgW;
        peakAcWatts += peakW;
      } else {
        directDcLoadWatts += avgW;
        peakDirectDcWatts += peakW;
      }
    }
    inverterActive = acLoadWatts > 0;
  } else if (input.loadMode === "ac-inverter") {
    inverterActive = true;
    acLoadWatts = clamp(input.acLoadWatts, 0, 25_000);
    peakAcWatts = acLoadWatts;
  } else {
    inverterActive = false;
    if (input.dcInputUnit === "amps") {
      const amps = clamp(input.dcLoadAmps, 0, 1_500);
      directDcLoadWatts = amps * effectiveVoltage;
    } else {
      directDcLoadWatts = clamp(input.dcLoadWatts, 0, 25_000);
    }
    peakDirectDcWatts = directDcLoadWatts;
  }

  const inverterIdleWattsApplied = inverterActive ? inverterIdleWatts : 0;
  const inverterConversionLossWatts = inverterActive ? acLoadWatts * (1 / inverterEff - 1) : 0;
  const totalBatteryDcWatts =
    directDcLoadWatts + acLoadWatts + inverterConversionLossWatts + inverterIdleWattsApplied;
  const peakSimultaneousDcWatts =
    peakDirectDcWatts +
    (inverterActive ? peakAcWatts / inverterEff + inverterIdleWattsApplied : 0);

  const core = evaluateCoreRuntime({
    nominalAh,
    voltage: effectiveVoltage,
    dodPct,
    peukertExponent,
    ratedHours,
    totalDcWatts: totalBatteryDcWatts,
  });

  const peakSimultaneousDcAmps =
    effectiveVoltage > 0 ? peakSimultaneousDcWatts / effectiveVoltage : 0;
  const cRate = nominalAh > 0 ? core.dcAmps / nominalAh : 0;
  const peakCRate = nominalAh > 0 ? peakSimultaneousDcAmps / nominalAh : 0;
  const cRateStatus: "optimal" | "moderate" | "high" =
    cRate > chemistry.maxRecommendedCRate
      ? "high"
      : cRate > chemistry.maxRecommendedCRate * 0.65
        ? "moderate"
        : "optimal";

  const totalMinutes = Math.max(0, Math.round(core.runtimeHours * 60));
  const runtimeWholeHours = Math.floor(totalMinutes / 60);
  const runtimeWholeMinutes = totalMinutes % 60;

  // Build runtime-vs-load curve across a clean sweep of useful load watts
  const currentUsefulLoadW = directDcLoadWatts + acLoadWatts;
  const rawMaxW = Math.max(
    100,
    currentUsefulLoadW * 2.2,
    core.nominalWh * (chemistry.maxRecommendedCRate >= 0.5 ? 0.65 : 0.4),
  );
  const niceCeilings = [100, 200, 300, 500, 750, 1000, 1500, 2000, 3000, 5000, 7500, 10000, 15000];
  const curveMaxW = niceCeilings.find((c) => c >= rawMaxW) ?? Math.ceil(rawMaxW / 1000) * 1000;
  const curveMinW = Math.max(10, Math.round(curveMaxW * 0.04));
  const steps = 20;

  const curvePoints: RuntimeCurvePoint[] = [];
  for (let i = 0; i <= steps; i++) {
    const frac = i / steps;
    // Slight nonlinear spacing so low-watt steep part of 1/x curve is smooth
    const loadWatts = roundTo(curveMinW + (curveMaxW - curveMinW) * Math.pow(frac, 1.35), 1);
    const batteryDcWatts = inverterActive
      ? loadWatts / inverterEff + inverterIdleWattsApplied
      : loadWatts;
    const pt = evaluateCoreRuntime({
      nominalAh,
      voltage: effectiveVoltage,
      dodPct,
      peukertExponent,
      ratedHours,
      totalDcWatts: batteryDcWatts,
    });
    curvePoints.push({
      loadWatts,
      batteryDcWatts: roundTo(batteryDcWatts, 1),
      dcAmps: roundTo(pt.dcAmps, 2),
      cRate: roundTo(nominalAh > 0 ? pt.dcAmps / nominalAh : 0, 3),
      peukertRuntimeHours: roundTo(pt.runtimeHours, 2),
      linearRuntimeHours: roundTo(pt.linearRuntimeHours, 2),
      effectiveUsableAh: roundTo(pt.peukertUsableAh, 1),
    });
  }

  // Head-to-head chemistry comparison on the user's exact bank & load
  const chemistryComparison: ChemistryComparisonRow[] = BATTERY_CHEMISTRY_LIST.map((spec) => {
    const cmpDod = spec.id === chemistry.id ? dodPct : spec.defaultDodPct;
    const cmpK = spec.id === chemistry.id ? peukertExponent : spec.peukertExponent;
    const cmp = evaluateCoreRuntime({
      nominalAh,
      voltage: effectiveVoltage,
      dodPct: cmpDod,
      peukertExponent: cmpK,
      ratedHours,
      totalDcWatts: totalBatteryDcWatts,
    });
    return {
      chemistry: spec.id,
      shortName: spec.shortName,
      dodPct: cmpDod,
      peukertExponent: cmpK,
      effectiveUsableAh: roundTo(cmp.peukertUsableAh, 1),
      effectiveUsableWh: Math.round(cmp.peukertUsableWh),
      peukertLossPct: roundTo(cmp.peukertCapacityLossPct, 1),
      runtimeHours: roundTo(cmp.runtimeHours, 2),
      runtimeFormatted: formatRuntime(cmp.runtimeHours),
    };
  });

  return {
    chemistry,
    effectiveVoltage,
    dodPct,
    peukertExponent,
    ratedHours,
    totalBatteryCount,
    seriesCount,
    parallelCount,
    nominalAh: roundTo(nominalAh, 2),
    nominalWh: roundTo(core.nominalWh, 1),
    nominalUsableAh: roundTo(core.nominalUsableAh, 2),
    nominalUsableWh: roundTo(core.nominalUsableWh, 1),
    peukertFactor: roundTo(core.peukertFactor, 4),
    peukertEffectiveFullAh: roundTo(core.peukertEffectiveFullAh, 2),
    peukertEffectiveFullWh: roundTo(core.peukertEffectiveFullWh, 1),
    peukertUsableAh: roundTo(core.peukertUsableAh, 2),
    peukertUsableWh: roundTo(core.peukertUsableWh, 1),
    peukertCapacityLossAh: roundTo(core.peukertCapacityLossAh, 2),
    peukertCapacityLossPct: roundTo(core.peukertCapacityLossPct, 1),
    usesMultiDevice,
    inverterActive,
    inverterEfficiencyPct,
    inverterIdleWattsApplied: roundTo(inverterIdleWattsApplied, 1),
    directDcLoadWatts: roundTo(directDcLoadWatts, 1),
    acLoadWatts: roundTo(acLoadWatts, 1),
    inverterConversionLossWatts: roundTo(inverterConversionLossWatts, 1),
    totalBatteryDcWatts: roundTo(totalBatteryDcWatts, 1),
    totalBatteryDcAmps: roundTo(core.dcAmps, 2),
    peakSimultaneousDcWatts: roundTo(peakSimultaneousDcWatts, 1),
    peakSimultaneousDcAmps: roundTo(peakSimultaneousDcAmps, 2),
    cRate: roundTo(cRate, 3),
    peakCRate: roundTo(peakCRate, 3),
    cRateLabel: formatCRate(cRate),
    cRateStatus,
    runtimeHours: roundTo(core.runtimeHours, 2),
    linearRuntimeHours: roundTo(core.linearRuntimeHours, 2),
    runtimeWholeHours,
    runtimeWholeMinutes,
    runtimeFormatted: formatRuntime(core.runtimeHours),
    linearRuntimeFormatted: formatRuntime(core.linearRuntimeHours),
    runtimeDays: roundTo(core.runtimeHours / 24, 2),
    curvePoints,
    chemistryComparison,
  };
}

/**
 * Deterministic SSR reference table for common 12V 100Ah and 12V 200Ah batteries.
 * Low loads (25W, 50W) modeled as Direct DC; 100W–1,000W modeled via AC inverter
 * (90% efficiency + 15W standby draw).
 */
export function buildCommonBatteryReferenceTable(): CommonBatteryReferenceRow[] {
  const scenarios: Array<{ loadWatts: number; loadType: LoadMode; exampleLabel: string }> = [
    { loadWatts: 25, loadType: "dc", exampleLabel: "LED lights & phone charging (DC)" },
    { loadWatts: 50, loadType: "dc", exampleLabel: "CPAP machine or Starlink Mini (DC)" },
    { loadWatts: 100, loadType: "ac-inverter", exampleLabel: "Laptop, Wi-Fi & small fan (AC)" },
    { loadWatts: 250, loadType: "ac-inverter", exampleLabel: "TV, router & portable cooler (AC)" },
    { loadWatts: 500, loadType: "ac-inverter", exampleLabel: "Sump pump or light power tools (AC)" },
    { loadWatts: 1000, loadType: "ac-inverter", exampleLabel: "Coffee maker or heavy inverter load (AC)" },
  ];

  const run = (ah: number, chemistry: BatteryChemistryId, loadWatts: number, loadType: LoadMode) =>
    calculateBatteryRuntime({
      chemistry,
      systemVoltage: 12,
      capacityUnit: "ah",
      capacityAh: ah,
      capacityWh: ah * 12,
      loadMode: loadType,
      dcInputUnit: "watts",
      dcLoadWatts: loadType === "dc" ? loadWatts : 0,
      dcLoadAmps: 0,
      acLoadWatts: loadType === "ac-inverter" ? loadWatts : 0,
      inverterEfficiencyPct: 90,
      inverterIdleWatts: 15,
    }).runtimeFormatted;

  return scenarios.map((s) => ({
    loadWatts: s.loadWatts,
    loadType: s.loadType,
    exampleLabel: s.exampleLabel,
    ah100Lifepo4: run(100, "lifepo4", s.loadWatts, s.loadType),
    ah100Agm: run(100, "agm", s.loadWatts, s.loadType),
    ah100Flooded: run(100, "flooded", s.loadWatts, s.loadType),
    ah200Lifepo4: run(200, "lifepo4", s.loadWatts, s.loadType),
    ah200Agm: run(200, "agm", s.loadWatts, s.loadType),
    ah200Flooded: run(200, "flooded", s.loadWatts, s.loadType),
  }));
}

export function buildDefaultBatteryRuntimeInput(): BatteryRuntimeInput {
  return {
    chemistry: "lifepo4",
    ratedHours: 20,
    systemVoltage: 12,
    capacityUnit: "ah",
    capacityAh: 100,
    capacityWh: 1200,
    bankConfig: {
      enabled: false,
      unitVoltage: 12,
      unitAh: 100,
      seriesCount: 1,
      parallelCount: 1,
    },
    loadMode: "ac-inverter",
    dcInputUnit: "watts",
    dcLoadWatts: 120,
    dcLoadAmps: 10,
    acLoadWatts: 150,
    inverterEfficiencyPct: 90,
    inverterIdleWatts: 15,
    activeDevices: [],
  };
}

export function serializeBatteryRuntimeParams(input: BatteryRuntimeInput): URLSearchParams {
  const p = new URLSearchParams();
  p.set("ch", input.chemistry);
  if (input.dodPct !== undefined) p.set("dod", String(roundTo(clamp(input.dodPct, 10, 100), 1)));
  if (input.peukertExponent !== undefined) {
    p.set("k", String(roundTo(clamp(input.peukertExponent, 1.0, 1.4), 2)));
  }
  p.set("v", String(roundTo(clamp(input.systemVoltage, 3, 120), 2)));
  p.set("cu", input.capacityUnit);
  p.set("ah", String(roundTo(clamp(input.capacityAh, 1, 10_000), 1)));
  p.set("wh", String(Math.round(clamp(input.capacityWh, 10, 200_000))));
  if (input.bankConfig?.enabled) {
    p.set("bk", "1");
    p.set("uv", String(roundTo(clamp(input.bankConfig.unitVoltage, 3, 60), 2)));
    p.set("uah", String(roundTo(clamp(input.bankConfig.unitAh, 1, 2000), 1)));
    p.set("s", String(Math.round(clamp(input.bankConfig.seriesCount, 1, 8))));
    p.set("p", String(Math.round(clamp(input.bankConfig.parallelCount, 1, 16))));
  }
  p.set("lm", input.loadMode === "ac-inverter" ? "ac" : "dc");
  p.set("du", input.dcInputUnit === "amps" ? "a" : "w");
  p.set("dcw", String(roundTo(clamp(input.dcLoadWatts, 0, 25_000), 1)));
  p.set("dca", String(roundTo(clamp(input.dcLoadAmps, 0, 1500), 2)));
  p.set("acw", String(roundTo(clamp(input.acLoadWatts, 0, 25_000), 1)));
  p.set("eff", String(roundTo(clamp(input.inverterEfficiencyPct, 85, 95), 1)));
  p.set("idle", String(roundTo(clamp(input.inverterIdleWatts, 0, 100), 1)));
  if (input.activeDevices && input.activeDevices.length > 0) {
    const presetIds = new Set(DEVICE_LOAD_PRESETS.map((d) => d.id));
    let customIndex = 1;
    const encoded = input.activeDevices
      .slice(0, 25)
      .map((d) => {
        const w = roundTo(clamp(d.watts, 1, 25_000), 1);
        const q = Math.round(clamp(d.qty, 1, 50));
        const pt: DevicePowerType = d.powerType === "ac" ? "ac" : "dc";
        const duty = Math.round(clamp(d.dutyCyclePct, 1, 100));
        if (presetIds.has(d.id)) {
          return `${d.id}:${Math.round(w)}:${q}:${pt}:${duty}`;
        }
        const safeId = /^custom-[a-z0-9-]+$/i.test(d.id) ? d.id.slice(0, 24) : `custom-${customIndex}`;
        customIndex += 1;
        const safeLabel = (d.label || "").trim().slice(0, 60) || `Custom Load ${customIndex - 1}`;
        return `${safeId}:${Math.round(w)}:${q}:${pt}:${duty}:${encodeURIComponent(safeLabel)}`;
      })
      .join(",");
    if (encoded) p.set("devs", encoded);
  }
  return p;
}

const VALID_CHEMISTRIES = new Set<BatteryChemistryId>(["lifepo4", "agm", "flooded", "nmc"]);
const PRESET_MAP = new Map(DEVICE_LOAD_PRESETS.map((d) => [d.id, d]));

function parseOptionalNumber(raw: string | null): number | undefined {
  if (raw === null) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : undefined;
}

export function parseBatteryRuntimeParams(
  params: URLSearchParams,
  fallback?: BatteryRuntimeInput,
): BatteryRuntimeInput {
  const base = fallback ? { ...fallback } : buildDefaultBatteryRuntimeInput();

  const chRaw = params.get("ch") as BatteryChemistryId | null;
  if (chRaw && VALID_CHEMISTRIES.has(chRaw)) {
    base.chemistry = chRaw;
    base.dodPct = BATTERY_CHEMISTRIES[chRaw].defaultDodPct;
    base.peukertExponent = BATTERY_CHEMISTRIES[chRaw].peukertExponent;
  }

  const dod = parseOptionalNumber(params.get("dod"));
  if (dod !== undefined) base.dodPct = roundTo(clamp(dod, 10, 100), 1);

  const k = parseOptionalNumber(params.get("k"));
  if (k !== undefined) base.peukertExponent = roundTo(clamp(k, 1.0, 1.4), 2);

  const v = parseOptionalNumber(params.get("v"));
  if (v !== undefined) base.systemVoltage = roundTo(clamp(v, 3, 120), 2);

  const cu = params.get("cu");
  if (cu === "ah" || cu === "wh") base.capacityUnit = cu;

  const ah = parseOptionalNumber(params.get("ah"));
  if (ah !== undefined) base.capacityAh = roundTo(clamp(ah, 1, 10_000), 1);

  const wh = parseOptionalNumber(params.get("wh"));
  if (wh !== undefined) base.capacityWh = Math.round(clamp(wh, 10, 200_000));
  else if (ah !== undefined || v !== undefined) {
    base.capacityWh = Math.round(base.capacityAh * base.systemVoltage);
  }

  if (params.get("bk") === "1") {
    const uv = parseOptionalNumber(params.get("uv")) ?? base.bankConfig?.unitVoltage ?? 12;
    const uah = parseOptionalNumber(params.get("uah")) ?? base.bankConfig?.unitAh ?? 100;
    const s = parseOptionalNumber(params.get("s")) ?? base.bankConfig?.seriesCount ?? 1;
    const pCount = parseOptionalNumber(params.get("p")) ?? base.bankConfig?.parallelCount ?? 1;
    base.bankConfig = {
      enabled: true,
      unitVoltage: roundTo(clamp(uv, 3, 60), 2),
      unitAh: roundTo(clamp(uah, 1, 2000), 1),
      seriesCount: Math.round(clamp(s, 1, 8)),
      parallelCount: Math.round(clamp(pCount, 1, 16)),
    };
  }

  const lm = params.get("lm");
  if (lm === "dc") base.loadMode = "dc";
  else if (lm === "ac" || lm === "ac-inverter") base.loadMode = "ac-inverter";

  const du = params.get("du");
  if (du === "a" || du === "amps") base.dcInputUnit = "amps";
  else if (du === "w" || du === "watts") base.dcInputUnit = "watts";

  const dcw = parseOptionalNumber(params.get("dcw"));
  if (dcw !== undefined) base.dcLoadWatts = roundTo(clamp(dcw, 0, 25_000), 1);

  const dca = parseOptionalNumber(params.get("dca"));
  if (dca !== undefined) base.dcLoadAmps = roundTo(clamp(dca, 0, 1500), 2);

  const acw = parseOptionalNumber(params.get("acw"));
  if (acw !== undefined) base.acLoadWatts = roundTo(clamp(acw, 0, 25_000), 1);

  const eff = parseOptionalNumber(params.get("eff"));
  if (eff !== undefined) base.inverterEfficiencyPct = roundTo(clamp(eff, 85, 95), 1);

  const idle = parseOptionalNumber(params.get("idle"));
  if (idle !== undefined) base.inverterIdleWatts = roundTo(clamp(idle, 0, 100), 1);

  const devsRaw = params.get("devs");
  if (devsRaw) {
    const parsedDevs: ActiveLoadDevice[] = [];
    const seenIds = new Set<string>();
    let customSeq = 1;
    for (const token of devsRaw.split(",").slice(0, 25)) {
      const [rawId, wStr, qStr, ptStr, dutyStr, labelEncoded] = token.split(":");
      const id = (rawId ?? "").trim();
      if (!id) continue;
      const preset = PRESET_MAP.get(id);
      if (preset) {
        if (seenIds.has(preset.id)) continue;
        seenIds.add(preset.id);
        const watts = parseOptionalNumber(wStr ?? null) ?? preset.watts;
        const qty = parseOptionalNumber(qStr ?? null) ?? 1;
        const powerType: DevicePowerType = ptStr === "ac" ? "ac" : ptStr === "dc" ? "dc" : preset.powerType;
        const dutyCyclePct = parseOptionalNumber(dutyStr ?? null) ?? preset.dutyCyclePct;
        parsedDevs.push({
          id: preset.id,
          label: preset.label,
          watts: roundTo(clamp(watts, 1, 25_000), 1),
          qty: Math.round(clamp(qty, 1, 50)),
          powerType,
          dutyCyclePct: Math.round(clamp(dutyCyclePct, 1, 100)),
        });
        continue;
      }
      if (id === "custom" || /^custom-[a-z0-9-]+$/i.test(id)) {
        let customId = id === "custom" ? `custom-${customSeq}` : id.slice(0, 24);
        while (seenIds.has(customId)) {
          customSeq += 1;
          customId = `custom-${customSeq}`;
        }
        seenIds.add(customId);
        const watts = parseOptionalNumber(wStr ?? null) ?? 60;
        const qty = parseOptionalNumber(qStr ?? null) ?? 1;
        const powerType: DevicePowerType = ptStr === "ac" ? "ac" : "dc";
        const dutyCyclePct = parseOptionalNumber(dutyStr ?? null) ?? 100;
        let decodedLabel = "";
        if (labelEncoded) {
          try {
            decodedLabel = decodeURIComponent(labelEncoded).trim().slice(0, 60);
          } catch {
            decodedLabel = labelEncoded.trim().slice(0, 60);
          }
        }
        parsedDevs.push({
          id: customId,
          label: decodedLabel || `Custom Load ${customSeq}`,
          watts: roundTo(clamp(watts, 1, 25_000), 1),
          qty: Math.round(clamp(qty, 1, 50)),
          powerType,
          dutyCyclePct: Math.round(clamp(dutyCyclePct, 1, 100)),
        });
        customSeq += 1;
      }
    }
    if (parsedDevs.length > 0) base.activeDevices = parsedDevs;
  }

  return base;
}
