import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  AUTONOMY_DISPLAY_CAP_HOURS,
  BATTERY_UNIT_CONTINUOUS_KW,
  BATTERY_UNIT_KWH,
  BATTERY_UNIT_SURGE_KW,
  batteryStackInputFromResult,
  computeBatteryAutonomy,
  computeBatteryLoadPanelGeometry,
  computeBatteryStackGeometry,
  computeLoadAllocation,
  fmtAutonomy,
  GAUGE_MARKER_DROP,
  GAUGE_MARKER_RISE,
  shortLoadLabel,
  type BatteryStackInput,
} from "@/components/charts/battery-backup-geometry";
import {
  chargeTimeLabel,
  computeEvChargeTimeGeometry,
  computeEvChargeTimes,
  computeEvCostGeometry,
  computeEvFiveYearTotals,
  computeEvPaybackTimeline,
  evChargeTimeInputFromResult,
  evCostInputFromResult,
  fitsOvernight,
  hoursAxis,
  LEVEL1_KW,
  nightsNeeded,
  OVERNIGHT_WINDOW_HOURS,
  type EvCostInput,
} from "@/components/charts/ev-charger-comparison-geometry";
import {
  breakEvenBadgeText,
  buildCumulativeCostSeries,
  computeHeatPumpAnnualBarsGeometry,
  computeHeatPumpPaybackGeometry,
  deriveHeatPumpCo2,
  findBreakEven,
  GRID_LB_CO2_PER_KWH,
  heatPumpChartInputFromResult,
  HP_CHART_HORIZON_YEARS,
  HP_ENERGY_ESCALATION,
  MARKER_RING_HALF,
  type HeatPumpBaseline,
  type HeatPumpPaybackChartInput,
} from "@/components/charts/heat-pump-payback-geometry";
import {
  boxesOverlap,
  clampAnchorX,
  estimateTextWidth,
  fmtUsdAxis,
  fmtUsdCompact,
  labelBox,
  labelLineBox,
  layoutBarGroups,
  niceStep,
  type Obstacle,
  type SvgLabel,
} from "@/components/charts/svg-labels";
import { calculateBatterySizing, DEFAULT_BACKUP_LOADS, type BatterySizingInput } from "@/lib/energy/battery-backup";
import { ALL_STATES, type ClimateZone } from "@/lib/energy/benchmarks";
import { calculateEvChargerCost, CIRCUIT_TIERS, type ChargerCircuitTier, type EvChargerInput } from "@/lib/energy/ev-charger";
import { calculateHeatPumpComparison, type HeatPumpComparisonInput, type InsulationLevel } from "@/lib/energy/heat-pump";
import { PROPANE_BTU_PER_GALLON } from "@/lib/energy/propane";

const EPS = 0.01;

type Where = string | (() => string);
const say = (where: Where) => (typeof where === "function" ? where() : where);

/** Hot-loop assertion: a plain branch, so sweeping thousands of geometries stays fast. */
function must(condition: boolean, where: Where, detail = ""): void {
  if (!condition) expect.fail(`${say(where)}${detail ? ` — ${detail}` : ""}`);
}

/** Every label box sits inside the viewBox (X and Y) and every coordinate is finite. */
function expectLabelsContained(labels: SvgLabel[], width: number, height: number, where: Where) {
  must(Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0, where, "viewBox is not finite");
  for (const label of labels) {
    const box = labelBox(label);
    const at = () => `label=${label.id} "${label.text}" box=${JSON.stringify(box)} in ${width}×${height}`;
    must([box.left, box.right, box.top, box.bottom].every(Number.isFinite), where, `non-finite ${at()}`);
    must(box.left >= -EPS && box.right <= width + EPS, where, `clipped on X: ${at()}`);
    must(box.top >= -EPS && box.bottom <= height + EPS, where, `clipped on Y: ${at()}`);
    must(!/NaN|Infinity|undefined/.test(label.text), where, `bad text: ${at()}`);
    must(label.text.length > 0 && label.fontSize >= 9, where, `empty or tiny text: ${at()}`);
  }
}

/** No two label boxes intersect. */
function expectNoLabelOverlap(labels: SvgLabel[], where: Where) {
  const boxes = labels.map(labelBox);
  for (let i = 0; i < labels.length; i += 1) {
    for (let j = i + 1; j < labels.length; j += 1) {
      must(
        !boxesOverlap(boxes[i], boxes[j]),
        where,
        `"${labels[i].text}" (${labels[i].id}) overlaps "${labels[j].text}" (${labels[j].id})`,
      );
    }
  }
}

/**
 * No label's full line box touches a non-text mark (marker ring, pointer, limit tick), and every such
 * mark is itself inside the viewBox. Text-vs-text checks alone cannot see this class of collision.
 */
function expectLabelsClearOfObstacles(labels: SvgLabel[], obstacles: Obstacle[], width: number, height: number, where: Where) {
  for (const obstacle of obstacles) {
    must([obstacle.left, obstacle.right, obstacle.top, obstacle.bottom].every(Number.isFinite), where, `non-finite obstacle ${obstacle.id}`);
    must(obstacle.top >= -EPS && obstacle.bottom <= height + EPS, where, `obstacle ${obstacle.id} clipped on Y`);
    must(obstacle.right > 0 && obstacle.left < width, where, `obstacle ${obstacle.id} outside the frame`);
    for (const label of labels) {
      must(
        !boxesOverlap(labelLineBox(label), obstacle),
        where,
        `"${label.text}" (${label.id}) line box ${JSON.stringify(labelLineBox(label))} touches ${obstacle.id} ${JSON.stringify(obstacle)}`,
      );
    }
  }
}

function expectUniqueIds(labels: SvgLabel[], where: Where) {
  must(new Set(labels.map((l) => l.id)).size === labels.length, where, "duplicate label ids");
}

describe("shared SVG label + bar layout primitives", () => {
  it("estimates monospace boxes for each anchor and detects overlap", () => {
    expect(estimateTextWidth("abcd", 10)).toBeCloseTo(24.8, 6);
    expect(estimateTextWidth("CO₂", 10)).toBeCloseTo(18.6, 6);
    const base = { id: "a", text: "abcd", y: 50, fontSize: 10, fill: "#000" } as const;
    const start = labelBox({ ...base, x: 100, anchor: "start" });
    const middle = labelBox({ ...base, x: 100, anchor: "middle" });
    const end = labelBox({ ...base, x: 100, anchor: "end" });
    expect([start.left, start.right]).toEqual([100, 124.8]);
    expect(middle.left).toBeCloseTo(87.6, 6);
    expect(end.right).toBe(100);
    expect(start.top).toBeLessThan(50);
    expect(start.bottom).toBeGreaterThan(50);
    expect(boxesOverlap(start, end)).toBe(false);
    expect(boxesOverlap(start, middle)).toBe(true);
    // The line box (what getBBox reports) is taller than the ink box on both sides, same width
    const line = labelLineBox({ ...base, x: 100, anchor: "start" });
    expect(line.top).toBeLessThan(start.top);
    expect(line.bottom).toBeGreaterThan(start.bottom);
    expect([line.left, line.right]).toEqual([start.left, start.right]);
  });

  it("clamps an anchor so the label stays inside its lane", () => {
    const w = estimateTextWidth("OVERNIGHT", 10);
    expect(clampAnchorX(2, "OVERNIGHT", 10, "middle", 0, 200)).toBeCloseTo(w / 2, 6);
    expect(clampAnchorX(500, "OVERNIGHT", 10, "middle", 0, 200)).toBeCloseTo(200 - w / 2, 6);
    expect(clampAnchorX(100, "OVERNIGHT", 10, "middle", 0, 200)).toBe(100);
    expect(clampAnchorX(500, "OVERNIGHT", 10, "end", 0, 200)).toBe(200);
    expect(clampAnchorX(-9, "OVERNIGHT", 10, "start", 4, 200)).toBe(4);
    // Lane narrower than the text: pin to the left edge instead of producing NaN
    expect(clampAnchorX(50, "OVERNIGHT", 10, "start", 10, 20)).toBe(10);
  });

  it("formats money within a 6-glyph budget for any magnitude", () => {
    expect(fmtUsdCompact(0)).toBe("$0");
    expect(fmtUsdCompact(556)).toBe("$556");
    expect(fmtUsdCompact(999.4)).toBe("$999");
    expect(fmtUsdCompact(999.6)).toBe("$1.00k");
    expect(fmtUsdCompact(4123)).toBe("$4.12k");
    expect(fmtUsdCompact(41_230)).toBe("$41.2k");
    expect(fmtUsdCompact(99_960)).toBe("$100k");
    expect(fmtUsdCompact(152_400)).toBe("$152k");
    expect(fmtUsdCompact(999_600)).toBe("$1.00M");
    expect(fmtUsdCompact(1_520_000)).toBe("$1.52M");
    expect(fmtUsdCompact(Number.NaN)).toBe("$0");
    for (let exp = 0; exp <= 11; exp += 0.01) {
      const text = fmtUsdCompact(10 ** exp);
      expect(Array.from(text).length, text).toBeLessThanOrEqual(6);
    }
    expect(fmtUsdAxis(0)).toBe("$0");
    expect(fmtUsdAxis(250)).toBe("$250");
    expect(fmtUsdAxis(12_500)).toBe("$12.5k");
    expect(fmtUsdAxis(100_000)).toBe("$100k");
    expect(fmtUsdAxis(1_250_000)).toBe("$1.25M");
    expect(niceStep(0)).toBe(1);
    expect(niceStep(Number.NaN)).toBe(1);
    expect(niceStep(23)).toBe(25);
    expect(niceStep(7300)).toBe(10_000);
    expect(niceStep(0.3)).toBeCloseTo(0.5, 9);
  });

  it("reserves the value column so the longest label never leaves the frame", () => {
    const opts = { width: 350, top: 4, padLeft: 6, padRight: 6, fontSize: 10.5, headerFontSize: 9.5, headerHeight: 20, rowHeight: 22, barHeight: 12, groupGap: 10 };
    const layout = layoutBarGroups(
      [
        {
          id: "g",
          header: "GROUP",
          rows: [
            { id: "small", label: "Small", segments: [{ value: 1, fill: "#000" }], valueLabel: "a very long value label" },
            { id: "big", label: "Biggest row", segments: [{ value: 600, fill: "#000" }, { value: 400, fill: "#111" }], valueLabel: "$1" },
            { id: "zero", label: "Zero", segments: [{ value: 0, fill: "#000" }], valueLabel: "$0" },
            { id: "bad", label: "Bad", segments: [{ value: Number.NaN, fill: "#000" }, { value: -5, fill: "#000" }], valueLabel: "—" },
          ],
        },
      ],
      opts,
    );
    expectLabelsContained(layout.labels, 350, layout.bottom, "bar layout");
    expectNoLabelOverlap(layout.labels, "bar layout");
    // The full-scale row fills the bar lane exactly; its two segments keep their 60/40 split
    const big = layout.rects.filter((r) => r.id.startsWith("big-seg"));
    expect(big).toHaveLength(2);
    expect(big[0].width + big[1].width).toBeCloseTo(layout.barMaxWidth, 6);
    expect(big[0].width / big[1].width).toBeCloseTo(1.5, 6);
    expect(big[1].x).toBeCloseTo(big[0].x + big[0].width, 6);
    // A tiny-but-positive value still paints a visible sliver; zero / invalid paints nothing
    expect(layout.rects.find((r) => r.id === "small-seg-0")?.width).toBe(2);
    expect(layout.rects.some((r) => r.id.startsWith("zero-seg") || r.id.startsWith("bad-seg"))).toBe(false);
    for (const rect of layout.rects) {
      expect(rect.x).toBeGreaterThanOrEqual(layout.barX - EPS);
      expect(rect.x + rect.width).toBeLessThanOrEqual(layout.barX + layout.barMaxWidth + EPS);
    }
    // Default placement prints each value right after its own bar
    for (const row of layout.rows) {
      const value = layout.labels.find((l) => l.id === `${row.id}-value`);
      expect(value?.anchor).toBe("start");
      expect(value?.x).toBeCloseTo(row.barEndX + 6, 9);
    }
    // An explicit scale wins over the row maximum
    const scaled = layoutBarGroups(
      [{ id: "g", header: "G", scaleMax: 200, rows: [{ id: "r", label: "R", segments: [{ value: 50, fill: "#000" }], valueLabel: "50" }] }],
      opts,
    );
    expect(scaled.rects[0].width).toBeCloseTo(scaled.barMaxWidth / 4, 6);
  });
});

