import type { HeatPumpComparisonResult } from "@/lib/energy/heat-pump";
import {
  CHART_AMBER_DEEP,
  CHART_CORAL,
  CHART_EMERALD,
  CHART_INK,
  CHART_MUTED,
  CHART_SLATE,
  CHART_AMBER,
  clampNumber,
  estimateTextWidth,
  fmtUsdAxis,
  fmtUsdCompact,
  layoutBarGroups,
  niceStep,
  nonNegative,
  type BarLayout,
  type SvgLabel,
} from "./svg-labels";

/**
 * Pure geometry for the heat-pump payback visuals. It re-plots numbers the calculator engine already
 * produced (`calculateHeatPumpComparison`) and never feeds a value back into it.
 */

export const HP_CHART_HORIZON_YEARS = 15;
/** Mirrors the 2.5%/yr energy inflation the engine applies to `cumulative15YrUsd`. */
export const HP_ENERGY_ESCALATION = 1.025;
/** Mirrors the engine's U.S. grid-average factor behind `annualCo2SavingsVsPropaneLbs`. */
export const GRID_LB_CO2_PER_KWH = 0.82;

export type HeatPumpBaseline = "nat-gas" | "propane";

export const HEAT_PUMP_BASELINE_META: Record<HeatPumpBaseline, { tag: string; name: string; color: string }> = {
  "nat-gas": { tag: "Gas", name: "Gas furnace", color: CHART_SLATE },
  propane: { tag: "LP", name: "Propane furnace", color: CHART_AMBER },
};

export interface HeatPumpPaybackChartInput {
  netUpgradeCostUsd: number;
  annualHeatPumpUsd: number;
  annualBaselineUsd: number;
  baseline: HeatPumpBaseline;
}

export function heatPumpChartInputFromResult(
  result: HeatPumpComparisonResult,
  baseline: HeatPumpBaseline,
): HeatPumpPaybackChartInput {
  return {
    netUpgradeCostUsd: result.netUpgradeCostUsd,
    annualHeatPumpUsd: result.annualCostUsd.heatPump,
    annualBaselineUsd: baseline === "propane" ? result.annualCostUsd.propane : result.annualCostUsd.natGas,
    baseline,
  };
}

export interface CumulativeCostPoint {
  year: number;
  /** Net installed cost after rebates + cumulative heat-pump electricity. */
  heatPumpUsd: number;
  /** Cumulative furnace fuel (the existing furnace has no upfront cost in the calculator's model). */
  baselineUsd: number;
}

/**
 * Year-0..15 cumulative total cost. Operating cost accrues exactly like the engine's
 * `cumulative15YrUsd` loop (year n spends annual × 1.025ⁿ⁻¹), so the year-15 points equal
 * `netUpgradeCostUsd + cumulative15YrUsd.heatPump` and `cumulative15YrUsd.<baseline>`.
 */
export function buildCumulativeCostSeries(input: {
  netUpgradeCostUsd: number;
  annualHeatPumpUsd: number;
  annualBaselineUsd: number;
}): CumulativeCostPoint[] {
  const net = nonNegative(input.netUpgradeCostUsd);
  const annualHp = nonNegative(input.annualHeatPumpUsd);
  const annualBase = nonNegative(input.annualBaselineUsd);
  const points: CumulativeCostPoint[] = [{ year: 0, heatPumpUsd: net, baselineUsd: 0 }];
  let cumHp = 0;
  let cumBase = 0;
  for (let yr = 0; yr < HP_CHART_HORIZON_YEARS; yr += 1) {
    const f = HP_ENERGY_ESCALATION ** yr;
    cumHp += annualHp * f;
    cumBase += annualBase * f;
    points.push({ year: yr + 1, heatPumpUsd: net + cumHp, baselineUsd: cumBase });
  }
  return points;
}

export type BreakEvenStatus = "immediate" | "crossover" | "beyond-horizon" | "never";

export interface BreakEven {
  status: BreakEvenStatus;
  /** Fractional year where the plotted curves cross (crossover only). */
  year: number | null;
  /** Cumulative cost at the crossing (crossover only). */
  costUsd: number | null;
}

