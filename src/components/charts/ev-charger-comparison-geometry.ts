import type { EvChargerResult } from "@/lib/energy/ev-charger";
import {
  CHART_AMBER,
  CHART_CORAL,
  CHART_EMERALD,
  CHART_INK,
  CHART_MUTED,
  CHART_SLATE,
  CHART_STEEL,
  clampAnchorX,
  clampNumber,
  estimateTextWidth,
  layoutBarGroups,
  nonNegative,
  roundTo,
  type BarLayout,
  type Obstacle,
  type SvgLabel,
} from "./svg-labels";

/**
 * Pure geometry for the EV charger visuals. Level 2 numbers come straight from
 * `calculateEvChargerCost`; Level 1 is the same wall-energy model run through a standard 120 V cord.
 */

/** Portable Level 1 EVSE: NEMA 5-15 outlet, 12 A continuous (80% of a 15 A circuit) × 120 V. */
export const LEVEL1_VOLTS = 120;
export const LEVEL1_AMPS = 12;
export const LEVEL1_KW = (LEVEL1_VOLTS * LEVEL1_AMPS) / 1000;
/** Plug-in window a parked car realistically gets overnight (about 9 PM → 7 AM). */
export const OVERNIGHT_WINDOW_HOURS = 10;
export const REFILL_MILES = 200;

export interface EvChargeTimeInput {
  /** Level 2 charger output from the selected circuit tier. */
  powerKw: number;
  /** Engine `milesAddedPerHour` at Level 2 (already includes the ~10% wall-to-battery loss). */
  milesAddedPerHour: number;
  /** Engine `hoursFor200Miles`. */
  hoursFor200Miles: number;
  /** Engine `annualEvKwh` — wall kWh per year. */
  annualEvKwh: number;
}

export interface EvChargeScenario {
  id: "daily" | "refill";
  miles: number;
  wallKwh: number;
  level1Hours: number;
  level2Hours: number;
}

export interface EvChargeTimes {
  level1MilesPerHour: number;
  level2MilesPerHour: number;
  daily: EvChargeScenario;
  refill: EvChargeScenario;
}

export function evChargeTimeInputFromResult(result: EvChargerResult): EvChargeTimeInput {
  return {
    powerKw: result.powerKw,
    milesAddedPerHour: result.milesAddedPerHour,
    hoursFor200Miles: result.hoursFor200Miles,
    annualEvKwh: result.annualEvKwh,
  };
}

/**
 * Time to charge = wall energy ÷ charger power. Level 1 shares the engine's wall-efficiency
 * (miles per wall kWh = `milesAddedPerHour ÷ powerKw`), so the two bars differ only by power.
 */
export function computeEvChargeTimes(input: EvChargeTimeInput): EvChargeTimes {
  const powerKw = nonNegative(input.powerKw);
  const level2Mph = nonNegative(input.milesAddedPerHour);
  const milesPerWallKwh = powerKw > 0 ? level2Mph / powerKw : 0;
  const level1MphRaw = milesPerWallKwh * LEVEL1_KW;

  const dailyKwh = nonNegative(input.annualEvKwh) / 365;
  const daily: EvChargeScenario = {
    id: "daily",
    miles: dailyKwh * milesPerWallKwh,
    wallKwh: dailyKwh,
    level1Hours: dailyKwh / LEVEL1_KW,
    level2Hours: powerKw > 0 ? dailyKwh / powerKw : 0,
  };
  const refill: EvChargeScenario = {
    id: "refill",
    miles: REFILL_MILES,
    wallKwh: milesPerWallKwh > 0 ? REFILL_MILES / milesPerWallKwh : 0,
    level1Hours: level1MphRaw > 0 ? REFILL_MILES / level1MphRaw : 0,
    level2Hours: nonNegative(input.hoursFor200Miles),
  };
  return { level1MilesPerHour: roundTo(level1MphRaw, 1), level2MilesPerHour: level2Mph, daily, refill };
}

/**
 * Feasibility is judged on the same 0.1 h figure the label prints, so a bar can never read
 * "10.0 h" and "2 nights" at once.
 */
export function fitsOvernight(hours: number): boolean {
  return roundTo(nonNegative(hours), 1) <= OVERNIGHT_WINDOW_HOURS;
}

export function nightsNeeded(hours: number): number {
  return Math.max(1, Math.ceil(roundTo(nonNegative(hours), 1) / OVERNIGHT_WINDOW_HOURS - 1e-9));
}

