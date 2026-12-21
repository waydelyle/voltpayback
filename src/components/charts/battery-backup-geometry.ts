import type { BackupLoadItem, BatterySizingResult } from "@/lib/energy/battery-backup";
import {
  CHART_AMBER,
  CHART_CORAL,
  CHART_EMERALD,
  CHART_INK,
  CHART_MUTED,
  CHART_SLATE,
  clampNumber,
  finiteOr,
  layoutBarGroups,
  nonNegative,
  roundTo,
  type BarLayout,
  type Obstacle,
  type SvgLabel,
} from "./svg-labels";

/**
 * Pure geometry for the battery backup visuals. Loads, kWh and kW all come from
 * `calculateBatterySizing`; the per-unit ratings below mirror the block the engine sizes with.
 */

/** Mirrors the engine's standard LFP block: 13.5 kWh, ~10.5 kW continuous, ~16 kW LRA surge. */
export const BATTERY_UNIT_KWH = 13.5;
export const BATTERY_UNIT_CONTINUOUS_KW = 10.5;
export const BATTERY_UNIT_SURGE_KW = 16;
/** Autonomy beyond this is reported as "10+ days" instead of an ever-longer bar. */
export const AUTONOMY_DISPLAY_CAP_HOURS = 240;
const MAX_DRAWN_UNITS = 24;

const SHORT_LOAD_LABELS: Record<string, string> = {
  fridge: "Refrigerator",
  "wifi-lights": "Wi-Fi + lights",
  "furnace-blower": "Furnace fan",
  "sump-pump": "Sump pump",
  "well-pump": "Well pump",
  "central-ac": "Central AC",
  "water-heater": "Water heater",
  microwave: "Microwave",
};

export const LOAD_CATEGORY_COLORS: Record<BackupLoadItem["category"], string> = {
  essential: CHART_EMERALD,
  comfort: CHART_SLATE,
  heavy: CHART_AMBER,
};

const MAX_LOAD_LABEL_CHARS = 14;

export function shortLoadLabel(load: Pick<BackupLoadItem, "id" | "label">): string {
  const known = SHORT_LOAD_LABELS[load.id];
  if (known) return known;
  const chars = Array.from(load.label.trim());
  return chars.length <= MAX_LOAD_LABEL_CHARS ? chars.join("") : `${chars.slice(0, MAX_LOAD_LABEL_CHARS - 1).join("")}…`;
}

export interface LoadAllocationRow {
  id: string;
  shortLabel: string;
  category: BackupLoadItem["category"];
  dailyKwh: number;
  sharePct: number;
  runningWatts: number;
  surgeWatts: number;
}

/** Each load's daily energy (running W × hours ÷ 1000 — the engine's `dailyEnergyKwh` terms) and share. */
export function computeLoadAllocation(loads: readonly BackupLoadItem[]): LoadAllocationRow[] {
  const rows = loads.map((load) => ({
    id: load.id,
    shortLabel: shortLoadLabel(load),
    category: load.category,
    dailyKwh: (nonNegative(load.runningWatts) * nonNegative(load.dailyHours)) / 1000,
    runningWatts: nonNegative(load.runningWatts),
    surgeWatts: nonNegative(load.surgeWatts),
  }));
  const total = rows.reduce((sum, r) => sum + r.dailyKwh, 0);
  return rows.map((r) => ({ ...r, sharePct: total > 0 ? (r.dailyKwh / total) * 100 : 0 }));
}

export interface BatteryLoadPanelGeometry {
  width: number;
  height: number;
  rows: LoadAllocationRow[];
  totalDailyKwh: number;
  empty: boolean;
  /** 100%-stacked allocation strip across the top. */
  strip: { x: number; y: number; width: number; height: number; segments: Array<{ id: string; x: number; width: number; fill: string }> };
  layout: BarLayout | null;
  labels: SvgLabel[];
}