/**
 * Where the two plotted curves meet.
 * - `immediate`: nothing to recover (net install is $0) and the heat pump is cheaper to run.
 * - `crossover`: curves cross inside the horizon; `year` is linearly interpolated within that year.
 * - `beyond-horizon`: the heat pump is cheaper to run, but the gap has not closed by year 15.
 * - `never`: the heat pump is not cheaper to run, so the curves can never cross.
 */
export function findBreakEven(series: CumulativeCostPoint[]): BreakEven {
  const first = series[0];
  if (!first || series.length < 2) return { status: "never", year: null, costUsd: null };
  const second = series[1];
  // Year-1 spend is the un-escalated annual cost, so this is the engine's `annualSavingsVs…Usd` sign.
  const annualSavings = second.baselineUsd - (second.heatPumpUsd - first.heatPumpUsd);
  if (!(annualSavings > 0)) return { status: "never", year: null, costUsd: null };
  if (first.heatPumpUsd <= 0) return { status: "immediate", year: 0, costUsd: 0 };

  for (let i = 1; i < series.length; i += 1) {
    const prev = series[i - 1];
    const curr = series[i];
    const gapPrev = prev.heatPumpUsd - prev.baselineUsd;
    const gapCurr = curr.heatPumpUsd - curr.baselineUsd;
    if (gapCurr <= 0) {
      const span = gapPrev - gapCurr;
      const t = span > 0 ? clampNumber(gapPrev / span, 0, 1) : 0;
      return {
        status: "crossover",
        year: prev.year + t,
        costUsd: prev.heatPumpUsd + (curr.heatPumpUsd - prev.heatPumpUsd) * t,
      };
    }
  }
  return { status: "beyond-horizon", year: null, costUsd: null };
}

export function breakEvenBadgeText(breakEven: BreakEven): string {
  if (breakEven.status === "crossover") return `BREAK-EVEN · YR ${(breakEven.year as number).toFixed(1)}`;
  if (breakEven.status === "immediate") return "IMMEDIATE SAVINGS";
  return `NO PAYBACK WITHIN ${HP_CHART_HORIZON_YEARS} YR`;
}

export interface HeatPumpPaybackGeometry {
  width: number;
  height: number;
  fontSize: number;
  plot: { left: number; right: number; top: number; bottom: number };
  series: CumulativeCostPoint[];
  breakEven: BreakEven;
  yMax: number;
  yTicks: Array<{ value: number; y: number }>;
  xTicks: Array<{ year: number; x: number }>;
  heatPumpPath: string;
  baselinePath: string;
  /** Closed polygon between the two curves (clip it left / right of `splitX` for the two tints). */
  gapAreaPath: string;
  /** x where the tint flips from "still recovering" to "ahead"; plot.left = all ahead, plot.right = all behind. */
  splitX: number;
  marker: { x: number; y: number } | null;
  badge: { x: number; y: number; width: number; height: number; fill: string; textFill: string; pointerX: number | null };
  endPoints: { heatPump: { x: number; y: number }; baseline: { x: number; y: number } };
  selected: { year: number; x: number; heatPumpY: number; baselineY: number; heatPumpUsd: number; baselineUsd: number };
  columnWidth: number;
  labels: SvgLabel[];
  xOf: (year: number) => number;
  yOf: (usd: number) => number;
}

const BADGE_LETTER_SPACING_EM = 0.04;