export function fmtChargeHours(hours: number): string {
  const h = nonNegative(hours);
  return h >= 100 ? `${Math.round(h)} h` : `${roundTo(h, 1).toFixed(1)} h`;
}

export function chargeTimeLabel(hours: number): string {
  if (!(hours > 0)) return "—";
  return fitsOvernight(hours) ? `${fmtChargeHours(hours)} · overnight` : `${fmtChargeHours(hours)} · ${nightsNeeded(hours)} nights`;
}

const HOUR_STEPS = [1, 2, 3, 4, 6, 12, 24, 48, 96, 168, 336];

export function hoursAxis(maxHours: number, intervals: number): { max: number; step: number; ticks: number[] } {
  const target = Math.max(OVERNIGHT_WINDOW_HOURS + 2, nonNegative(maxHours));
  const step = HOUR_STEPS.find((s) => s * intervals >= target) ?? Math.ceil(target / intervals / 168) * 168;
  const max = Math.ceil(target / step) * step;
  const ticks: number[] = [];
  for (let t = 0; t <= max + step / 2; t += step) ticks.push(t);
  return { max, step, ticks };
}

export interface EvChargeTimeGeometry {
  width: number;
  height: number;
  times: EvChargeTimes;
  layout: BarLayout;
  axis: { max: number; step: number; ticks: Array<{ hours: number; x: number }>; y: number };
  /** Overnight-window band + limit line, one segment per bar group. */
  overnight: { x0: number; x: number; segments: Array<{ top: number; bottom: number }>; tickTop: number };
  /** Portions of each bar that run past the overnight window (painted lighter). */
  overflowRects: Array<{ id: string; x: number; y: number; width: number; height: number }>;
  /** Non-text marks every label must stay clear of. */
  obstacles: Obstacle[];
  labels: SvgLabel[];
  xOf: (hours: number) => number;
}

export function computeEvChargeTimeGeometry(input: EvChargeTimeInput, compact: boolean): EvChargeTimeGeometry {
  const width = compact ? 350 : 640;
  const fontSize = compact ? 10.5 : 12;
  const headerFontSize = compact ? 9.5 : 10.5;
  const padX = compact ? 6 : 10;
  const times = computeEvChargeTimes(input);
  const maxHours = Math.max(times.daily.level1Hours, times.daily.level2Hours, times.refill.level1Hours, times.refill.level2Hours);
  const axisDef = hoursAxis(maxHours, compact ? 4 : 6);
  const barHeight = compact ? 12 : 14;
  const top = compact ? 24 : 26;

  const row = (id: string, label: string, hours: number, fill: string) => ({
    id,
    label,
    segments: [{ value: hours, fill }],
    valueLabel: chargeTimeLabel(hours),
    valueFill: hours > 0 && !fitsOvernight(hours) ? CHART_CORAL : CHART_INK,
  });
  const layout = layoutBarGroups(
    [
      {
        id: "daily",
        header: `DAILY TOP-UP · ${Math.round(times.daily.miles)} MI · ${roundTo(times.daily.wallKwh, 1).toFixed(1)} KWH`,
        scaleMax: axisDef.max,
        rows: [
          row("daily-l1", "Level 1", times.daily.level1Hours, CHART_STEEL),
          row("daily-l2", "Level 2", times.daily.level2Hours, CHART_EMERALD),
        ],
      },
      {
        id: "refill",
        header: `${REFILL_MILES}-MILE REFILL · ${roundTo(times.refill.wallKwh, 1).toFixed(1)} KWH`,
        scaleMax: axisDef.max,
        rows: [
          row("refill-l1", "Level 1", times.refill.level1Hours, CHART_STEEL),
          row("refill-l2", "Level 2", times.refill.level2Hours, CHART_EMERALD),
        ],
      },
    ],
    {
      width,
      top,
      padLeft: padX,
      padRight: padX,
      fontSize,
      headerFontSize,
      headerHeight: compact ? 20 : 22,
      rowHeight: compact ? 22 : 24,
      barHeight,
      groupGap: compact ? 10 : 12,
      // The overnight limit line crosses the bar lane, so values live in their own right-hand column.
      valueAlign: "column",
    },
  );

  const xOf = (hours: number) => layout.barX + (clampNumber(hours, 0, axisDef.max) / axisDef.max) * layout.barMaxWidth;
  const overnightX = xOf(OVERNIGHT_WINDOW_HOURS);
  const axisY = layout.bottom + 4;
  const labels: SvgLabel[] = [...layout.labels];

  const overnightText = `OVERNIGHT WINDOW · ${OVERNIGHT_WINDOW_HOURS} H`;
  labels.push({
    id: "overnight",
    text: overnightText,
    x: clampAnchorX(overnightX, overnightText, headerFontSize, "middle", padX, width - padX, 0.06),
    y: headerFontSize + 3,
    anchor: "middle",
    fontSize: headerFontSize,
    fill: "#92400E",
    weight: 600,
    letterSpacingEm: 0.06,
  });

  const ticks = axisDef.ticks.map((hours) => ({ hours, x: xOf(hours) }));
  ticks.forEach((tick) => {
    labels.push({
      id: `tick-${tick.hours}`,
      text: `${tick.hours}h`,
      x: tick.x,
      y: axisY + 4 + fontSize + 2,
      anchor: "middle",
      fontSize,
      fill: CHART_MUTED,
    });
  });

  const rowHours = [times.daily.level1Hours, times.daily.level2Hours, times.refill.level1Hours, times.refill.level2Hours];
  const overflowRects = layout.rows
    .filter((r, i) => rowHours[i] > 0 && !fitsOvernight(rowHours[i]) && r.barEndX > overnightX)
    .map((r) => ({
      id: `${r.id}-overflow`,
      x: overnightX,
      y: r.centerY - barHeight / 2,
      width: r.barEndX - overnightX,
      height: barHeight,
    }));

  return {
    width,
    height: Math.ceil(axisY + 4 + fontSize + 2 + fontSize * 0.26 + 6),
    times,
    layout,
    axis: { max: axisDef.max, step: axisDef.step, ticks, y: axisY },
    overnight: {
      x0: layout.barX,
      x: overnightX,
      segments: layout.groups.map((g) => ({ top: g.rowsTop, bottom: g.rowsBottom })),
      tickTop: headerFontSize + 7,
    },
    overflowRects,
    obstacles: [
      { id: "overnight-pointer", left: overnightX - 4, right: overnightX + 4, top: headerFontSize + 7, bottom: headerFontSize + 12 },
    ],
    labels,
    xOf,
  };
}