export function computeBatteryLoadPanelGeometry(
  loads: readonly BackupLoadItem[],
  compact: boolean,
): BatteryLoadPanelGeometry {
  const width = compact ? 350 : 640;
  const fontSize = compact ? 10.5 : 12;
  const headerFontSize = compact ? 9.5 : 10.5;
  const padX = compact ? 6 : 10;
  const rows = computeLoadAllocation(loads);
  const totalDailyKwh = rows.reduce((sum, r) => sum + r.dailyKwh, 0);
  const stripH = compact ? 14 : 16;
  const strip = { x: padX, y: 6, width: width - padX * 2, height: stripH };
  const labels: SvgLabel[] = [];

  if (rows.length === 0 || !(totalDailyKwh > 0)) {
    const height = compact ? 96 : 104;
    labels.push({
      id: "empty-title",
      text: "No circuits selected",
      x: width / 2,
      y: strip.y + stripH + (compact ? 30 : 32),
      anchor: "middle",
      fontSize: fontSize + 1,
      fill: CHART_INK,
      weight: 700,
    });
    labels.push({
      id: "empty-hint",
      text: "Tick a backed-up circuit to size a battery",
      x: width / 2,
      y: strip.y + stripH + (compact ? 48 : 52),
      anchor: "middle",
      fontSize: compact ? 10 : 11.5,
      fill: CHART_MUTED,
    });
    return { width, height, rows: [], totalDailyKwh: 0, empty: true, strip: { ...strip, segments: [] }, layout: null, labels };
  }

  // Stacked strip: 2px gutters between segments, widths proportional to daily kWh.
  const gutter = 2;
  const usableW = strip.width - gutter * (rows.length - 1);
  let cursor = strip.x;
  const segments = rows.map((r) => {
    const w = Math.max(0, (r.dailyKwh / totalDailyKwh) * usableW);
    const seg = { id: `strip-${r.id}`, x: cursor, width: w, fill: LOAD_CATEGORY_COLORS[r.category] ?? CHART_SLATE };
    cursor += w + gutter;
    return seg;
  });

  const layout = layoutBarGroups(
    [
      {
        id: "loads",
        header: `DAILY BACKED-UP ENERGY · ${roundTo(totalDailyKwh, 2)} KWH/DAY`,
        rows: rows.map((r) => ({
          id: `load-${r.id}`,
          label: r.shortLabel,
          segments: [{ value: r.dailyKwh, fill: LOAD_CATEGORY_COLORS[r.category] ?? CHART_SLATE }],
          valueLabel: `${r.dailyKwh.toFixed(2)} kWh · ${Math.round(r.sharePct)}%`,
        })),
      },
    ],
    {
      width,
      top: strip.y + stripH + (compact ? 8 : 10),
      padLeft: padX,
      padRight: padX,
      fontSize,
      headerFontSize,
      headerHeight: compact ? 20 : 22,
      rowHeight: compact ? 21 : 23,
      barHeight: compact ? 11 : 13,
      groupGap: 0,
    },
  );
  labels.push(...layout.labels);

  return {
    width,
    height: Math.ceil(layout.bottom + 6),
    rows,
    totalDailyKwh,
    empty: false,
    strip: { ...strip, segments },
    layout,
    labels,
  };
}

/* ------------------------------------------------------------------------------------------------
 * Battery stack + autonomy / power gauges
 * ---------------------------------------------------------------------------------------------- */

export interface BatteryStackInput {
  dailyEnergyKwh: number;
  netDailyEnergyAfterSolarKwh: number;
  requiredUsableKwh: number;
  requiredNameplateKwh: number;
  recommendedUnitCount: number;
  recommendedNameplateKwh: number;
  continuousInverterKw: number;
  peakSurgeKw: number;
  autonomyDays: number;
  pairedSolarKw: number;
  usableDodPct: number;
  roundTripEfficiencyPct: number;
}

export function batteryStackInputFromResult(
  result: BatterySizingResult,
  usableDodPct: number,
  roundTripEfficiencyPct: number,
): BatteryStackInput {
  return {
    dailyEnergyKwh: result.dailyEnergyKwh,
    netDailyEnergyAfterSolarKwh: result.netDailyEnergyAfterSolarKwh,
    requiredUsableKwh: result.requiredUsableKwh,
    requiredNameplateKwh: result.requiredNameplateKwh,
    recommendedUnitCount: result.recommendedUnitCount,
    recommendedNameplateKwh: result.recommendedNameplateKwh,
    continuousInverterKw: result.continuousInverterKw,
    peakSurgeKw: result.peakSurgeKw,
    autonomyDays: result.effectiveInputs.autonomyDays,
    pairedSolarKw: result.effectiveInputs.pairedSolarKw,
    usableDodPct,
    roundTripEfficiencyPct,
  };
}