export function computeHeatPumpPaybackGeometry(
  input: HeatPumpPaybackChartInput,
  selectedYear: number,
  compact: boolean,
): HeatPumpPaybackGeometry {
  const width = compact ? 350 : 640;
  const height = compact ? 268 : 322;
  const pad = compact
    ? { top: 40, right: 74, bottom: 30, left: 50 }
    : { top: 44, right: 90, bottom: 36, left: 58 };
  const fontSize = compact ? 10.5 : 12;
  const endFontSize = compact ? 10 : 11.5;
  const plot = { left: pad.left, right: width - pad.right, top: pad.top, bottom: height - pad.bottom };
  const plotW = plot.right - plot.left;
  const plotH = plot.bottom - plot.top;

  const series = buildCumulativeCostSeries(input);
  const breakEven = findBreakEven(series);
  const last = series[series.length - 1];
  const meta = HEAT_PUMP_BASELINE_META[input.baseline] ?? HEAT_PUMP_BASELINE_META["nat-gas"];

  const rawMax = Math.max(100, last.heatPumpUsd, last.baselineUsd);
  const step = niceStep(rawMax / (compact ? 4 : 5));
  const yMax = Math.max(step, Math.ceil((rawMax * 1.02) / step) * step);
  const xOf = (year: number) => plot.left + (clampNumber(year, 0, HP_CHART_HORIZON_YEARS) / HP_CHART_HORIZON_YEARS) * plotW;
  const yOf = (usd: number) => plot.top + ((yMax - clampNumber(usd, 0, yMax)) / yMax) * plotH;

  const yTicks: Array<{ value: number; y: number }> = [];
  for (let t = 0; t <= yMax + step / 2; t += step) yTicks.push({ value: t, y: yOf(t) });
  const xTicks = [0, 3, 6, 9, 12, 15].map((year) => ({ year, x: xOf(year) }));

  const toPath = (pick: (p: CumulativeCostPoint) => number) =>
    series.map((p, i) => `${i === 0 ? "M" : "L"}${xOf(p.year).toFixed(1)},${yOf(pick(p)).toFixed(1)}`).join(" ");
  const heatPumpPath = toPath((p) => p.heatPumpUsd);
  const baselinePath = toPath((p) => p.baselineUsd);
  const gapAreaPath = `${heatPumpPath} ${[...series]
    .reverse()
    .map((p) => `L${xOf(p.year).toFixed(1)},${yOf(p.baselineUsd).toFixed(1)}`)
    .join(" ")} Z`;

  const marker =
    breakEven.status === "crossover"
      ? { x: xOf(breakEven.year as number), y: yOf(breakEven.costUsd as number) }
      : null;
  const splitX =
    breakEven.status === "crossover"
      ? (marker as { x: number }).x
      : breakEven.status === "immediate"
        ? plot.left
        : plot.right;

  const labels: SvgLabel[] = [];

  yTicks.forEach((tick, i) => {
    labels.push({
      id: `y-${i}`,
      text: fmtUsdAxis(tick.value),
      x: plot.left - 8,
      y: tick.y + fontSize * 0.36,
      anchor: "end",
      fontSize,
      fill: tick.value === 0 ? CHART_INK : CHART_MUTED,
      weight: tick.value === 0 ? 600 : 400,
    });
  });
  xTicks.forEach((tick) => {
    const edge = tick.year === 0 || tick.year === HP_CHART_HORIZON_YEARS;
    labels.push({
      id: `x-${tick.year}`,
      text: compact && !edge ? String(tick.year) : `Yr ${tick.year}`,
      x: tick.x,
      y: plot.bottom + 4 + fontSize + 3,
      anchor: tick.year === 0 ? "start" : "middle",
      fontSize,
      fill: CHART_MUTED,
    });
  });

  // Year-15 totals in the right gutter, nudged apart when the curves finish close together.
  const endX = plot.right + 8;
  // 1.4em keeps the two line boxes (not just the ink) apart in every browser's font metrics.
  const endGap = endFontSize * 1.4;
  const minEndY = plot.top + endFontSize;
  const maxEndY = plot.bottom;
  const heatPumpOnTop = last.heatPumpUsd >= last.baselineUsd;
  let hpEndY = yOf(last.heatPumpUsd) + endFontSize * 0.36;
  let baseEndY = yOf(last.baselineUsd) + endFontSize * 0.36;
  let topY = heatPumpOnTop ? hpEndY : baseEndY;
  let bottomY = heatPumpOnTop ? baseEndY : hpEndY;
  if (bottomY - topY < endGap) {
    const mid = (topY + bottomY) / 2;
    topY = mid - endGap / 2;
    bottomY = mid + endGap / 2;
  }
  if (topY < minEndY) {
    bottomY += minEndY - topY;
    topY = minEndY;
  }
  if (bottomY > maxEndY) {
    topY -= bottomY - maxEndY;
    bottomY = maxEndY;
  }
  hpEndY = heatPumpOnTop ? topY : bottomY;
  baseEndY = heatPumpOnTop ? bottomY : topY;
  labels.push({
    id: "end-heat-pump",
    text: `HP ${fmtUsdCompact(last.heatPumpUsd)}`,
    x: endX,
    y: hpEndY,
    anchor: "start",
    fontSize: endFontSize,
    fill: CHART_EMERALD,
    weight: 700,
  });
  labels.push({
    id: "end-baseline",
    text: `${meta.tag} ${fmtUsdCompact(last.baselineUsd)}`,
    x: endX,
    y: baseEndY,
    anchor: "start",
    fontSize: endFontSize,
    fill: input.baseline === "propane" ? CHART_AMBER_DEEP : CHART_SLATE,
    weight: 700,
  });

  // Day-0 net install annotation. Both curves only ever rise, so across the label's width the heat-pump
  // line is highest at the label's right edge and the furnace line is too: sit just below the heat-pump
  // start when the furnace curve leaves room there, otherwise float just above the heat-pump line.
  const net = series[0].heatPumpUsd;
  if (net > 0) {
    const text = `Net install ${fmtUsdCompact(net)}`;
    const x0 = plot.left + 8;
    const x1 = x0 + estimateTextWidth(text, fontSize);
    const valueAtX = (x: number, pick: (p: CumulativeCostPoint) => number) => {
      const year = clampNumber(((x - plot.left) / plotW) * HP_CHART_HORIZON_YEARS, 0, HP_CHART_HORIZON_YEARS);
      const i = Math.min(HP_CHART_HORIZON_YEARS - 1, Math.floor(year));
      return pick(series[i]) + (pick(series[i + 1]) - pick(series[i])) * (year - i);
    };
    const ascent = fontSize * 0.82;
    const descent = fontSize * 0.26;
    const below = yOf(net) + 5 + ascent;
    const belowLimit = Math.min(plot.bottom - 3, yOf(valueAtX(x1, (p) => p.baselineUsd)) - 5);
    const above = yOf(valueAtX(x1, (p) => p.heatPumpUsd)) - 6 - descent;
    const y = below + descent <= belowLimit ? below : clampNumber(above, plot.top + 2 + ascent, plot.bottom - 3 - descent);
    labels.push({ id: "net-install", text, x: x0, y, anchor: "start", fontSize, fill: CHART_AMBER_DEEP, weight: 600, halo: true });
  }

  // Status badge above the plot, centred on the crossing when there is one.
  const badgeText = breakEvenBadgeText(breakEven);
  const badgeFontSize = compact ? 10 : 11;
  const badgeW = estimateTextWidth(badgeText, badgeFontSize, BADGE_LETTER_SPACING_EM) + 22;
  const badgeH = 22;
  const badgeY = 8;
  const badgeAnchorX = marker ? marker.x : breakEven.status === "immediate" ? plot.left : plot.right;
  const badgeX = clampNumber(badgeAnchorX - badgeW / 2, 4, Math.max(4, width - 4 - badgeW));
  const badgeFill =
    breakEven.status === "crossover" ? CHART_INK : breakEven.status === "immediate" ? CHART_EMERALD : CHART_CORAL;
  const badgeTextFill = breakEven.status === "crossover" ? "#F59E0B" : "#FFFFFF";
  labels.push({
    id: "badge",
    text: badgeText,
    x: badgeX + badgeW / 2,
    y: badgeY + badgeH / 2 + 3.6,
    anchor: "middle",
    fontSize: badgeFontSize,
    fill: badgeTextFill,
    weight: 600,
    letterSpacingEm: BADGE_LETTER_SPACING_EM,
  });

  const safeYear = Math.round(clampNumber(selectedYear, 0, HP_CHART_HORIZON_YEARS));
  const sel = series[safeYear];

  return {
    width,
    height,
    fontSize,
    plot,
    series,
    breakEven,
    yMax,
    yTicks,
    xTicks,
    heatPumpPath,
    baselinePath,
    gapAreaPath,
    splitX,
    marker,
    badge: {
      x: badgeX,
      y: badgeY,
      width: badgeW,
      height: badgeH,
      fill: badgeFill,
      textFill: badgeTextFill,
      pointerX: marker ? clampNumber(marker.x, badgeX + 8, badgeX + badgeW - 8) : null,
    },
    endPoints: {
      heatPump: { x: xOf(last.year), y: yOf(last.heatPumpUsd) },
      baseline: { x: xOf(last.year), y: yOf(last.baselineUsd) },
    },
    selected: {
      year: sel.year,
      x: xOf(sel.year),
      heatPumpY: yOf(sel.heatPumpUsd),
      baselineY: yOf(sel.baselineUsd),
      heatPumpUsd: sel.heatPumpUsd,
      baselineUsd: sel.baselineUsd,
    },
    columnWidth: plotW / HP_CHART_HORIZON_YEARS,
    labels,
    xOf,
    yOf,
  };
}

