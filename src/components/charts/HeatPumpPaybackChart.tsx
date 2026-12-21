"use client";

import { useId, useState } from "react";
import { rangeStyle } from "@/components/ui/range";
import type { HeatPumpComparisonResult } from "@/lib/energy/heat-pump";
import { SvgLabelLayer } from "./SvgLabelLayer";
import {
  computeHeatPumpAnnualBarsGeometry,
  computeHeatPumpPaybackGeometry,
  HEAT_PUMP_BASELINE_META,
  heatPumpChartInputFromResult,
  HP_CHART_HORIZON_YEARS,
  type HeatPumpBaseline,
  type HeatPumpPaybackChartInput,
} from "./heat-pump-payback-geometry";
import {
  CHART_AMBER,
  CHART_AMBER_DEEP,
  CHART_EMERALD,
  CHART_GRID,
  CHART_INK,
  CHART_MUTED,
  CHART_SLATE,
  fmtUsdFull,
} from "./svg-labels";

interface PaybackSvgProps {
  input: HeatPumpPaybackChartInput;
  selectedYear: number;
  onSelect: (year: number) => void;
  compact: boolean;
}

function breakEvenSentence(input: HeatPumpPaybackChartInput, status: string, year: number | null): string {
  const name = HEAT_PUMP_BASELINE_META[input.baseline].name.toLowerCase();
  if (status === "crossover") return `Heat pump total cost drops below the ${name} in year ${(year as number).toFixed(1)}.`;
  if (status === "immediate") return `Immediate savings: no net upfront cost and lower running cost than the ${name}.`;
  if (status === "beyond-horizon") return `No payback within ${HP_CHART_HORIZON_YEARS} years: savings do not recover the net install cost in time.`;
  return `No payback within ${HP_CHART_HORIZON_YEARS} years: the ${name} costs no more to run.`;
}