/* ------------------------------------------------------------------------------------------------
 * Fuel cost bars + charger payback timeline
 * ---------------------------------------------------------------------------------------------- */

export const EV_COST_HORIZON_YEARS = 5;
const PAYBACK_MAX_HORIZON_MONTHS = 180;

export interface EvCostInput {
  annualEvFuelCostUsd: number;
  annualGasFuelCostUsd: number;
  annualFuelSavingsUsd: number;
  netInstallCostUsd: number;
  paybackMonths: number | null;
}

export function evCostInputFromResult(result: EvChargerResult): EvCostInput {
  return {
    annualEvFuelCostUsd: result.annualEvFuelCostUsd,
    annualGasFuelCostUsd: result.annualGasFuelCostUsd,
    annualFuelSavingsUsd: result.annualFuelSavingsUsd,
    netInstallCostUsd: result.netInstallCostUsd,
    paybackMonths: result.paybackMonths,
  };
}

export interface EvFiveYearTotals {
  evFuelUsd: number;
  gasFuelUsd: number;
  chargerUsd: number;
  evTotalUsd: number;
  fuelSavingsUsd: number;
  /** Fuel savings minus the net charger install — negative while the charger is still being paid off. */
  netAfterChargerUsd: number;
}

/** Flat-price totals, matching the engine's simple (un-escalated) `paybackMonths`. */
export function computeEvFiveYearTotals(input: EvCostInput): EvFiveYearTotals {
  const evFuelUsd = nonNegative(input.annualEvFuelCostUsd) * EV_COST_HORIZON_YEARS;
  const gasFuelUsd = nonNegative(input.annualGasFuelCostUsd) * EV_COST_HORIZON_YEARS;
  const chargerUsd = nonNegative(input.netInstallCostUsd);
  const fuelSavingsUsd = gasFuelUsd - evFuelUsd;
  return {
    evFuelUsd,
    gasFuelUsd,
    chargerUsd,
    evTotalUsd: evFuelUsd + chargerUsd,
    fuelSavingsUsd,
    netAfterChargerUsd: fuelSavingsUsd - chargerUsd,
  };
}

export type EvPaybackStatus = "none" | "immediate" | "within" | "beyond";