/* ------------------------------------------------------------------------------------------------
 * Annual operating cost + CO₂ bars
 * ---------------------------------------------------------------------------------------------- */

export interface HeatPumpAnnualBarsInput {
  annualCostUsd: { heatPump: number; natGas: number; propane: number };
  annualHeatPumpKwh: number;
  annualCo2SavingsVsPropaneLbs: number;
}

export interface HeatPumpCo2 {
  heatPumpLbs: number;
  propaneLbs: number;
}

/**
 * Splits the engine's single `annualCo2SavingsVsPropaneLbs` figure back into its two sides: the heat
 * pump's grid emissions (kWh × 0.82 lb) and the propane furnace's (heat pump + the engine's saving).
 */
export function deriveHeatPumpCo2(input: { annualHeatPumpKwh: number; annualCo2SavingsVsPropaneLbs: number }): HeatPumpCo2 {
  const heatPumpLbs = Math.round(nonNegative(input.annualHeatPumpKwh) * GRID_LB_CO2_PER_KWH);
  const savings = Number.isFinite(input.annualCo2SavingsVsPropaneLbs) ? input.annualCo2SavingsVsPropaneLbs : 0;
  return { heatPumpLbs, propaneLbs: Math.max(0, heatPumpLbs + Math.round(savings)) };
}