function PaybackSvg({ input, selectedYear, onSelect, compact }: PaybackSvgProps) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const g = computeHeatPumpPaybackGeometry(input, selectedYear, compact);
  const meta = HEAT_PUMP_BASELINE_META[input.baseline];
  const baselineStroke = input.baseline === "propane" ? CHART_AMBER_DEEP : CHART_SLATE;
  const last = g.series[g.series.length - 1];
  const { plot } = g;

  return (
    <svg
      viewBox={`0 0 ${g.width} ${g.height}`}
      role="img"
      aria-label={`${HP_CHART_HORIZON_YEARS}-year cumulative cost chart, heat pump versus ${meta.name.toLowerCase()}. ${breakEvenSentence(
        input,
        g.breakEven.status,
        g.breakEven.year,
      )} ${input.netUpgradeCostUsd > 0 ? `Net install after rebates ${fmtUsdFull(input.netUpgradeCostUsd)}. ` : ""}Year ${HP_CHART_HORIZON_YEARS} totals: heat pump ${fmtUsdFull(last.heatPumpUsd)}, ${meta.name.toLowerCase()} ${fmtUsdFull(last.baselineUsd)}.`}
      data-chart="heat-pump-payback"
      data-break-even={g.breakEven.status}
      className="h-auto w-full select-none"
      style={{ fontFamily: "var(--font-mono)", fontVariantNumeric: "tabular-nums" }}
    >
      <defs>
        <clipPath id={`${uid}-behind`}>
          <rect x={plot.left} y={0} width={Math.max(0, g.splitX - plot.left)} height={g.height} />
        </clipPath>
        <clipPath id={`${uid}-ahead`}>
          <rect x={g.splitX} y={0} width={Math.max(0, plot.right - g.splitX)} height={g.height} />
        </clipPath>
      </defs>

      {g.yTicks.map((tick) =>
        tick.value > 0 ? (
          <line key={tick.value} x1={plot.left} x2={plot.right} y1={tick.y} y2={tick.y} stroke={CHART_GRID} strokeWidth="1" shapeRendering="crispEdges" />
        ) : null,
      )}
      {g.xTicks.map((tick) => (
        <g key={tick.year}>
          {tick.year > 0 && (
            <line x1={tick.x} x2={tick.x} y1={plot.top} y2={plot.bottom} stroke={CHART_GRID} strokeWidth="1" strokeDasharray="1 4" shapeRendering="crispEdges" />
          )}
          <line x1={tick.x} x2={tick.x} y1={plot.bottom} y2={plot.bottom + 4} stroke={CHART_MUTED} strokeWidth="1" />
        </g>
      ))}

      {/* Gap between the curves: amber while the install is still being recovered, emerald once ahead */}
      <path d={g.gapAreaPath} fill={CHART_AMBER} opacity="0.13" clipPath={`url(#${uid}-behind)`} />
      <path d={g.gapAreaPath} fill={CHART_EMERALD} opacity="0.14" clipPath={`url(#${uid}-ahead)`} />

      <line x1={plot.left} x2={plot.left} y1={plot.top} y2={plot.bottom} stroke={CHART_INK} strokeWidth="1" shapeRendering="crispEdges" />
      <line x1={plot.left} x2={plot.right} y1={plot.bottom} y2={plot.bottom} stroke={CHART_INK} strokeWidth="1.25" shapeRendering="crispEdges" />

      <path d={g.baselinePath} fill="none" stroke={baselineStroke} strokeWidth="2.2" strokeDasharray="6 4" strokeLinejoin="round" strokeLinecap="round" />
      <path d={g.heatPumpPath} fill="none" stroke={CHART_EMERALD} strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round" />

      <circle cx={g.endPoints.baseline.x} cy={g.endPoints.baseline.y} r="3.5" fill={baselineStroke} stroke="#FFFFFF" strokeWidth="1.5" />
      <circle cx={g.endPoints.heatPump.x} cy={g.endPoints.heatPump.y} r="3.5" fill={CHART_EMERALD} stroke="#FFFFFF" strokeWidth="1.5" />

      {g.startPoint && (
        <circle data-marker="net-install" cx={g.startPoint.x} cy={g.startPoint.y} r="4" fill="#FFFFFF" stroke={CHART_AMBER_DEEP} strokeWidth="2" />
      )}
      {g.marker && (
        <g data-marker="break-even">
          <line x1={g.marker.x} x2={g.marker.x} y1={g.badge.y + g.badge.height} y2={plot.bottom} stroke={CHART_AMBER} strokeWidth="1.25" strokeDasharray="3 3" />
          <g data-obstacle="break-even-ring">
            <circle cx={g.marker.x} cy={g.marker.y} r="7.5" fill="#FFFFFF" stroke={CHART_AMBER} strokeWidth="1.25" />
            <circle cx={g.marker.x} cy={g.marker.y} r="4" fill={CHART_AMBER} />
          </g>
        </g>
      )}
      {g.badge.pointerX !== null && (
        <path d={`M${g.badge.pointerX - 5},${g.badge.y + g.badge.height - 0.5} l5,5.5 l5,-5.5 Z`} fill={g.badge.fill} />
      )}
      <rect x={g.badge.x} y={g.badge.y} width={g.badge.width} height={g.badge.height} rx="4" fill={g.badge.fill} />

      <SvgLabelLayer labels={g.labels} />

      {/* Inspected-year crosshair */}
      <g pointerEvents="none">
        <line x1={g.selected.x} x2={g.selected.x} y1={plot.top} y2={plot.bottom} stroke={CHART_INK} strokeWidth="1" opacity="0.35" />
        <circle cx={g.selected.x} cy={g.selected.baselineY} r="4.5" fill={baselineStroke} stroke="#FFFFFF" strokeWidth="2" />
        <circle cx={g.selected.x} cy={g.selected.heatPumpY} r="4.5" fill={CHART_EMERALD} stroke="#FFFFFF" strokeWidth="2" />
      </g>

      {g.series.map((pt) => (
        <rect
          key={pt.year}
          x={Math.max(plot.left - 6, g.xOf(pt.year) - g.columnWidth / 2)}
          y={plot.top}
          width={g.columnWidth}
          height={plot.bottom - plot.top}
          fill="transparent"
          className="cursor-crosshair"
          onMouseEnter={() => onSelect(pt.year)}
          onClick={() => onSelect(pt.year)}
        />
      ))}
    </svg>
  );
}