/* ------------------------------------------------------------------------------------------------ */

const HP_BASE: HeatPumpComparisonInput = {
  stateCode: "ME",
  homeSqft: 2100,
  climateZone: "cold",
  insulation: "average",
  electricityCentsKwh: 27,
  natGasUsdTherm: 2.1,
  propaneUsdGal: 3.4,
  heatPumpHspf2: 9.2,
  gasFurnaceAfuePct: 85,
  propaneFurnaceAfuePct: 85,
  heatPumpUpgradeCostUsd: 14_500,
  stateUtilityRebateUsd: 3000,
};

function hpSweep(): HeatPumpComparisonInput[] {
  const cases: HeatPumpComparisonInput[] = [];
  const zones: ClimateZone[] = ["mild", "moderate", "cold", "severe"];
  const insulations: InsulationLevel[] = ["poor", "average", "tight"];
  for (const st of ALL_STATES) {
    cases.push({
      ...HP_BASE,
      stateCode: st.code,
      climateZone: st.climateZone,
      electricityCentsKwh: st.electricityCentsKwh,
      natGasUsdTherm: st.natGasUsdTherm,
      propaneUsdGal: st.propaneUsdGal,
    });
  }
  for (const climateZone of zones) {
    for (const insulation of insulations) {
      for (const homeSqft of [500, 2100, 8000]) {
        for (const electricityCentsKwh of [5, 16, 80]) {
          for (const [cost, rebate] of [[2000, 20_000], [14_500, 0], [45_000, 0], [9000, 9000]] as const) {
            cases.push({
              ...HP_BASE,
              climateZone,
              insulation,
              homeSqft,
              electricityCentsKwh,
              heatPumpUpgradeCostUsd: cost,
              stateUtilityRebateUsd: rebate,
              natGasUsdTherm: electricityCentsKwh === 5 ? 7 : electricityCentsKwh === 80 ? 0.5 : 1.6,
              propaneUsdGal: electricityCentsKwh === 5 ? 9 : electricityCentsKwh === 80 ? 1 : 3.1,
              heatPumpHspf2: electricityCentsKwh === 5 ? 13 : electricityCentsKwh === 80 ? 6.5 : 9.2,
              gasFurnaceAfuePct: electricityCentsKwh === 5 ? 65 : 98,
              propaneFurnaceAfuePct: electricityCentsKwh === 5 ? 65 : 98,
            });
          }
        }
      }
    }
  }
  return cases;
}