export interface EvPaybackTimeline {
  status: EvPaybackStatus;
  horizonMonths: number;
  tickEveryMonths: number;
  /** Month the marker sits at; null when there is no payback to mark inside the horizon. */
  markerMonth: number | null;
  badgeText: string;
}

export function computeEvPaybackTimeline(input: EvCostInput): EvPaybackTimeline {
  const months = input.paybackMonths;
  if (months === null || !Number.isFinite(months) || !(input.annualFuelSavingsUsd > 0) || !Number.isFinite(input.netInstallCostUsd)) {
    return { status: "none", horizonMonths: 60, tickEveryMonths: 12, markerMonth: null, badgeText: "NO FUEL SAVINGS · NO PAYBACK" };
  }
  if (!(input.netInstallCostUsd > 0)) {
    return { status: "immediate", horizonMonths: 60, tickEveryMonths: 12, markerMonth: 0, badgeText: "REBATE COVERS INSTALL · SAVES FROM DAY 1" };
  }
  const m = Math.max(1, Math.round(months));
  if (m > PAYBACK_MAX_HORIZON_MONTHS) {
    return {
      status: "beyond",
      horizonMonths: PAYBACK_MAX_HORIZON_MONTHS,
      tickEveryMonths: 36,
      // No marker: a ring pinned at year 15 would read as "pays back in year 15".
      markerMonth: null,
      badgeText: "NO PAYBACK WITHIN 15 YR",
    };
  }
  const horizonMonths = m <= 60 ? 60 : m <= 120 ? 120 : 180;
  return {
    status: "within",
    horizonMonths,
    tickEveryMonths: horizonMonths / 5,
    markerMonth: m,
    badgeText: m >= 24 ? `PAYBACK · MONTH ${m} · ${(m / 12).toFixed(1)} YR` : `PAYBACK · MONTH ${m}`,
  };
}

export interface EvCostGeometry {
  width: number;
  height: number;
  totals: EvFiveYearTotals;
  timeline: EvPaybackTimeline;
  layout: BarLayout;
  track: {
    x: number;
    y: number;
    width: number;
    height: number;
    /** Width of the "still recovering the install" portion. */
    recoverWidth: number;
    markerX: number | null;
    ticks: Array<{ month: number; x: number }>;
  };
  badge: { x: number; y: number; width: number; height: number; fill: string; pointerX: number | null };
  /** Non-text marks every label must stay clear of. */
  obstacles: Obstacle[];
  labels: SvgLabel[];
}

const BADGE_LETTER_SPACING_EM = 0.04;
/** Payback ring: r 6 plus half its 1.5 stroke. */
const PAYBACK_RING_HALF = 6.8;