export interface BatteryAutonomy {
  unitCount: number;
  nameplateKwh: number;
  /** Nameplate × depth of discharge. */
  usableKwh: number;
  /** Usable kWh that actually reaches the loads after inverter discharge loss (× √RTE). */
  deliverableKwh: number;
  requiredUsableKwh: number;
  targetHours: number;
  /** Runtime on the battery alone, with no solar recharge at all. */
  batteryOnlyHours: number;
  /**
   * Runtime under the engine's cloudy-day solar recharge model. `null` means the paired array covers
   * the backed-up load on its own, so the bank never runs down (solar-sustained).
   */
  solarAssistedHours: number | null;
  hasSolar: boolean;
  surgeCapacityKw: number;
  surgeHeadroomKw: number;
  continuousCapacityKw: number;
  continuousHeadroomKw: number;
}

/**
 * Hours of autonomy for the recommended bank.
 *
 * The engine sizes the bank from `drain(days) = daily × days − solarRecharge × max(0, days − 0.5)`
 * (the first half day — overnight — gets no sun). Solving that for days with the bank's deliverable
 * energy gives the modeled runtime; `daily − solarRecharge` is the engine's own
 * `netDailyEnergyAfterSolarKwh`, so no engine constant is re-derived here.
 */
export function computeBatteryAutonomy(input: BatteryStackInput): BatteryAutonomy {
  const unitCount = Math.max(0, Math.round(finiteOr(input.recommendedUnitCount, 0)));
  const nameplateKwh = nonNegative(input.recommendedNameplateKwh);
  const dod = clampNumber(input.usableDodPct, 70, 100) / 100;
  const rte = clampNumber(input.roundTripEfficiencyPct, 75, 98) / 100;
  const usableKwh = nameplateKwh * dod;
  const deliverableKwh = usableKwh * Math.sqrt(rte);
  const daily = nonNegative(input.dailyEnergyKwh);
  const netDaily = nonNegative(input.netDailyEnergyAfterSolarKwh);
  const hasSolar = nonNegative(input.pairedSolarKw) > 0 && netDaily < daily;

  const batteryOnlyHours = daily > 0 ? (deliverableKwh / daily) * 24 : 0;
  let solarAssistedHours: number | null = batteryOnlyHours;
  if (daily > 0 && hasSolar && deliverableKwh > daily * 0.5) {
    solarAssistedHours = netDaily > 0 ? (0.5 + (deliverableKwh - daily * 0.5) / netDaily) * 24 : null;
  }

  const surgeCapacityKw = unitCount * BATTERY_UNIT_SURGE_KW;
  const continuousCapacityKw = unitCount * BATTERY_UNIT_CONTINUOUS_KW;
  const peakSurgeKw = nonNegative(input.peakSurgeKw);
  const continuousKw = nonNegative(input.continuousInverterKw);

  return {
    unitCount,
    nameplateKwh,
    usableKwh,
    deliverableKwh,
    requiredUsableKwh: nonNegative(input.requiredUsableKwh),
    targetHours: nonNegative(input.autonomyDays) * 24,
    batteryOnlyHours,
    solarAssistedHours,
    hasSolar,
    surgeCapacityKw,
    surgeHeadroomKw: Math.max(0, surgeCapacityKw - peakSurgeKw),
    continuousCapacityKw,
    continuousHeadroomKw: Math.max(0, continuousCapacityKw - continuousKw),
  };
}

export function fmtAutonomy(hours: number | null): string {
  if (hours === null) return "Solar-sustained";
  const h = nonNegative(hours);
  if (h >= AUTONOMY_DISPLAY_CAP_HOURS) return "10+ days";
  if (h >= 48) return `${roundTo(h / 24, 1).toFixed(1)} days`;
  return `${roundTo(h, 1).toFixed(1)} h`;
}

const AUTONOMY_STEPS = [6, 12, 24, 48, 72, 96, 120];

export interface GaugeBar {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  /** Segments painted over the track, left to right. */
  fills: Array<{ id: string; x: number; width: number; fill: string; opacity: number }>;
  /** Vertical marker (target / demand) over the bar. */
  markerX: number | null;
}

/** Target marker: a pointer that starts this far above its gauge bar and a line that runs this far below it. */
export const GAUGE_MARKER_RISE = 7;
export const GAUGE_MARKER_DROP = 2;
const GAUGE_MARKER_HALF_WIDTH = 4.5;