export interface HeatPumpAnnualBarsGeometry {
  width: number;
  height: number;
  layout: BarLayout;
  co2: HeatPumpCo2;
  labels: SvgLabel[];
}

export function computeHeatPumpAnnualBarsGeometry(
  input: HeatPumpAnnualBarsInput,
  compact: boolean,
): HeatPumpAnnualBarsGeometry {
  const width = compact ? 350 : 640;
  const fontSize = compact ? 10.5 : 12;
  const co2 = deriveHeatPumpCo2(input);
  const usd = (v: number) => `$${Math.round(nonNegative(v)).toLocaleString("en-US")}/yr`;
  const lbs = (v: number) => `${Math.round(nonNegative(v)).toLocaleString("en-US")} lb`;

  const layout = layoutBarGroups(
    [
      {
        id: "cost",
        header: "ANNUAL OPERATING COST · TODAY'S PRICES",
        rows: [
          { id: "cost-heat-pump", label: "Heat pump", segments: [{ value: input.annualCostUsd.heatPump, fill: CHART_EMERALD }], valueLabel: usd(input.annualCostUsd.heatPump) },
          { id: "cost-nat-gas", label: "Nat. gas", segments: [{ value: input.annualCostUsd.natGas, fill: CHART_SLATE }], valueLabel: usd(input.annualCostUsd.natGas) },
          { id: "cost-propane", label: "Propane", segments: [{ value: input.annualCostUsd.propane, fill: CHART_AMBER }], valueLabel: usd(input.annualCostUsd.propane) },
        ],
      },
      {
        id: "co2",
        header: "CO₂ PER YEAR · HEAT PUMP VS PROPANE",
        rows: [
          { id: "co2-heat-pump", label: "Heat pump", segments: [{ value: co2.heatPumpLbs, fill: CHART_EMERALD }], valueLabel: lbs(co2.heatPumpLbs) },
          { id: "co2-propane", label: "Propane", segments: [{ value: co2.propaneLbs, fill: CHART_AMBER }], valueLabel: lbs(co2.propaneLbs) },
        ],
      },
    ],
    {
      width,
      top: 4,
      padLeft: compact ? 6 : 10,
      padRight: compact ? 6 : 10,
      fontSize,
      headerFontSize: compact ? 9.5 : 10.5,
      headerHeight: compact ? 20 : 22,
      rowHeight: compact ? 22 : 24,
      barHeight: compact ? 12 : 14,
      groupGap: compact ? 12 : 14,
    },
  );

  return { width, height: Math.ceil(layout.bottom + 6), layout, co2, labels: layout.labels };
}