export function computeEvCostGeometry(input: EvCostInput, compact: boolean): EvCostGeometry {
  const width = compact ? 350 : 640;
  const fontSize = compact ? 10.5 : 12;
  const headerFontSize = compact ? 9.5 : 10.5;
  const padX = compact ? 6 : 10;
  const totals = computeEvFiveYearTotals(input);
  const timeline = computeEvPaybackTimeline(input);
  const usd = (v: number) => `$${Math.round(nonNegative(v)).toLocaleString("en-US")}`;
  const scaleMax = Math.max(1, totals.evTotalUsd, totals.gasFuelUsd);

  const layout = layoutBarGroups(
    [
      {
        id: "one-year",
        header: "FUEL COST · 1 YEAR",
        scaleMax,
        rows: [
          { id: "y1-ev", label: "Home EV", segments: [{ value: input.annualEvFuelCostUsd, fill: CHART_EMERALD }], valueLabel: usd(input.annualEvFuelCostUsd) },
          { id: "y1-gas", label: "Gasoline", segments: [{ value: input.annualGasFuelCostUsd, fill: CHART_SLATE }], valueLabel: usd(input.annualGasFuelCostUsd) },
        ],
      },
      {
        id: "five-year",
        header: `${EV_COST_HORIZON_YEARS} YEARS · FUEL + NET CHARGER INSTALL`,
        scaleMax,
        rows: [
          {
            id: "y5-ev",
            label: "Home EV",
            segments: [
              { value: totals.evFuelUsd, fill: CHART_EMERALD },
              { value: totals.chargerUsd, fill: CHART_AMBER },
            ],
            valueLabel: usd(totals.evTotalUsd),
          },
          { id: "y5-gas", label: "Gasoline", segments: [{ value: totals.gasFuelUsd, fill: CHART_SLATE }], valueLabel: usd(totals.gasFuelUsd) },
        ],
      },
    ],
    {
      width,
      top: 4,
      padLeft: padX,
      padRight: padX,
      fontSize,
      headerFontSize,
      headerHeight: compact ? 20 : 22,
      rowHeight: compact ? 22 : 24,
      barHeight: compact ? 12 : 14,
      groupGap: compact ? 10 : 12,
    },
  );

  const labels: SvgLabel[] = [...layout.labels];

  // Payback timeline: header → badge → track → tick labels, each on its own line.
  const timelineTop = layout.bottom + (compact ? 14 : 16);
  labels.push({
    id: "timeline-header",
    text: "NET CHARGER PAYBACK TIMELINE",
    x: padX,
    y: timelineTop + headerFontSize,
    anchor: "start",
    fontSize: headerFontSize,
    fill: CHART_MUTED,
    weight: 600,
    letterSpacingEm: 0.06,
  });

  const trackX = padX + (compact ? 4 : 6);
  const trackW = width - 2 * trackX;
  const badgeFontSize = compact ? 10 : 11;
  const badgeH = 22;
  const badgeY = timelineTop + headerFontSize + 8;
  const trackY = badgeY + badgeH + 8;
  const trackH = compact ? 10 : 12;
  const xOfMonth = (month: number) => trackX + (clampNumber(month, 0, timeline.horizonMonths) / timeline.horizonMonths) * trackW;
  const markerX = timeline.markerMonth !== null ? xOfMonth(timeline.markerMonth) : null;

  const badgeW = estimateTextWidth(timeline.badgeText, badgeFontSize, BADGE_LETTER_SPACING_EM) + 22;
  const badgeAnchor = markerX ?? trackX + trackW / 2;
  const badgeX = clampNumber(badgeAnchor - badgeW / 2, padX, Math.max(padX, width - padX - badgeW));
  const badgeFill =
    timeline.status === "within" ? CHART_INK : timeline.status === "immediate" ? CHART_EMERALD : CHART_CORAL;
  labels.push({
    id: "payback-badge",
    text: timeline.badgeText,
    x: badgeX + badgeW / 2,
    y: badgeY + badgeH / 2 + 3.6,
    anchor: "middle",
    fontSize: badgeFontSize,
    fill: timeline.status === "within" ? "#F59E0B" : "#FFFFFF",
    weight: 600,
    letterSpacingEm: BADGE_LETTER_SPACING_EM,
  });

  const ticks: Array<{ month: number; x: number }> = [];
  for (let month = 0; month <= timeline.horizonMonths; month += timeline.tickEveryMonths) {
    ticks.push({ month, x: xOfMonth(month) });
  }
  const tickY = trackY + trackH + 4 + fontSize + 2;
  ticks.forEach((tick) => {
    const isFirst = tick.month === 0;
    const isLast = tick.month === timeline.horizonMonths;
    labels.push({
      id: `month-${tick.month}`,
      text: isFirst ? "Day 0" : `Yr ${tick.month / 12}`,
      x: tick.x,
      y: tickY,
      anchor: isFirst ? "start" : isLast ? "end" : "middle",
      fontSize,
      fill: CHART_MUTED,
    });
  });

  // Amber = still recovering the install: up to the marker, or the whole track when it never pays back in time.
  const recoverWidth = timeline.status === "beyond" ? trackW : timeline.status === "within" ? (markerX as number) - trackX : 0;
  const showMarker = timeline.status === "within" && markerX !== null;

  return {
    width,
    height: Math.ceil(tickY + fontSize * 0.26 + 6),
    totals,
    timeline,
    layout,
    track: { x: trackX, y: trackY, width: trackW, height: trackH, recoverWidth, markerX: showMarker ? markerX : null, ticks },
    obstacles: showMarker
      ? [{
          id: "payback-ring",
          left: (markerX as number) - PAYBACK_RING_HALF,
          right: (markerX as number) + PAYBACK_RING_HALF,
          top: trackY + trackH / 2 - PAYBACK_RING_HALF,
          bottom: trackY + trackH / 2 + PAYBACK_RING_HALF,
        }]
      : [],
    badge: {
      x: badgeX,
      y: badgeY,
      width: badgeW,
      height: badgeH,
      fill: badgeFill,
      pointerX: showMarker ? clampNumber(markerX as number, badgeX + 8, badgeX + badgeW - 8) : null,
    },
    labels,
  };
}