export interface BatteryStackGeometry {
  width: number;
  height: number;
  autonomy: BatteryAutonomy;
  /** Battery cells: `fillFraction` is how much of that 13.5 kWh block the required nameplate uses. */
  cells: Array<{ id: string; x: number; y: number; width: number; height: number; fillFraction: number }>;
  drawnUnits: number;
  gauges: GaugeBar[];
  autonomyTicks: Array<{ hours: number; x: number }>;
  autonomyAxisMax: number;
  autonomyTickBaseY: number;
  /** Non-text marks every label must stay clear of. */
  obstacles: Obstacle[];
  labels: SvgLabel[];
}

export function computeBatteryStackGeometry(input: BatteryStackInput, compact: boolean): BatteryStackGeometry {
  const width = compact ? 350 : 640;
  const fontSize = compact ? 10 : 11.5;
  const headerFontSize = compact ? 9.5 : 10.5;
  const padX = compact ? 6 : 10;
  const innerW = width - padX * 2;
  const a = computeBatteryAutonomy(input);
  const labels: SvgLabel[] = [];
  const gauges: GaugeBar[] = [];
  const barH = compact ? 12 : 14;
  const headerLine = compact ? 15 : 17;
  const sectionGap = compact ? 14 : 16;
  const kwh = (v: number) => roundTo(v, 1).toFixed(1);
  const kw = (v: number) => roundTo(v, 1).toFixed(1);

  const header = (id: string, left: string, right: string, y: number, rightFill = CHART_INK) => {
    labels.push({
      id: `${id}-title`,
      text: left,
      x: padX,
      y,
      anchor: "start",
      fontSize: headerFontSize,
      fill: CHART_MUTED,
      weight: 600,
      letterSpacingEm: 0.06,
    });
    labels.push({ id: `${id}-value`, text: right, x: width - padX, y, anchor: "end", fontSize, fill: rightFill, weight: 700 });
  };

  let cursor = 4;

  // 1) Battery stack
  header(
    "stack",
    "BATTERY STACK",
    a.unitCount > 0 ? `${a.unitCount} × ${BATTERY_UNIT_KWH} kWh = ${kwh(a.nameplateKwh)} kWh` : "No battery sized yet",
    cursor + headerFontSize,
    a.unitCount > 0 ? CHART_INK : CHART_MUTED,
  );
  cursor += headerLine + 4;
  const cellH = compact ? 30 : 34;
  const drawnUnits = Math.min(MAX_DRAWN_UNITS, Math.max(1, a.unitCount));
  const cellGap = drawnUnits > 12 ? 3 : 6;
  const cellW = clampNumber((innerW - cellGap * (drawnUnits - 1)) / drawnUnits, 6, compact ? 54 : 64);
  const requiredUnits = nonNegative(input.requiredNameplateKwh) / BATTERY_UNIT_KWH;
  const cells = Array.from({ length: drawnUnits }, (_, i) => ({
    id: `cell-${i}`,
    x: padX + i * (cellW + cellGap),
    y: cursor,
    width: cellW,
    height: cellH,
    fillFraction: a.unitCount > 0 ? clampNumber(requiredUnits - i, 0, 1) : 0,
  }));
  cursor += cellH + sectionGap;

  // 2) Usable vs required energy
  const energyRatio = a.usableKwh > 0 ? clampNumber(a.requiredUsableKwh / a.usableKwh, 0, 1) : 0;
  header(
    "energy",
    "USABLE VS REQUIRED",
    a.unitCount > 0 ? `${kwh(a.requiredUsableKwh)} of ${kwh(a.usableKwh)} kWh usable` : "—",
    cursor + headerFontSize,
  );
  cursor += headerLine + 2;
  gauges.push({
    id: "energy",
    x: padX,
    y: cursor,
    width: innerW,
    height: barH,
    fills: [{ id: "energy-required", x: padX, width: innerW * energyRatio, fill: CHART_EMERALD, opacity: 1 }],
    markerX: null,
  });
  cursor += barH + sectionGap;

  // 3) Hours of autonomy
  const assistedForAxis = a.solarAssistedHours === null ? AUTONOMY_DISPLAY_CAP_HOURS : Math.min(a.solarAssistedHours, AUTONOMY_DISPLAY_CAP_HOURS);
  const autonomyMax = Math.max(12, a.targetHours, Math.min(a.batteryOnlyHours, AUTONOMY_DISPLAY_CAP_HOURS), assistedForAxis);
  const autonomyStep = AUTONOMY_STEPS.find((s) => s * 5 >= autonomyMax) ?? 120;
  const autonomyAxisMax = Math.ceil(autonomyMax / autonomyStep) * autonomyStep;
  const xOfHours = (h: number) => padX + (clampNumber(h, 0, autonomyAxisMax) / autonomyAxisMax) * innerW;
  header(
    "autonomy",
    "AUTONOMY",
    a.unitCount > 0
      ? `${fmtAutonomy(a.batteryOnlyHours)} battery-only · target ${fmtAutonomy(a.targetHours)}`
      : `target ${fmtAutonomy(a.targetHours)}`,
    cursor + headerFontSize,
  );
  // This gauge carries a target pointer above the bar, so it sits lower than the others: the pointer's
  // top must clear the header's full line box (descenders included), not just its baseline.
  cursor += headerLine + 2 + (compact ? 5 : 5.5);
  const batteryOnlyW = xOfHours(a.batteryOnlyHours) - padX;
  const assistedW = Math.max(0, xOfHours(assistedForAxis) - padX - batteryOnlyW);
  gauges.push({
    id: "autonomy",
    x: padX,
    y: cursor,
    width: innerW,
    height: barH,
    fills: [
      { id: "autonomy-battery", x: padX, width: batteryOnlyW, fill: CHART_EMERALD, opacity: 1 },
      ...(a.hasSolar && a.unitCount > 0 && assistedW > 0
        ? [{ id: "autonomy-solar", x: padX + batteryOnlyW, width: assistedW, fill: CHART_AMBER, opacity: 0.55 }]
        : []),
    ],
    markerX: a.targetHours > 0 ? xOfHours(a.targetHours) : null,
  });
  const obstacles: Obstacle[] =
    a.targetHours > 0
      ? [{
          id: "autonomy-target",
          left: xOfHours(a.targetHours) - GAUGE_MARKER_HALF_WIDTH,
          right: xOfHours(a.targetHours) + GAUGE_MARKER_HALF_WIDTH,
          top: cursor - GAUGE_MARKER_RISE,
          bottom: cursor + barH + GAUGE_MARKER_DROP,
        }]
      : [];
  cursor += barH;
  const autonomyTicks: Array<{ hours: number; x: number }> = [];
  for (let h = 0; h <= autonomyAxisMax + autonomyStep / 2; h += autonomyStep) autonomyTicks.push({ hours: h, x: xOfHours(h) });
  const autonomyTickBaseY = cursor;
  const tickFont = compact ? 9.5 : 10.5;
  autonomyTicks.forEach((tick, i) => {
    const isFirst = i === 0;
    const isLast = i === autonomyTicks.length - 1;
    labels.push({
      id: `autonomy-tick-${tick.hours}`,
      text: `${tick.hours}h`,
      x: tick.x,
      y: cursor + 5 + tickFont,
      anchor: isFirst ? "start" : isLast ? "end" : "middle",
      fontSize: tickFont,
      fill: CHART_MUTED,
    });
  });
  cursor += 5 + tickFont + sectionGap;

  // 4) Peak surge + 5) continuous power headroom
  const power = (id: string, title: string, demandKw: number, capacityKw: number, headroomKw: number) => {
    const over = capacityKw > 0 && demandKw > capacityKw;
    header(
      id,
      title,
      a.unitCount > 0 ? `${kw(demandKw)} of ${kw(capacityKw)} kW · ${kw(headroomKw)} kW headroom` : "—",
      cursor + headerFontSize,
      over ? CHART_CORAL : CHART_INK,
    );
    cursor += headerLine + 2;
    const ratio = capacityKw > 0 ? clampNumber(demandKw / capacityKw, 0, 1) : 0;
    gauges.push({
      id,
      x: padX,
      y: cursor,
      width: innerW,
      height: barH,
      fills: [{ id: `${id}-demand`, x: padX, width: innerW * ratio, fill: over ? CHART_CORAL : id === "surge" ? CHART_AMBER : CHART_SLATE, opacity: 1 }],
      markerX: null,
    });
    cursor += barH;
  };
  power("surge", "PEAK SURGE", nonNegative(input.peakSurgeKw), a.surgeCapacityKw, a.surgeHeadroomKw);
  cursor += sectionGap;
  power("continuous", "CONTINUOUS", nonNegative(input.continuousInverterKw), a.continuousCapacityKw, a.continuousHeadroomKw);

  return {
    width,
    height: Math.ceil(cursor + 6),
    autonomy: a,
    cells,
    drawnUnits,
    gauges,
    autonomyTicks,
    autonomyAxisMax,
    autonomyTickBaseY,
    obstacles,
    labels,
  };
}