function AnnualBarsSvg({ result, compact }: { result: HeatPumpComparisonResult; compact: boolean }) {
  const g = computeHeatPumpAnnualBarsGeometry(
    {
      annualCostUsd: result.annualCostUsd,
      annualHeatPumpKwh: result.annualHeatPumpKwh,
      annualCo2SavingsVsPropaneLbs: result.annualCo2SavingsVsPropaneLbs,
    },
    compact,
  );
  return (
    <svg
      viewBox={`0 0 ${g.width} ${g.height}`}
      role="img"
      aria-label={`Annual operating cost at today's prices: heat pump ${fmtUsdFull(result.annualCostUsd.heatPump)}, natural gas furnace ${fmtUsdFull(
        result.annualCostUsd.natGas,
      )}, propane furnace ${fmtUsdFull(result.annualCostUsd.propane)} per year. Annual CO2: heat pump ${g.co2.heatPumpLbs.toLocaleString(
        "en-US",
      )} pounds versus propane furnace ${g.co2.propaneLbs.toLocaleString("en-US")} pounds.`}
      data-chart="heat-pump-annual"
      className="h-auto w-full"
      style={{ fontFamily: "var(--font-mono)", fontVariantNumeric: "tabular-nums" }}
    >
      {g.layout.rects.map((r) => (
        <rect key={r.id} x={r.x} y={r.y} width={r.width} height={r.height} rx="2" fill={r.fill} opacity={r.opacity} />
      ))}
      <SvgLabelLayer labels={g.labels} />
    </svg>
  );
}