describe("HeatPumpPaybackChart geometry", () => {
  it("re-plots the engine's 15-year cumulative totals to the dollar", () => {
    let checked = 0;
    for (const input of hpSweep()) {
      const result = calculateHeatPumpComparison(input);
      for (const baseline of ["nat-gas", "propane"] as HeatPumpBaseline[]) {
        const series = buildCumulativeCostSeries(heatPumpChartInputFromResult(result, baseline));
        const engineBaseline = baseline === "propane" ? result.cumulative15YrUsd.propane : result.cumulative15YrUsd.natGas;
        const annualBaseline = baseline === "propane" ? result.annualCostUsd.propane : result.annualCostUsd.natGas;
        expect(series).toHaveLength(HP_CHART_HORIZON_YEARS + 1);
        expect(series[0]).toEqual({ year: 0, heatPumpUsd: result.netUpgradeCostUsd, baselineUsd: 0 });
        // Year 1 is one un-escalated year of the engine's annual operating cost
        expect(series[1].baselineUsd).toBe(annualBaseline);
        expect(series[1].heatPumpUsd).toBe(result.netUpgradeCostUsd + result.annualCostUsd.heatPump);
        // Year 15 equals the engine's escalated cumulative operating cost (+ net install for the heat pump)
        expect(Math.round(series[15].baselineUsd)).toBe(engineBaseline);
        expect(Math.round(series[15].heatPumpUsd - result.netUpgradeCostUsd)).toBe(result.cumulative15YrUsd.heatPump);
        for (let i = 1; i < series.length; i += 1) {
          expect(series[i].heatPumpUsd).toBeGreaterThanOrEqual(series[i - 1].heatPumpUsd);
          expect(series[i].baselineUsd).toBeGreaterThanOrEqual(series[i - 1].baselineUsd);
        }
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThan(900);
    // Year n spends annual × 1.025^(n−1)
    const s = buildCumulativeCostSeries({ netUpgradeCostUsd: 0, annualHeatPumpUsd: 0, annualBaselineUsd: 1000 });
    expect(s[2].baselineUsd).toBeCloseTo(1000 + 1000 * HP_ENERGY_ESCALATION, 9);
    expect(s[15].baselineUsd).toBeCloseTo((1000 * (HP_ENERGY_ESCALATION ** 15 - 1)) / (HP_ENERGY_ESCALATION - 1), 6);
  });

  it("classifies break-even consistently with the engine's payback sign", () => {
    const tally = { immediate: 0, crossover: 0, "beyond-horizon": 0, never: 0 };
    for (const input of hpSweep()) {
      const result = calculateHeatPumpComparison(input);
      for (const baseline of ["nat-gas", "propane"] as HeatPumpBaseline[]) {
        const chartInput = heatPumpChartInputFromResult(result, baseline);
        const series = buildCumulativeCostSeries(chartInput);
        const be = findBreakEven(series);
        const simple = baseline === "propane" ? result.paybackYearsVsPropane : result.paybackYearsVsGas;
        const savings = baseline === "propane" ? result.annualSavingsVsPropaneUsd : result.annualSavingsVsGasUsd;
        const where = `${JSON.stringify(input)} ${baseline}`;
        tally[be.status] += 1;

        if (simple === null) {
          // Engine: no annual savings → no payback. Chart: curves can never cross.
          expect(be.status, where).toBe("never");
          expect(be.year, where).toBeNull();
          expect(savings, where).toBeLessThanOrEqual(0);
        } else if (result.netUpgradeCostUsd === 0) {
          expect(simple, where).toBe(0);
          expect(be.status, where).toBe("immediate");
        } else {
          expect(["crossover", "beyond-horizon"], where).toContain(be.status);
          const exactSimple = result.netUpgradeCostUsd / savings;
          if (be.status === "crossover") {
            const year = be.year as number;
            expect(year, where).toBeGreaterThan(0);
            expect(year, where).toBeLessThanOrEqual(HP_CHART_HORIZON_YEARS);
            // Escalating savings can only pull the crossing earlier than the flat-price simple payback
            expect(year, where).toBeLessThanOrEqual(exactSimple + 1e-9);
            // …and inside year 1 (no escalation yet) the two are the same number
            if (exactSimple <= 1) expect(year, where).toBeCloseTo(exactSimple, 9);
            // The marker sits exactly where the plotted polylines intersect
            const i = Math.min(HP_CHART_HORIZON_YEARS - 1, Math.floor(year - 1e-12));
            const t = year - i;
            const hpAt = series[i].heatPumpUsd + (series[i + 1].heatPumpUsd - series[i].heatPumpUsd) * t;
            const baseAt = series[i].baselineUsd + (series[i + 1].baselineUsd - series[i].baselineUsd) * t;
            expect(hpAt, where).toBeCloseTo(baseAt, 5);
            expect(be.costUsd as number, where).toBeCloseTo(hpAt, 5);
          } else {
            // Not recovered by year 15 even with escalation ⇒ the simple payback is longer than 15 years
            expect(exactSimple, where).toBeGreaterThan(HP_CHART_HORIZON_YEARS);
            expect(series[15].heatPumpUsd, where).toBeGreaterThan(series[15].baselineUsd);
          }
        }
      }
    }
    for (const status of Object.keys(tally) as Array<keyof typeof tally>) {
      expect(tally[status], status).toBeGreaterThan(0);
    }
  });

  it("handles the named edge cases: immediate payback, never pays back, $0 incentives", () => {
    const immediate = findBreakEven(buildCumulativeCostSeries({ netUpgradeCostUsd: 0, annualHeatPumpUsd: 900, annualBaselineUsd: 2400 }));
    expect(immediate).toEqual({ status: "immediate", year: 0, costUsd: 0 });
    expect(breakEvenBadgeText(immediate)).toBe("IMMEDIATE SAVINGS");

    const never = findBreakEven(buildCumulativeCostSeries({ netUpgradeCostUsd: 11_500, annualHeatPumpUsd: 2400, annualBaselineUsd: 900 }));
    expect(never).toEqual({ status: "never", year: null, costUsd: null });
    expect(breakEvenBadgeText(never)).toBe("NO PAYBACK WITHIN 15 YR");

    // Equal running cost: nothing ever recovers the install, even a $0 one is not a "saving"
    expect(findBreakEven(buildCumulativeCostSeries({ netUpgradeCostUsd: 5000, annualHeatPumpUsd: 1500, annualBaselineUsd: 1500 })).status).toBe("never");
    expect(findBreakEven(buildCumulativeCostSeries({ netUpgradeCostUsd: 0, annualHeatPumpUsd: 1500, annualBaselineUsd: 1500 })).status).toBe("never");

    const beyond = findBreakEven(buildCumulativeCostSeries({ netUpgradeCostUsd: 40_000, annualHeatPumpUsd: 1400, annualBaselineUsd: 1500 }));
    expect(beyond.status).toBe("beyond-horizon");
    expect(breakEvenBadgeText(beyond)).toBe("NO PAYBACK WITHIN 15 YR");

    // Crossing lands exactly on a year boundary and exactly on the horizon
    const onYear = findBreakEven(buildCumulativeCostSeries({ netUpgradeCostUsd: 1000, annualHeatPumpUsd: 0, annualBaselineUsd: 1000 }));
    expect(onYear.status).toBe("crossover");
    expect(onYear.year).toBeCloseTo(1, 9);
    const fifteen = buildCumulativeCostSeries({ netUpgradeCostUsd: 0, annualHeatPumpUsd: 0, annualBaselineUsd: 1000 })[15].baselineUsd;
    const onHorizon = findBreakEven(buildCumulativeCostSeries({ netUpgradeCostUsd: fifteen, annualHeatPumpUsd: 0, annualBaselineUsd: 1000 }));
    expect(onHorizon.status).toBe("crossover");
    expect(onHorizon.year).toBeCloseTo(15, 6);

    // $0 incentives: the full install is the day-0 outlay and the crossing moves later, never earlier
    const withRebate = calculateHeatPumpComparison({ ...HP_BASE, stateUtilityRebateUsd: 3000 });
    const noRebate = calculateHeatPumpComparison({ ...HP_BASE, stateUtilityRebateUsd: 0 });
    expect(noRebate.netUpgradeCostUsd).toBe(14_500);
    const a = findBreakEven(buildCumulativeCostSeries(heatPumpChartInputFromResult(withRebate, "propane")));
    const b = findBreakEven(buildCumulativeCostSeries(heatPumpChartInputFromResult(noRebate, "propane")));
    expect(a.status).toBe("crossover");
    expect(b.status).toBe("crossover");
    expect(b.year as number).toBeGreaterThan(a.year as number);
    const g = computeHeatPumpPaybackGeometry(heatPumpChartInputFromResult(noRebate, "propane"), 15, false);
    // The day-0 outlay is a dot on the heat-pump curve's start (its dollar value lives in the HTML legend)
    expect(g.startPoint).toEqual({ x: g.plot.left, y: g.yOf(14_500) });
    expect(g.labels.some((l) => l.id === "net-install")).toBe(false);
    const freeInstall = computeHeatPumpPaybackGeometry({ netUpgradeCostUsd: 0, annualHeatPumpUsd: 900, annualBaselineUsd: 2400, baseline: "nat-gas" }, 15, false);
    expect(freeInstall.startPoint).toBeNull();
    expect(g.labels.find((l) => l.id === "badge")?.text).toBe(`BREAK-EVEN · YR ${(b.year as number).toFixed(1)}`);

    // Degenerate series never throws
    expect(findBreakEven([]).status).toBe("never");
  });

  it("keeps every label inside the viewBox with no overlaps, and markers inside the plot, for any input", () => {
    const inputs: HeatPumpPaybackChartInput[] = [];
    for (const input of hpSweep()) {
      const result = calculateHeatPumpComparison(input);
      inputs.push(heatPumpChartInputFromResult(result, "nat-gas"), heatPumpChartInputFromResult(result, "propane"));
    }
    // Direct renders outside the calculator: zeros, near-ties, huge and garbage values
    for (const net of [0, 1, 250, 11_500, 45_000, 9e6]) {
      for (const [hp, base] of [[0, 0], [1, 1], [1500, 1500], [1500, 1501], [1, 90_000], [90_000, 1], [2e6, 3e6], [23, 31]] as const) {
        inputs.push({ netUpgradeCostUsd: net, annualHeatPumpUsd: hp, annualBaselineUsd: base, baseline: "nat-gas" });
      }
    }
    inputs.push({ netUpgradeCostUsd: Number.NaN, annualHeatPumpUsd: Number.POSITIVE_INFINITY, annualBaselineUsd: -500, baseline: "propane" });
    inputs.push({ netUpgradeCostUsd: -100, annualHeatPumpUsd: Number.NaN, annualBaselineUsd: Number.NaN, baseline: "nat-gas" });

    let checked = 0;
    for (const compact of [true, false]) {
      inputs.forEach((input, index) => {
        // Sweep the inspected year (incl. out-of-range / NaN) on a slice of inputs; year 15 everywhere
        const years = index % 9 === 0 ? [0, 7, 15, -3, 99, Number.NaN] : [15];
        for (const selectedYear of years) {
          const g = computeHeatPumpPaybackGeometry(input, selectedYear, compact);
          const where = () => `compact=${compact} year=${selectedYear} ${JSON.stringify(input)}`;
          expectLabelsContained(g.labels, g.width, g.height, where);
          expectNoLabelOverlap(g.labels, where);
          expectUniqueIds(g.labels, where);
          expectLabelsClearOfObstacles(g.labels, g.obstacles, g.width, g.height, where);
          must(g.obstacles.length === (g.marker ? 1 : 0), where, "break-even ring obstacle missing");
          must((g.startPoint !== null) === g.series[0].heatPumpUsd > 0, where, "start point iff there is a net install");
          if (g.startPoint) must(g.startPoint.x === g.plot.left && g.startPoint.y >= g.plot.top - EPS && g.startPoint.y <= g.plot.bottom + EPS, where, "start point off the plot edge");
          must(!/NaN|Infinity/.test(g.heatPumpPath + g.baselinePath + g.gapAreaPath), where, "non-finite path");
          must(g.selected.year >= 0 && g.selected.year <= HP_CHART_HORIZON_YEARS, where, "selected year out of range");
          must([g.selected.x, g.selected.heatPumpY, g.selected.baselineY, g.splitX, g.yMax].every(Number.isFinite), where, "non-finite crosshair");
          // Curves stay inside the plot frame
          for (const p of g.series) {
            for (const y of [g.yOf(p.heatPumpUsd), g.yOf(p.baselineUsd)]) {
              must(y >= g.plot.top - EPS && y <= g.plot.bottom + EPS, where, `curve leaves the plot at year ${p.year}`);
            }
          }
          must(g.yMax >= Math.max(g.series[15].heatPumpUsd, g.series[15].baselineUsd), where, "axis shorter than data");
          // Badge box stays in the frame and above the plot
          must(g.badge.x >= 0 && g.badge.x + g.badge.width <= g.width, where, "badge clipped on X");
          must(g.badge.y >= 0 && g.badge.y + g.badge.height <= g.plot.top, where, "badge intrudes on the plot");
          // A marker exists only for a real crossing, and then it is inside the plot
          must((g.marker !== null) === (g.breakEven.status === "crossover"), where, "marker/status mismatch");
          must((g.badge.pointerX !== null) === (g.breakEven.status === "crossover"), where, "pointer/status mismatch");
          if (g.marker) {
            must(g.marker.x >= g.plot.left - EPS && g.marker.x <= g.plot.right + EPS, where, "marker outside plot X");
            must(g.marker.y >= g.plot.top - EPS && g.marker.y <= g.plot.bottom + EPS, where, "marker outside plot Y");
            must(Math.abs(g.splitX - g.marker.x) < 1e-9, where, "tint split is not at the marker");
            must((g.badge.pointerX as number) >= g.badge.x && (g.badge.pointerX as number) <= g.badge.x + g.badge.width, where, "pointer off the badge");
          } else {
            must(g.splitX === (g.breakEven.status === "immediate" ? g.plot.left : g.plot.right), where, "tint split wrong without a marker");
          }
          checked += 1;
        }
      });
    }
    expect(checked).toBeGreaterThan(2500);
  });

  it("keeps the break-even ring clear of every label, even when the curves cross in a corner of the plot", () => {
    const fifteen = buildCumulativeCostSeries({ netUpgradeCostUsd: 0, annualHeatPumpUsd: 0, annualBaselineUsd: 1000 })[15].baselineUsd;
    const corners: Array<{ name: string; input: HeatPumpPaybackChartInput }> = [
      // Crossing at year ~0, cost ~$0: ring hugs the bottom-left corner, next to "$0" and "Yr 0"
      { name: "bottom-left", input: { netUpgradeCostUsd: 1, annualHeatPumpUsd: 0, annualBaselineUsd: 90_000, baseline: "nat-gas" } },
      // Crossing exactly at year 15 at the top of the axis: ring sits beside both year-15 end labels
      { name: "top-right", input: { netUpgradeCostUsd: fifteen, annualHeatPumpUsd: 0, annualBaselineUsd: 1000, baseline: "propane" } },
      // Crossing late on a nearly flat pair of curves along the x-axis: ring over the year tick row
      { name: "bottom-right", input: { netUpgradeCostUsd: 14, annualHeatPumpUsd: 0, annualBaselineUsd: 1, baseline: "nat-gas" } },
      // Crossing at year ~0 with a huge net install relative to nothing: top-left
      { name: "left edge", input: { netUpgradeCostUsd: 500, annualHeatPumpUsd: 1, annualBaselineUsd: 9e6, baseline: "nat-gas" } },
    ];
    for (const compact of [true, false]) {
      for (const { name, input } of corners) {
        const g = computeHeatPumpPaybackGeometry(input, 15, compact);
        const where = `${name} compact=${compact}`;
        expect(g.breakEven.status, where).toBe("crossover");
        expect(g.obstacles, where).toHaveLength(1);
        const ring = g.obstacles[0];
        expect(ring.right - ring.left, where).toBeCloseTo(MARKER_RING_HALF * 2, 9);
        expect((ring.left + ring.right) / 2, where).toBeCloseTo((g.marker as { x: number }).x, 9);
        expectLabelsClearOfObstacles(g.labels, g.obstacles, g.width, g.height, where);
        expectNoLabelOverlap(g.labels, where);
        expectLabelsContained(g.labels, g.width, g.height, where);
      }
    }
    // The four corners really are reached
    const at = (name: string) => computeHeatPumpPaybackGeometry(corners.find((c) => c.name === name)!.input, 15, false);
    expect(at("bottom-left").marker!.x - at("bottom-left").plot.left).toBeLessThan(1);
    expect(at("bottom-left").plot.bottom - at("bottom-left").marker!.y).toBeLessThan(1);
    expect(at("top-right").plot.right - at("top-right").marker!.x).toBeLessThan(1);
    expect(at("bottom-right").plot.bottom - at("bottom-right").marker!.y).toBeLessThan(40);
  });

  it("splits the engine's CO₂ saving into heat-pump and propane sides without changing it", () => {
    for (const input of hpSweep()) {
      const result = calculateHeatPumpComparison(input);
      const co2 = deriveHeatPumpCo2(result);
      // Independent check of the propane side: gallons × 12.68 lb (EPA), from the engine's own load + AFUE
      const gallons = (result.annualHeatingLoadMmbtu * 1_000_000) / (PROPANE_BTU_PER_GALLON * (result.effectiveInputs.propaneFurnaceAfuePct / 100));
      expect(Math.abs(co2.propaneLbs - gallons * 12.68), JSON.stringify(input)).toBeLessThanOrEqual(1.5);
      expect(co2.propaneLbs - co2.heatPumpLbs).toBe(Math.max(-co2.heatPumpLbs, result.annualCo2SavingsVsPropaneLbs));
      expect(co2.heatPumpLbs).toBeGreaterThanOrEqual(0);
    }
    expect(deriveHeatPumpCo2({ annualHeatPumpKwh: 10_000, annualCo2SavingsVsPropaneLbs: 4000 })).toEqual({ heatPumpLbs: 8200, propaneLbs: 12_200 });
    expect(deriveHeatPumpCo2({ annualHeatPumpKwh: Number.NaN, annualCo2SavingsVsPropaneLbs: Number.NaN })).toEqual({ heatPumpLbs: 0, propaneLbs: 0 });
  });

  it("lays out the annual cost + CO₂ bars with the engine's exact figures", () => {
    const result = calculateHeatPumpComparison(HP_BASE);
    const g = computeHeatPumpAnnualBarsGeometry(result, false);
    const text = (id: string) => g.labels.find((l) => l.id === id)?.text;
    expect(text("cost-heat-pump-value")).toBe(`$${result.annualCostUsd.heatPump.toLocaleString("en-US")}/yr`);
    expect(text("cost-nat-gas-value")).toBe(`$${result.annualCostUsd.natGas.toLocaleString("en-US")}/yr`);
    expect(text("cost-propane-value")).toBe(`$${result.annualCostUsd.propane.toLocaleString("en-US")}/yr`);
    // Bar lengths are proportional to cost within the group
    const w = (id: string) => g.layout.rects.find((r) => r.id === id)?.width ?? 0;
    const maxCost = Math.max(result.annualCostUsd.heatPump, result.annualCostUsd.natGas, result.annualCostUsd.propane);
    expect(w("cost-heat-pump-seg-0") / g.layout.barMaxWidth).toBeCloseTo(result.annualCostUsd.heatPump / maxCost, 6);
    expect(w("cost-nat-gas-seg-0") / g.layout.barMaxWidth).toBeCloseTo(result.annualCostUsd.natGas / maxCost, 6);

    const extremes = [
      ...hpSweep().map((input) => calculateHeatPumpComparison(input)),
      { annualCostUsd: { heatPump: 0, natGas: 0, propane: 0 }, annualHeatPumpKwh: 0, annualCo2SavingsVsPropaneLbs: 0 },
      { annualCostUsd: { heatPump: 84_742, natGas: 1, propane: 999_999 }, annualHeatPumpKwh: 150_000, annualCo2SavingsVsPropaneLbs: -200_000 },
      { annualCostUsd: { heatPump: Number.NaN, natGas: -4, propane: Number.POSITIVE_INFINITY }, annualHeatPumpKwh: Number.NaN, annualCo2SavingsVsPropaneLbs: Number.NaN },
    ];
    for (const compact of [true, false]) {
      for (const item of extremes) {
        const geom = computeHeatPumpAnnualBarsGeometry(item, compact);
        const where = `compact=${compact} ${JSON.stringify(item.annualCostUsd)}`;
        expectLabelsContained(geom.labels, geom.width, geom.height, where);
        expectNoLabelOverlap(geom.labels, where);
        for (const rect of geom.layout.rects) {
          expect(rect.x + rect.width, where).toBeLessThanOrEqual(geom.width);
          expect(Number.isFinite(rect.width) && rect.width >= 0, where).toBe(true);
        }
      }
    }
  });
});

/* ------------------------------------------------------------------------------------------------ */

const EV_BASE: EvChargerInput = {
  stateCode: "TX",
  electricityCentsKwh: 15.3,
  touOffPeakDiscountPct: 15,
  circuitTier: "60a-48a",
  wireRunFeet: 35,
  needsTrenching: false,
  trenchFeet: 25,
  panelUpgrade: "none",
  hardwareTier: "mid",
  utilityRebateUsd: 250,
  annualMiles: 12_000,
  evEfficiencyMiPerKwh: 3.4,
  gasMpg: 28,
  gasPricePerGalUsd: 3.45,
};

function evSweep(): EvChargerInput[] {
  const cases: EvChargerInput[] = [];
  for (const circuitTier of Object.keys(CIRCUIT_TIERS) as ChargerCircuitTier[]) {
    for (const annualMiles of [1000, 12_000, 50_000]) {
      for (const evEfficiencyMiPerKwh of [1.8, 3.4, 5.5]) {
        for (const electricityCentsKwh of [5, 15.3, 80]) {
          for (const gas of [{ gasMpg: 10, gasPricePerGalUsd: 8 }, { gasMpg: 28, gasPricePerGalUsd: 3.45 }, { gasMpg: 65, gasPricePerGalUsd: 1.8 }]) {
            for (const install of [
              { panelUpgrade: "none", utilityRebateUsd: 4000, wireRunFeet: 5 },
              { panelUpgrade: "none", utilityRebateUsd: 0, wireRunFeet: 35 },
              { panelUpgrade: "200a-upgrade", utilityRebateUsd: 0, wireRunFeet: 200, needsTrenching: true, trenchFeet: 150 },
            ] as const) {
              cases.push({ ...EV_BASE, circuitTier, annualMiles, evEfficiencyMiPerKwh, electricityCentsKwh, ...gas, ...install });
            }
          }
        }
      }
    }
  }
  return cases;
}

describe("EvChargerComparisonChart geometry", () => {
  it("derives Level 1 / Level 2 charge times from the engine's own wall-energy model", () => {
    let checked = 0;
    for (const input of evSweep()) {
      const result = calculateEvChargerCost(input);
      const t = computeEvChargeTimes(evChargeTimeInputFromResult(result));
      const where = JSON.stringify(input);
      // 200-mile refill at Level 2 is the engine's own figure
      expect(t.refill.level2Hours, where).toBe(result.hoursFor200Miles);
      expect(t.level2MilesPerHour, where).toBe(result.milesAddedPerHour);
      // Same energy, different power: Level 1 takes powerKw ÷ 1.44 times as long
      expect(t.daily.level1Hours / t.daily.level2Hours, where).toBeCloseTo(result.powerKw / LEVEL1_KW, 9);
      expect(t.refill.level1Hours, where).toBeCloseTo((200 / result.milesAddedPerHour) * (result.powerKw / LEVEL1_KW), 9);
      // Daily energy × 365 is the engine's annual wall kWh, and daily miles track annual miles ÷ 365
      expect(t.daily.level2Hours * result.powerKw * 365, where).toBeCloseTo(result.annualEvKwh, 6);
      expect(t.daily.level1Hours * LEVEL1_KW * 365, where).toBeCloseTo(result.annualEvKwh, 6);
      expect(Math.abs(t.daily.miles - input.annualMiles / 365) / (input.annualMiles / 365), where).toBeLessThan(0.02);
      // Level 1 is always the slower of the two for every Level 2 tier
      expect(t.daily.level1Hours, where).toBeGreaterThan(t.daily.level2Hours);
      expect(t.level1MilesPerHour, where).toBeLessThan(t.level2MilesPerHour);
      checked += 1;
    }
    expect(checked).toBe(729);

    // Default scenario: 12,000 mi/yr at 3.4 mi/kWh on a 48 A circuit
    const t = computeEvChargeTimes(evChargeTimeInputFromResult(calculateEvChargerCost(EV_BASE)));
    expect(LEVEL1_KW).toBe(1.44);
    expect(t.level1MilesPerHour).toBeCloseTo(4.4, 1);
    expect(Math.round(t.daily.miles)).toBe(33);
    expect(fitsOvernight(t.daily.level1Hours)).toBe(true);
    expect(fitsOvernight(t.refill.level2Hours)).toBe(true);
    expect(fitsOvernight(t.refill.level1Hours)).toBe(false);
    expect(chargeTimeLabel(t.refill.level1Hours)).toMatch(/^45\.\d h · 5 nights$/);
    expect(chargeTimeLabel(t.refill.level2Hours)).toBe(`${calculateEvChargerCost(EV_BASE).hoursFor200Miles.toFixed(1)} h · overnight`);
  });

  it("flags overnight feasibility at the window boundary and degrades cleanly on zero input", () => {
    expect(fitsOvernight(OVERNIGHT_WINDOW_HOURS)).toBe(true);
    // Judged on the printed 0.1 h figure: 10.04 h prints "10.0 h" and fits; 10.06 h prints "10.1 h" and does not
    expect(fitsOvernight(OVERNIGHT_WINDOW_HOURS + 0.04)).toBe(true);
    expect(fitsOvernight(OVERNIGHT_WINDOW_HOURS + 0.06)).toBe(false);
    expect(chargeTimeLabel(10.04)).toBe("10.0 h · overnight");
    expect(chargeTimeLabel(10.06)).toBe("10.1 h · 2 nights");
    expect(chargeTimeLabel(20.04)).toBe("20.0 h · 2 nights");
    expect(chargeTimeLabel(20.06)).toBe("20.1 h · 3 nights");
    expect(nightsNeeded(0)).toBe(1);
    expect(nightsNeeded(10)).toBe(1);
    expect(nightsNeeded(10.04)).toBe(1);
    expect(nightsNeeded(10.06)).toBe(2);
    expect(nightsNeeded(20)).toBe(2);
    expect(nightsNeeded(85.7)).toBe(9);
    expect(chargeTimeLabel(0)).toBe("—");
    expect(chargeTimeLabel(7.34)).toBe("7.3 h · overnight");
    expect(chargeTimeLabel(137.2)).toBe("137 h · 14 nights");

    const zero = computeEvChargeTimes({ powerKw: 0, milesAddedPerHour: 0, hoursFor200Miles: 0, annualEvKwh: 0 });
    for (const v of [zero.daily.level1Hours, zero.daily.level2Hours, zero.refill.level1Hours, zero.refill.level2Hours, zero.daily.miles, zero.refill.wallKwh]) {
      expect(v).toBe(0);
    }
    const bad = computeEvChargeTimes({ powerKw: Number.NaN, milesAddedPerHour: -4, hoursFor200Miles: Number.POSITIVE_INFINITY, annualEvKwh: Number.NaN });
    for (const v of [bad.daily.level1Hours, bad.daily.level2Hours, bad.refill.level1Hours, bad.refill.level2Hours]) expect(v).toBe(0);

    // The axis always shows the overnight limit and always covers the longest bar
    for (const max of [0, 1, 9.9, 10, 12, 45.4, 85.7, 137, 500, 5000]) {
      for (const intervals of [4, 6]) {
        const axis = hoursAxis(max, intervals);
        expect(axis.max, `${max}`).toBeGreaterThan(OVERNIGHT_WINDOW_HOURS);
        expect(axis.max, `${max}`).toBeGreaterThanOrEqual(max);
        expect(axis.ticks[0]).toBe(0);
        expect(axis.ticks[axis.ticks.length - 1]).toBe(axis.max);
        expect(axis.ticks.length, `${max}`).toBeLessThanOrEqual(intervals + 1);
      }
    }
  });

  it("keeps the charge-time panel labels contained and non-overlapping across the input space", () => {
    const inputs = evSweep().map((input) => evChargeTimeInputFromResult(calculateEvChargerCost(input)));
    inputs.push({ powerKw: 0, milesAddedPerHour: 0, hoursFor200Miles: 0, annualEvKwh: 0 });
    inputs.push({ powerKw: 19.2, milesAddedPerHour: 1, hoursFor200Miles: 200, annualEvKwh: 900_000 });
    inputs.push({ powerKw: Number.NaN, milesAddedPerHour: Number.NaN, hoursFor200Miles: Number.NaN, annualEvKwh: Number.NaN });
    for (const compact of [true, false]) {
      for (const input of inputs) {
        const g = computeEvChargeTimeGeometry(input, compact);
        const where = `compact=${compact} ${JSON.stringify(input)}`;
        expectLabelsContained(g.labels, g.width, g.height, where);
        expectNoLabelOverlap(g.labels, where);
        expectUniqueIds(g.labels, where);
        // The overnight pointer sits between its caption and the first group heading without touching either
        expect(g.obstacles.map((o) => o.id), where).toEqual(["overnight-pointer"]);
        expect((g.obstacles[0].left + g.obstacles[0].right) / 2, where).toBeCloseTo(g.overnight.x, 9);
        expect(g.obstacles[0].top, where).toBe(g.overnight.tickTop);
        expectLabelsClearOfObstacles(g.labels, g.obstacles, g.width, g.height, where);
        expect(g.layout.rows).toHaveLength(4);
        // Values sit in one right-aligned column that starts after the bar lane, so the limit line never crosses them
        const values = g.labels.filter((l) => l.id.endsWith("-value"));
        expect(values).toHaveLength(4);
        for (const value of values) {
          expect(value.anchor, where).toBe("end");
          expect(value.x, where).toBe(values[0].x);
          expect(labelBox(value).left, where).toBeGreaterThan(g.layout.barX + g.layout.barMaxWidth);
        }
        // Overnight limit line is inside the bar lane; overrun washes start exactly on it
        expect(g.overnight.x, where).toBeGreaterThan(g.layout.barX);
        expect(g.overnight.x, where).toBeLessThan(g.layout.barX + g.layout.barMaxWidth);
        expect(g.xOf(OVERNIGHT_WINDOW_HOURS), where).toBeCloseTo(g.overnight.x, 9);
        for (const rect of g.overflowRects) {
          expect(rect.x, where).toBeCloseTo(g.overnight.x, 9);
          expect(rect.x + rect.width, where).toBeLessThanOrEqual(g.layout.barX + g.layout.barMaxWidth + EPS);
        }
        // A bar is washed past the limit exactly when its time does not fit overnight
        const hours = [g.times.daily.level1Hours, g.times.daily.level2Hours, g.times.refill.level1Hours, g.times.refill.level2Hours];
        g.layout.rows.forEach((row, i) => {
          const washed = g.overflowRects.find((r) => r.id === `${row.id}-overflow`);
          expect(washed !== undefined, where).toBe(hours[i] > 0 && !fitsOvernight(hours[i]));
          if (washed) expect(washed.width, where).toBeGreaterThan(0);
          expect(row.barEndX, where).toBeLessThanOrEqual(g.layout.barX + g.layout.barMaxWidth + EPS);
        });
      }
    }
  });

  it("matches the engine's flat-price fuel costs and payback month", () => {
    for (const input of evSweep()) {
      const result = calculateEvChargerCost(input);
      const costInput = evCostInputFromResult(result);
      const totals = computeEvFiveYearTotals(costInput);
      const timeline = computeEvPaybackTimeline(costInput);
      const where = JSON.stringify(input);
      expect(totals.evFuelUsd, where).toBe(result.annualEvFuelCostUsd * 5);
      expect(totals.gasFuelUsd, where).toBe(result.annualGasFuelCostUsd * 5);
      expect(totals.fuelSavingsUsd, where).toBe(result.annualFuelSavingsUsd * 5);
      expect(totals.evTotalUsd, where).toBe(result.annualEvFuelCostUsd * 5 + result.netInstallCostUsd);
      expect(totals.netAfterChargerUsd, where).toBe(result.annualFuelSavingsUsd * 5 - result.netInstallCostUsd);

      if (result.paybackMonths === null) {
        expect(timeline.status, where).toBe("none");
        expect(timeline.markerMonth, where).toBeNull();
        expect(result.annualFuelSavingsUsd, where).toBeLessThanOrEqual(0);
      } else if (result.netInstallCostUsd === 0) {
        expect(timeline.status, where).toBe("immediate");
        expect(result.paybackMonths, where).toBe(1);
      } else if (result.paybackMonths > 180) {
        expect(timeline.status, where).toBe("beyond");
        expect(timeline.markerMonth, where).toBeNull();
      } else {
        expect(timeline.status, where).toBe("within");
        expect(timeline.markerMonth, where).toBe(result.paybackMonths);
        expect(timeline.horizonMonths, where).toBeGreaterThanOrEqual(result.paybackMonths);
        expect(timeline.badgeText, where).toContain(`MONTH ${result.paybackMonths}`);
        // Paid back inside 5 years ⇔ the 5-year bars show the EV ahead (within the engine's month rounding)
        if (result.paybackMonths < 60) expect(totals.netAfterChargerUsd, where).toBeGreaterThan(0);
        if (result.paybackMonths > 60) expect(totals.netAfterChargerUsd, where).toBeLessThan(0);
      }
    }
  });

  it("covers every payback state: none, immediate, within each horizon, and beyond 15 years", () => {
    const base: EvCostInput = { annualEvFuelCostUsd: 500, annualGasFuelCostUsd: 1500, annualFuelSavingsUsd: 1000, netInstallCostUsd: 2000, paybackMonths: 24 };
    const within = computeEvPaybackTimeline(base);
    expect(within).toMatchObject({ status: "within", horizonMonths: 60, tickEveryMonths: 12, markerMonth: 24, badgeText: "PAYBACK · MONTH 24 · 2.0 YR" });
    expect(computeEvPaybackTimeline({ ...base, paybackMonths: 7 }).badgeText).toBe("PAYBACK · MONTH 7");
    expect(computeEvPaybackTimeline({ ...base, paybackMonths: 60 })).toMatchObject({ horizonMonths: 60, markerMonth: 60 });
    expect(computeEvPaybackTimeline({ ...base, paybackMonths: 61 })).toMatchObject({ horizonMonths: 120, tickEveryMonths: 24 });
    expect(computeEvPaybackTimeline({ ...base, paybackMonths: 121 })).toMatchObject({ horizonMonths: 180, tickEveryMonths: 36 });
    expect(computeEvPaybackTimeline({ ...base, paybackMonths: 180 })).toMatchObject({ status: "within", markerMonth: 180 });
    // Past 15 years there is no marker at all: a ring pinned at year 15 would read as "pays back in year 15"
    expect(computeEvPaybackTimeline({ ...base, paybackMonths: 181 })).toMatchObject({ status: "beyond", markerMonth: null, badgeText: "NO PAYBACK WITHIN 15 YR" });
    const beyond = computeEvCostGeometry({ ...base, paybackMonths: 181 }, false);
    expect(beyond.track.markerX).toBeNull();
    expect(beyond.badge.pointerX).toBeNull();
    expect(beyond.obstacles).toEqual([]);
    expect(beyond.track.recoverWidth).toBe(beyond.track.width);
    // A non-finite install cost is "no payback", never "immediate"
    expect(computeEvPaybackTimeline({ ...base, netInstallCostUsd: Number.NaN, paybackMonths: 12 }).status).toBe("none");
    expect(computeEvPaybackTimeline({ ...base, netInstallCostUsd: Number.POSITIVE_INFINITY, paybackMonths: 12 }).status).toBe("none");
    expect(computeEvPaybackTimeline({ ...base, paybackMonths: 60_000 }).status).toBe("beyond");
    expect(computeEvPaybackTimeline({ ...base, netInstallCostUsd: 0, paybackMonths: 1 })).toMatchObject({ status: "immediate", markerMonth: 0 });
    expect(computeEvPaybackTimeline({ ...base, annualFuelSavingsUsd: -40, paybackMonths: null })).toMatchObject({ status: "none", markerMonth: null, badgeText: "NO FUEL SAVINGS · NO PAYBACK" });
    expect(computeEvPaybackTimeline({ ...base, annualFuelSavingsUsd: 0, paybackMonths: null }).status).toBe("none");
    expect(computeEvPaybackTimeline({ ...base, paybackMonths: Number.NaN }).status).toBe("none");

    // Marker position is proportional along the track
    const g = computeEvCostGeometry(base, false);
    expect(g.track.markerX).toBeCloseTo(g.track.x + (24 / 60) * g.track.width, 9);
    expect(g.track.recoverWidth).toBeCloseTo((24 / 60) * g.track.width, 9);
    expect(g.badge.pointerX).not.toBeNull();
    expect(g.obstacles.map((o) => o.id)).toEqual(["payback-ring"]);
    expect((g.obstacles[0].left + g.obstacles[0].right) / 2).toBeCloseTo(g.track.markerX as number, 9);
    const none = computeEvCostGeometry({ ...base, annualFuelSavingsUsd: -1, paybackMonths: null }, false);
    expect(none.track.markerX).toBeNull();
    expect(none.badge.pointerX).toBeNull();
    expect(none.track.recoverWidth).toBe(0);
    const immediate = computeEvCostGeometry({ ...base, netInstallCostUsd: 0, paybackMonths: 1 }, false);
    expect(immediate.track.recoverWidth).toBe(0);
    expect(immediate.badge.pointerX).toBeNull();
    expect(immediate.track.markerX).toBeNull();
    expect(immediate.obstacles).toEqual([]);
    // 5-year EV bar stacks fuel + charger and both rows share one dollar scale
    const fuel = g.layout.rects.find((r) => r.id === "y5-ev-seg-0");
    const charger = g.layout.rects.find((r) => r.id === "y5-ev-seg-1");
    const gas5 = g.layout.rects.find((r) => r.id === "y5-gas-seg-0");
    const ev1 = g.layout.rects.find((r) => r.id === "y1-ev-seg-0");
    expect((fuel?.width ?? 0) / (charger?.width ?? 1)).toBeCloseTo(2500 / 2000, 6);
    expect(gas5?.width).toBeCloseTo(g.layout.barMaxWidth, 6);
    expect((ev1?.width ?? 0) / (gas5?.width ?? 1)).toBeCloseTo(500 / 7500, 6);
    expect(immediate.layout.rects.some((r) => r.id === "y5-ev-seg-1")).toBe(false);
  });

  it("keeps the cost + payback panel labels contained and non-overlapping across the input space", () => {
    const inputs: EvCostInput[] = evSweep().map((input) => evCostInputFromResult(calculateEvChargerCost(input)));
    for (const paybackMonths of [null, 1, 2, 5, 30, 55, 59, 60, 61, 90, 119, 120, 150, 179, 180, 181, 99_999]) {
      for (const net of [0, 1, 2163, 9999]) {
        inputs.push({ annualEvFuelCostUsd: 1062, annualGasFuelCostUsd: 1479, annualFuelSavingsUsd: paybackMonths === null ? 0 : 417, netInstallCostUsd: net, paybackMonths });
      }
    }
    inputs.push({ annualEvFuelCostUsd: 0, annualGasFuelCostUsd: 0, annualFuelSavingsUsd: 0, netInstallCostUsd: 0, paybackMonths: null });
    inputs.push({ annualEvFuelCostUsd: 24_691, annualGasFuelCostUsd: 40_000, annualFuelSavingsUsd: 15_309, netInstallCostUsd: 12_000, paybackMonths: 9 });
    inputs.push({ annualEvFuelCostUsd: Number.NaN, annualGasFuelCostUsd: -3, annualFuelSavingsUsd: Number.NaN, netInstallCostUsd: Number.POSITIVE_INFINITY, paybackMonths: Number.NaN });
    let checked = 0;
    for (const compact of [true, false]) {
      for (const input of inputs) {
        const g = computeEvCostGeometry(input, compact);
        const where = `compact=${compact} ${JSON.stringify(input)}`;
        expectLabelsContained(g.labels, g.width, g.height, where);
        expectNoLabelOverlap(g.labels, where);
        expectUniqueIds(g.labels, where);
        expectLabelsClearOfObstacles(g.labels, g.obstacles, g.width, g.height, where);
        expect(g.obstacles.length, where).toBe(g.track.markerX === null ? 0 : 1);
        expect(g.track.markerX !== null, where).toBe(g.timeline.status === "within");
        expect(g.badge.x, where).toBeGreaterThanOrEqual(0);
        expect(g.badge.x + g.badge.width, where).toBeLessThanOrEqual(g.width);
        expect(g.badge.y + g.badge.height, where).toBeLessThanOrEqual(g.track.y);
        if (g.track.markerX !== null) {
          expect(g.track.markerX, where).toBeGreaterThanOrEqual(g.track.x - EPS);
          expect(g.track.markerX, where).toBeLessThanOrEqual(g.track.x + g.track.width + EPS);
        }
        expect(g.track.recoverWidth, where).toBeGreaterThanOrEqual(0);
        expect(g.track.recoverWidth, where).toBeLessThanOrEqual(g.track.width + EPS);
        for (const rect of g.layout.rects) expect(rect.x + rect.width, where).toBeLessThanOrEqual(g.width);
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThan(1500);
  });
});

/* ------------------------------------------------------------------------------------------------ */

const BATTERY_BASE: BatterySizingInput = {
  scope: "critical-loads",
  selectedLoadIds: DEFAULT_BACKUP_LOADS.filter((l) => l.defaultCritical).map((l) => l.id),
  autonomyDays: 1.5,
  pairedSolarKw: 7.5,
  wholeHomeDailyKwh: 24,
  usableDodPct: 90,
  roundTripEfficiencyPct: 90,
  touPeakCentsKwh: 52,
  touOffPeakCentsKwh: 22,
  installedCostPerKwhUsd: 1050,
  utilityBatteryRebateUsd: 0,
};

/** Every subset of the 8 backed-up circuits (256), crossed with autonomy and paired solar. */
function batterySweep(): BatterySizingInput[] {
  const cases: BatterySizingInput[] = [];
  const ids = DEFAULT_BACKUP_LOADS.map((l) => l.id);
  for (let mask = 0; mask < 1 << ids.length; mask += 1) {
    const selectedLoadIds = ids.filter((_, i) => (mask >> i) & 1);
    for (const autonomyDays of [0.5, 1.5, 5]) {
      for (const pairedSolarKw of [0, 2, 7.5, 25]) {
        cases.push({ ...BATTERY_BASE, selectedLoadIds, autonomyDays, pairedSolarKw });
      }
    }
  }
  for (const [usableDodPct, roundTripEfficiencyPct] of [[70, 75], [100, 98], [80, 85]] as const) {
    for (const autonomyDays of [0.5, 2, 5]) {
      cases.push({ ...BATTERY_BASE, selectedLoadIds: ids, autonomyDays, pairedSolarKw: 0, usableDodPct, roundTripEfficiencyPct });
      cases.push({ ...BATTERY_BASE, selectedLoadIds: ["sump-pump"], autonomyDays, pairedSolarKw: 3, usableDodPct, roundTripEfficiencyPct });
    }
  }
  return cases;
}

describe("BatteryBackupVisual geometry", () => {
  it("allocates daily energy per circuit exactly as the engine sums it", () => {
    for (const input of batterySweep()) {
      const result = calculateBatterySizing(input);
      const rows = computeLoadAllocation(result.activeLoads);
      const total = rows.reduce((sum, r) => sum + r.dailyKwh, 0);
      expect(rows.map((r) => r.id)).toEqual(result.activeLoads.map((l) => l.id));
      expect(Math.round(total * 100) / 100).toBe(result.dailyEnergyKwh);
      if (rows.length > 0) expect(rows.reduce((sum, r) => sum + r.sharePct, 0)).toBeCloseTo(100, 6);
      for (const row of rows) {
        expect(row.shortLabel.length).toBeLessThanOrEqual(14);
        expect(row.sharePct).toBeGreaterThan(0);
      }
    }
    const fridge = computeLoadAllocation(DEFAULT_BACKUP_LOADS.filter((l) => l.id === "fridge"))[0];
    expect(fridge).toMatchObject({ shortLabel: "Refrigerator", dailyKwh: 1.8, sharePct: 100, runningWatts: 180, surgeWatts: 900, category: "essential" });
    // Unknown (custom) loads fall back to a truncated engine label instead of overflowing the row
    expect(shortLoadLabel({ id: "cpap", label: "CPAP" })).toBe("CPAP");
    expect(Array.from(shortLoadLabel({ id: "x", label: "Medical Oxygen Concentrator (Continuous)" })).length).toBe(14);
    expect(shortLoadLabel({ id: "x", label: "Medical Oxygen Concentrator (Continuous)" }).endsWith("…")).toBe(true);
    expect(computeLoadAllocation([])).toEqual([]);
  });

  it("uses the same 13.5 kWh / 10.5 kW / 16 kW block the engine sizes with", () => {
    let energyBound = 0;
    let multiUnit = 0;
    for (const input of batterySweep()) {
      const r = calculateBatterySizing(input);
      const where = () => JSON.stringify(input);
      if (r.activeLoads.length === 0) {
        must(r.recommendedUnitCount === 0, where, "empty selection should size 0 units");
        continue;
      }
      const byEnergy = Math.max(1, Math.ceil(r.requiredNameplateKwh / BATTERY_UNIT_KWH));
      const byPower = Math.max(1, Math.ceil(r.continuousInverterKw / BATTERY_UNIT_CONTINUOUS_KW), Math.ceil(r.peakSurgeKw / BATTERY_UNIT_SURGE_KW));
      must(r.recommendedUnitCount === Math.max(byEnergy, byPower), where, "unit count is not max(energy, power) blocks");
      must(Math.abs(r.recommendedNameplateKwh - r.recommendedUnitCount * BATTERY_UNIT_KWH) < 1e-6, where, "nameplate is not units × 13.5");
      if (byEnergy > byPower) energyBound += 1;
      if (r.recommendedUnitCount > 1) multiUnit += 1;

      const a = computeBatteryAutonomy(batteryStackInputFromResult(r, input.usableDodPct, input.roundTripEfficiencyPct));
      // The recommended stack always covers the engine's surge and continuous demand
      must(a.surgeCapacityKw >= r.peakSurgeKw && a.continuousCapacityKw >= r.continuousInverterKw, where, "stack under-powered");
      must(Math.abs(a.surgeHeadroomKw - (a.surgeCapacityKw - r.peakSurgeKw)) < 1e-9, where, "surge headroom");
      must(Math.abs(a.continuousHeadroomKw - (a.continuousCapacityKw - r.continuousInverterKw)) < 1e-9, where, "continuous headroom");
      // …and its usable energy covers the engine's required usable kWh (to the engine's 0.1 kWh rounding)
      must(a.usableKwh + 0.1 >= r.requiredUsableKwh, where, "usable kWh below required");
      must(Math.abs(a.usableKwh - r.recommendedNameplateKwh * (input.usableDodPct / 100)) < 1e-9, where, "usable ≠ nameplate × DoD");
    }
    expect(energyBound).toBeGreaterThan(0);
    expect(multiUnit).toBeGreaterThan(0);

    // A synthetic power-bound bank (surge above one block) is sized, and drawn, by the same per-unit ratings
    const powerBound = computeBatteryAutonomy({
      dailyEnergyKwh: 6, netDailyEnergyAfterSolarKwh: 6, requiredUsableKwh: 6.3, requiredNameplateKwh: 7, recommendedUnitCount: 3,
      recommendedNameplateKwh: 40.5, continuousInverterKw: 12, peakSurgeKw: 40, autonomyDays: 1, pairedSolarKw: 0, usableDodPct: 90, roundTripEfficiencyPct: 90,
    });
    expect(powerBound.surgeCapacityKw).toBe(48);
    expect(powerBound.surgeHeadroomKw).toBe(8);
    expect(powerBound.continuousCapacityKw).toBe(31.5);
    expect(powerBound.continuousHeadroomKw).toBe(19.5);
  });

  it("keeps mirrored engine constants in lockstep with the engine source", () => {
    // These literals are not exported by the engines; if one changes there, the chart mirror must change too.
    const battery = readFileSync(path.resolve(process.cwd(), "src/lib/energy/battery-backup.ts"), "utf8");
    expect(battery).toContain(`const STANDARD_UNIT_KWH = ${BATTERY_UNIT_KWH};`);
    expect(battery).toContain(`Math.ceil(continuousInverterKw / ${BATTERY_UNIT_CONTINUOUS_KW})`);
    expect(battery).toContain(`Math.ceil(peakSurgeKw / ${BATTERY_UNIT_SURGE_KW.toFixed(1)})`);
    expect(battery).toContain("Math.max(0, autonomyDays - 0.5)");
    expect(battery).toContain("const dischargeEff = Math.sqrt(rte);");
    const heatPump = readFileSync(path.resolve(process.cwd(), "src/lib/energy/heat-pump.ts"), "utf8");
    expect(heatPump).toContain(`const f = ${HP_ENERGY_ESCALATION} ** yr;`);
    expect(heatPump).toContain(`for (let yr = 0; yr < ${HP_CHART_HORIZON_YEARS}; yr += 1)`);
    expect(heatPump).toContain(`hpKwhPerYr * ${GRID_LB_CO2_PER_KWH}`);
  });

  it("reports hours of autonomy that meet the engine's target, with and without solar", () => {
    let sustained = 0;
    let assisted = 0;
    for (const input of batterySweep()) {
      const r = calculateBatterySizing(input);
      if (r.activeLoads.length === 0) continue;
      const a = computeBatteryAutonomy(batteryStackInputFromResult(r, input.usableDodPct, input.roundTripEfficiencyPct));
      const where = JSON.stringify(input);
      expect(a.targetHours, where).toBeCloseTo(r.effectiveInputs.autonomyDays * 24, 9);
      // Battery-only runtime is deliverable kWh ÷ average backed-up load
      expect(a.batteryOnlyHours, where).toBeCloseTo((a.usableKwh * Math.sqrt(input.roundTripEfficiencyPct / 100)) / (r.dailyEnergyKwh / 24), 6);
      // The engine sized this bank for the target, so the modeled runtime reaches it (0.1 kWh rounding slack)
      const slackHours = (0.2 / Math.max(r.netDailyEnergyAfterSolarKwh, 0.05)) * 24 + 0.5;
      if (input.pairedSolarKw === 0) {
        expect(a.hasSolar, where).toBe(false);
        expect(a.solarAssistedHours, where).toBe(a.batteryOnlyHours);
        expect(a.batteryOnlyHours + slackHours, where).toBeGreaterThanOrEqual(a.targetHours);
      } else if (a.solarAssistedHours === null) {
        sustained += 1;
        expect(r.netDailyEnergyAfterSolarKwh, where).toBe(0);
        expect(a.batteryOnlyHours, where).toBeGreaterThan(12);
      } else {
        assisted += 1;
        expect(a.solarAssistedHours + slackHours, where).toBeGreaterThanOrEqual(a.targetHours);
        // Solar recharge can only extend the battery-only runtime
        expect(a.solarAssistedHours, where).toBeGreaterThanOrEqual(a.batteryOnlyHours - 1e-9);
      }
    }
    expect(sustained).toBeGreaterThan(0);
    expect(assisted).toBeGreaterThan(0);

    // Hand-checked default: 12.7 kWh/day critical loads, 7.5 kW solar, 1 × 13.5 kWh at 90% DoD / 90% RTE
    const r = calculateBatterySizing(BATTERY_BASE);
    const a = computeBatteryAutonomy(batteryStackInputFromResult(r, 90, 90));
    expect(r.dailyEnergyKwh).toBe(12.7);
    expect(a.unitCount).toBe(1);
    expect(a.usableKwh).toBeCloseTo(12.15, 9);
    expect(a.deliverableKwh).toBeCloseTo(12.15 * Math.sqrt(0.9), 9);
    expect(a.batteryOnlyHours).toBeCloseTo(((12.15 * Math.sqrt(0.9)) / 12.7) * 24, 9);
    expect(a.solarAssistedHours as number).toBeGreaterThan(a.targetHours);
    expect(a.surgeHeadroomKw).toBeCloseTo(16 - r.peakSurgeKw, 9);

    // The first half day (overnight) gets no sun: a bank smaller than half a day is not extended by solar
    const tiny = computeBatteryAutonomy({ ...batteryStackInputFromResult(r, 90, 90), recommendedNameplateKwh: 5, recommendedUnitCount: 1 });
    expect(tiny.solarAssistedHours).toBe(tiny.batteryOnlyHours);

    expect(fmtAutonomy(null)).toBe("Solar-sustained");
    expect(fmtAutonomy(21.84)).toBe("21.8 h");
    expect(fmtAutonomy(48)).toBe("2.0 days");
    expect(fmtAutonomy(AUTONOMY_DISPLAY_CAP_HOURS)).toBe("10+ days");
    expect(fmtAutonomy(Number.NaN)).toBe("0.0 h");
  });

  it("renders a clean empty state for 0 loads instead of a broken chart", () => {
    const r = calculateBatterySizing({ ...BATTERY_BASE, selectedLoadIds: [] });
    expect(r.recommendedUnitCount).toBe(0);
    for (const compact of [true, false]) {
      const panel = computeBatteryLoadPanelGeometry(r.activeLoads, compact);
      expect(panel.empty).toBe(true);
      expect(panel.layout).toBeNull();
      expect(panel.strip.segments).toEqual([]);
      expect(panel.labels.map((l) => l.id)).toEqual(["empty-title", "empty-hint"]);
      expectLabelsContained(panel.labels, panel.width, panel.height, `empty panel compact=${compact}`);
      expectNoLabelOverlap(panel.labels, `empty panel compact=${compact}`);

      const stack = computeBatteryStackGeometry(batteryStackInputFromResult(r, 90, 90), compact);
      expect(stack.autonomy.unitCount).toBe(0);
      expect(stack.cells).toHaveLength(1);
      expect(stack.cells[0].fillFraction).toBe(0);
      expect(stack.labels.find((l) => l.id === "stack-value")?.text).toBe("No battery sized yet");
      for (const gauge of stack.gauges) for (const fill of gauge.fills) expect(fill.width).toBe(0);
      expectLabelsContained(stack.labels, stack.width, stack.height, `empty stack compact=${compact}`);
      expectNoLabelOverlap(stack.labels, `empty stack compact=${compact}`);
      // With 0 loads the 36 h target pins to the right edge, directly under the "target 36.0 h" header text
      expect(stack.obstacles).toHaveLength(1);
      expect(stack.obstacles[0].right).toBeGreaterThan(stack.width - 12);
      expectLabelsClearOfObstacles(stack.labels, stack.obstacles, stack.width, stack.height, `empty stack compact=${compact}`);
    }
  });

  it("keeps the autonomy target pointer below its header text and above the hour ticks", () => {
    // Regression: default critical loads, no paired solar, 1.5 days — the pointer sat on "43.6 h battery-only · target 36.0 h"
    const r = calculateBatterySizing({ ...BATTERY_BASE, pairedSolarKw: 0, autonomyDays: 1.5 });
    for (const compact of [true, false]) {
      const stack = computeBatteryStackGeometry(batteryStackInputFromResult(r, 90, 90), compact);
      const where = `no-solar 1.5d compact=${compact}`;
      const gauge = stack.gauges.find((g) => g.id === "autonomy")!;
      const marker = stack.obstacles[0];
      expect(stack.labels.find((l) => l.id === "autonomy-value")?.text, where).toMatch(/^\d+\.\d h battery-only · target 36\.0 h$/);
      // The obstacle is exactly the painted pointer + line: 7 above the bar to 2 below it, centred on the target
      expect(marker.top, where).toBe(gauge.y - GAUGE_MARKER_RISE);
      expect(marker.bottom, where).toBe(gauge.y + gauge.height + GAUGE_MARKER_DROP);
      expect((marker.left + marker.right) / 2, where).toBeCloseTo(gauge.markerX as number, 9);
      // …and it is horizontally underneath the header value text, which is what made the old layout collide
      const value = labelLineBox(stack.labels.find((l) => l.id === "autonomy-value")!);
      expect(marker.right, where).toBeGreaterThan(value.left);
      expect(marker.left, where).toBeLessThan(value.right);
      // At least 1px of clear air between the header's line box and the pointer, and between the line and the ticks
      expect(marker.top - value.bottom, where).toBeGreaterThanOrEqual(1);
      for (const tick of stack.labels.filter((l) => l.id.startsWith("autonomy-tick-"))) {
        expect(labelLineBox(tick).top - marker.bottom, where).toBeGreaterThanOrEqual(1);
      }
      expectLabelsClearOfObstacles(stack.labels, stack.obstacles, stack.width, stack.height, where);
    }
  });

  it("keeps both battery panels contained and non-overlapping for every load combination and extreme", () => {
    let checked = 0;
    for (const input of batterySweep()) {
      const r = calculateBatterySizing(input);
      const stackInput = batteryStackInputFromResult(r, input.usableDodPct, input.roundTripEfficiencyPct);
      for (const compact of [true, false]) {
        const where = () => `compact=${compact} ${JSON.stringify(input)}`;
        const panel = computeBatteryLoadPanelGeometry(r.activeLoads, compact);
        expectLabelsContained(panel.labels, panel.width, panel.height, where);
        expectNoLabelOverlap(panel.labels, where);
        expectUniqueIds(panel.labels, where);
        if (!panel.empty) {
          // The 100% strip is exactly as wide as its lane and proportional to daily kWh
          const segs = panel.strip.segments;
          must(segs.length === r.activeLoads.length, where, "strip segment count");
          const lastSeg = segs[segs.length - 1];
          must(Math.abs(lastSeg.x + lastSeg.width - (panel.strip.x + panel.strip.width)) < 1e-6, where, "strip does not fill its lane");
          const widthSum = segs.reduce((sum, seg) => sum + seg.width, 0);
          segs.forEach((seg, i) => must(Math.abs(seg.width / widthSum - panel.rows[i].sharePct / 100) < 1e-9, where, `strip share ${seg.id}`));
          for (const rect of panel.layout?.rects ?? []) must(rect.x + rect.width <= panel.width, where, "load bar clipped");
        }

        const stack = computeBatteryStackGeometry(stackInput, compact);
        expectLabelsContained(stack.labels, stack.width, stack.height, where);
        expectNoLabelOverlap(stack.labels, where);
        expectUniqueIds(stack.labels, where);
        // The autonomy target pointer + line must not touch the header above it or the hour ticks below it
        expectLabelsClearOfObstacles(stack.labels, stack.obstacles, stack.width, stack.height, where);
        must(stack.obstacles.length === 1 && stack.obstacles[0].id === "autonomy-target", where, "target marker obstacle missing");
        must(stack.cells.length === Math.min(24, Math.max(1, r.recommendedUnitCount)), where, "cell count");
        for (const cell of stack.cells) {
          must(cell.x >= 0 && cell.x + cell.width <= stack.width + EPS, where, "cell clipped");
          must(cell.fillFraction >= 0 && cell.fillFraction <= 1, where, "cell fill out of range");
        }
        if (r.recommendedUnitCount > 0 && r.recommendedUnitCount <= 24) {
          // Filled cells add up to the engine's minimum nameplate, in 13.5 kWh blocks
          const filled = stack.cells.reduce((sum, c) => sum + c.fillFraction, 0);
          must(Math.abs(filled - r.requiredNameplateKwh / BATTERY_UNIT_KWH) < 1e-6, where, "cell fill does not equal required nameplate");
        }
        for (const gauge of stack.gauges) {
          const fillEnd = gauge.fills.reduce((end, f) => Math.max(end, f.x + f.width), gauge.x);
          must(fillEnd <= gauge.x + gauge.width + EPS, where, `gauge ${gauge.id} overfills`);
          for (const fill of gauge.fills) must(fill.width >= 0, where, `gauge ${gauge.id} negative fill`);
          if (gauge.markerX !== null) {
            must(gauge.markerX >= gauge.x - EPS && gauge.markerX <= gauge.x + gauge.width + EPS, where, `gauge ${gauge.id} marker off the bar`);
          }
        }
        must(stack.autonomyAxisMax >= stack.autonomy.targetHours, where, "autonomy axis shorter than target");
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThan(6000);

    // Extreme / garbage direct renders: 40-unit bank, 400 kW surge, NaN everywhere
    const extremes: BatteryStackInput[] = [
      { dailyEnergyKwh: 400, netDailyEnergyAfterSolarKwh: 400, requiredUsableKwh: 1999.9, requiredNameplateKwh: 2222.1, recommendedUnitCount: 165, recommendedNameplateKwh: 2227.5, continuousInverterKw: 180.4, peakSurgeKw: 412.6, autonomyDays: 5, pairedSolarKw: 0, usableDodPct: 90, roundTripEfficiencyPct: 90 },
      { dailyEnergyKwh: 0.01, netDailyEnergyAfterSolarKwh: 0, requiredUsableKwh: 0.1, requiredNameplateKwh: 0.1, recommendedUnitCount: 1, recommendedNameplateKwh: 13.5, continuousInverterKw: 0, peakSurgeKw: 0, autonomyDays: 0.5, pairedSolarKw: 25, usableDodPct: 90, roundTripEfficiencyPct: 90 },
      { dailyEnergyKwh: 20, netDailyEnergyAfterSolarKwh: 20, requiredUsableKwh: 40, requiredNameplateKwh: 44, recommendedUnitCount: 1, recommendedNameplateKwh: 13.5, continuousInverterKw: 30, peakSurgeKw: 64, autonomyDays: 2, pairedSolarKw: 0, usableDodPct: 90, roundTripEfficiencyPct: 90 },
      { dailyEnergyKwh: Number.NaN, netDailyEnergyAfterSolarKwh: Number.NaN, requiredUsableKwh: Number.NaN, requiredNameplateKwh: Number.POSITIVE_INFINITY, recommendedUnitCount: Number.NaN, recommendedNameplateKwh: Number.NaN, continuousInverterKw: -1, peakSurgeKw: Number.NaN, autonomyDays: Number.NaN, pairedSolarKw: Number.NaN, usableDodPct: Number.NaN, roundTripEfficiencyPct: Number.NaN },
    ];
    for (const compact of [true, false]) {
      extremes.forEach((input, i) => {
        const stack = computeBatteryStackGeometry(input, compact);
        const where = `extreme ${i} compact=${compact}`;
        expectLabelsContained(stack.labels, stack.width, stack.height, where);
        expectNoLabelOverlap(stack.labels, where);
        expectLabelsClearOfObstacles(stack.labels, stack.obstacles, stack.width, stack.height, where);
        expect(stack.cells.length, where).toBeLessThanOrEqual(24);
        for (const cell of stack.cells) expect(cell.x + cell.width, where).toBeLessThanOrEqual(stack.width + EPS);
        for (const gauge of stack.gauges) {
          for (const fill of gauge.fills) {
            expect(Number.isFinite(fill.width) && fill.width >= 0, where).toBe(true);
            expect(fill.x + fill.width, where).toBeLessThanOrEqual(gauge.x + gauge.width + EPS);
          }
        }
      });
    }
    // An under-sized stack (surge above capacity) pins the gauge at full and reports zero headroom
    const over = computeBatteryStackGeometry(extremes[2], false);
    expect(over.autonomy.surgeHeadroomKw).toBe(0);
    const surge = over.gauges.find((gauge) => gauge.id === "surge");
    expect(surge?.fills[0].width).toBeCloseTo(surge?.width ?? 0, 9);
  });
});