export function HeatPumpPaybackChart({ result }: { result: HeatPumpComparisonResult }) {
  const [baseline, setBaseline] = useState<HeatPumpBaseline>("nat-gas");
  const [activeYear, setActiveYear] = useState<number>(HP_CHART_HORIZON_YEARS);

  const input = heatPumpChartInputFromResult(result, baseline);
  const meta = HEAT_PUMP_BASELINE_META[baseline];
  const g = computeHeatPumpPaybackGeometry(input, activeYear, false);
  const selected = g.selected;
  const lead = selected.baselineUsd - selected.heatPumpUsd;
  const simplePayback = baseline === "propane" ? result.paybackYearsVsPropane : result.paybackYearsVsGas;
  // Year 1 carries no escalation yet, so a sub-one-year payback crosses exactly at the simple figure.
  const escalationPullsCrossingEarlier =
    g.breakEven.status === "crossover" &&
    simplePayback !== null &&
    (g.breakEven.year as number).toFixed(1) !== simplePayback.toFixed(1);
  const svgProps = { input, selectedYear: selected.year, onSelect: setActiveYear };

  const options: Array<{ id: HeatPumpBaseline; label: string }> = [
    { id: "nat-gas", label: "vs Natural Gas" },
    { id: "propane", label: "vs Propane" },
  ];

  return (
    <div className="vp-card p-4 sm:p-5" data-testid="heat-pump-payback-chart">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
        <div className="min-w-0">
          <h2 className="font-display text-base font-bold tracking-[-0.01em] text-[#14181f]">
            15-Year Cumulative Cost &amp; Break-Even Curve
          </h2>
          <p className="mt-0.5 text-xs leading-relaxed text-[#646e7d]">
            Net install after rebates + running cost, with the calculator&rsquo;s 2.5%/yr energy escalation
          </p>
        </div>
        <div className="grid w-full grid-cols-2 gap-2 sm:w-auto" role="group" aria-label="Furnace to compare against">
          {options.map((opt) => (
            <button
              key={opt.id}
              type="button"
              aria-pressed={baseline === opt.id}
              onClick={() => setBaseline(opt.id)}
              className={`vp-choice rounded-lg border px-3 text-xs font-semibold ${
                baseline === opt.id
                  ? "border-[#14181f] bg-[#14181f] text-white"
                  : "border-[#dfd9cc] bg-[#f7f5f0] text-[#3e4652]"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <ul className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px] text-[#47505e]">
        <li className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="h-[3px] w-4 rounded-full bg-[#0f766e]" />
          Heat pump (HP)
        </li>
        <li className="inline-flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className={`h-0 w-4 border-t-2 border-dashed ${baseline === "propane" ? "border-[#b45309]" : "border-[#47505e]"}`}
          />
          {meta.name} ({meta.tag})
        </li>
        <li className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="h-2 w-2 rounded-full bg-[#d97706] ring-2 ring-[#d97706]/25" />
          Break-even
        </li>
        {input.netUpgradeCostUsd > 0 && (
          <li className="inline-flex items-center gap-1.5" data-testid="heat-pump-net-install">
            <span aria-hidden="true" className="h-2 w-2 rounded-full border-2 border-[#b45309] bg-white" />
            Net install {fmtUsdFull(input.netUpgradeCostUsd)} (day 0)
          </li>
        )}
      </ul>

      <div className="mt-2 sm:hidden">
        <PaybackSvg {...svgProps} compact />
      </div>
      <div className="mt-2 hidden sm:block">
        <PaybackSvg {...svgProps} compact={false} />
      </div>

      <div className="mt-1 flex items-center gap-3">
        <span className="shrink-0 font-mono text-[11px] uppercase tracking-[0.08em] text-[#646e7d]">Inspect</span>
        <input
          type="range"
          aria-label="Inspect cumulative cost year"
          min={0}
          max={HP_CHART_HORIZON_YEARS}
          step={1}
          value={selected.year}
          onChange={(e) => setActiveYear(Number(e.target.value))}
          style={rangeStyle(selected.year, 0, HP_CHART_HORIZON_YEARS, "#14181f")}
        />
        <span className="w-12 shrink-0 text-right font-mono-num text-xs font-bold text-[#14181f]">Yr {selected.year}</span>
      </div>

      <dl className="mt-2 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-[#dfd9cc] bg-[#dfd9cc] text-xs sm:grid-cols-4">
        <div className="bg-[#f7f5f0] px-3 py-2.5">
          <dt className="text-[11px] leading-snug text-[#646e7d]">Heat pump by year {selected.year}</dt>
          <dd className="mt-0.5 font-mono-num text-sm font-bold text-[#0f766e]">{fmtUsdFull(selected.heatPumpUsd)}</dd>
        </div>
        <div className="bg-[#f7f5f0] px-3 py-2.5">
          <dt className="text-[11px] leading-snug text-[#646e7d]">{meta.name} by year {selected.year}</dt>
          <dd className="mt-0.5 font-mono-num text-sm font-bold text-[#14181f]">{fmtUsdFull(selected.baselineUsd)}</dd>
        </div>
        <div className="bg-[#f7f5f0] px-3 py-2.5">
          <dt className="text-[11px] leading-snug text-[#646e7d]">Heat pump position</dt>
          <dd className={`mt-0.5 font-mono-num text-sm font-bold ${lead >= 0 ? "text-[#0f766e]" : "text-[#b45309]"}`}>
            {lead >= 0 ? `${fmtUsdFull(lead)} ahead` : `${fmtUsdFull(-lead)} behind`}
          </dd>
        </div>
        <div className="bg-[#f7f5f0] px-3 py-2.5">
          <dt className="text-[11px] leading-snug text-[#646e7d]">Simple payback (flat prices)</dt>
          <dd className="mt-0.5 font-mono-num text-sm font-bold text-[#14181f]">
            {simplePayback === null ? "None" : g.breakEven.status === "immediate" ? "Immediate" : `${simplePayback} yrs`}
          </dd>
        </div>
      </dl>
      <p className="mt-2 text-xs leading-relaxed text-[#47505e]" data-testid="heat-pump-break-even-note">
        {breakEvenSentence(input, g.breakEven.status, g.breakEven.year)}{" "}
        {escalationPullsCrossingEarlier
          ? `The curves include 2.5%/yr energy escalation, so they cross earlier than the ${simplePayback}-year simple payback at today’s prices.`
          : null}
      </p>

      <div className="mt-4 border-t border-[#efece4] pt-4">
        <h3 className="font-display text-sm font-bold text-[#14181f]">Annual Operating Cost &amp; CO₂</h3>
        <div className="mt-2 sm:hidden">
          <AnnualBarsSvg result={result} compact />
        </div>
        <div className="mt-2 hidden sm:block">
          <AnnualBarsSvg result={result} compact={false} />
        </div>
      </div>
    </div>
  );
}
