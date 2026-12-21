"use client";

import type { EvChargerResult } from "@/lib/energy/ev-charger";
import { SvgLabelLayer } from "./SvgLabelLayer";
import {
  chargeTimeLabel,
  computeEvChargeTimeGeometry,
  computeEvCostGeometry,
  evChargeTimeInputFromResult,
  evCostInputFromResult,
  EV_COST_HORIZON_YEARS,
  fmtChargeHours,
  LEVEL1_AMPS,
  LEVEL1_KW,
  LEVEL1_VOLTS,
  OVERNIGHT_WINDOW_HOURS,
  REFILL_MILES,
} from "./ev-charger-comparison-geometry";
import { CHART_AMBER, CHART_EMERALD, CHART_GRID, CHART_INK, CHART_MUTED, CHART_TRACK, fmtUsdFull } from "./svg-labels";

const SVG_STYLE = { fontFamily: "var(--font-mono)", fontVariantNumeric: "tabular-nums" } as const;

function ChargeTimeSvg({ result, compact }: { result: EvChargerResult; compact: boolean }) {
  const g = computeEvChargeTimeGeometry(evChargeTimeInputFromResult(result), compact);
  const t = g.times;
  return (
    <svg
      viewBox={`0 0 ${g.width} ${g.height}`}
      role="img"
      aria-label={`Charging time, Level 1 at ${LEVEL1_VOLTS} volts versus Level 2 at ${result.powerKw} kilowatts. Daily top-up of ${Math.round(
        t.daily.miles,
      )} miles: Level 1 ${chargeTimeLabel(t.daily.level1Hours)}, Level 2 ${chargeTimeLabel(t.daily.level2Hours)}. ${REFILL_MILES}-mile refill: Level 1 ${chargeTimeLabel(
        t.refill.level1Hours,
      )}, Level 2 ${chargeTimeLabel(t.refill.level2Hours)}. Overnight window is ${OVERNIGHT_WINDOW_HOURS} hours.`}
      data-chart="ev-charge-time"
      className="h-auto w-full"
      style={SVG_STYLE}
    >
      {/* Overnight window band + limit line, drawn per bar group so it never crosses a heading */}
      {g.overnight.segments.map((seg, i) => (
        <g key={i}>
          <rect x={g.overnight.x0} y={seg.top} width={Math.max(0, g.overnight.x - g.overnight.x0)} height={seg.bottom - seg.top} fill="#FEF3C7" opacity="0.6" />
          <line x1={g.overnight.x} x2={g.overnight.x} y1={seg.top} y2={seg.bottom} stroke={CHART_AMBER} strokeWidth="1.5" strokeDasharray="3 3" />
        </g>
      ))}
      <path data-obstacle="overnight-pointer" d={`M${g.overnight.x - 4},${g.overnight.tickTop} l4,5 l4,-5 Z`} fill={CHART_AMBER} />

      {g.layout.rects.map((r) => (
        <rect key={r.id} x={r.x} y={r.y} width={r.width} height={r.height} rx="2" fill={r.fill} opacity={r.opacity} />
      ))}
      {/* Time past the overnight window is washed out so the overrun reads at a glance */}
      {g.overflowRects.map((r) => (
        <rect key={r.id} x={r.x} y={r.y} width={r.width} height={r.height} fill="#FFFFFF" opacity="0.5" />
      ))}

      <line x1={g.layout.barX} x2={g.layout.barX + g.layout.barMaxWidth} y1={g.axis.y} y2={g.axis.y} stroke={CHART_INK} strokeWidth="1" shapeRendering="crispEdges" />
      {g.axis.ticks.map((tick) => (
        <line key={tick.hours} x1={tick.x} x2={tick.x} y1={g.axis.y} y2={g.axis.y + 4} stroke={CHART_MUTED} strokeWidth="1" />
      ))}
      <SvgLabelLayer labels={g.labels} />
    </svg>
  );
}

function CostSvg({ result, compact }: { result: EvChargerResult; compact: boolean }) {
  const g = computeEvCostGeometry(evCostInputFromResult(result), compact);
  const { track, timeline, totals } = g;
  const paybackPhrase =
    timeline.status === "within"
      ? `Net charger install pays back in month ${timeline.markerMonth}.`
      : timeline.status === "immediate"
        ? "Rebates cover the install, so savings start on day one."
        : timeline.status === "beyond"
          ? "No payback within 15 years."
          : "No fuel savings, so the charger does not pay back.";
  return (
    <svg
      viewBox={`0 0 ${g.width} ${g.height}`}
      role="img"
      aria-label={`Home EV charging versus gasoline cost. One year: EV ${fmtUsdFull(result.annualEvFuelCostUsd)}, gasoline ${fmtUsdFull(
        result.annualGasFuelCostUsd,
      )}. ${EV_COST_HORIZON_YEARS} years: EV fuel plus net charger install ${fmtUsdFull(totals.evTotalUsd)}, gasoline ${fmtUsdFull(totals.gasFuelUsd)}. ${paybackPhrase}`}
      data-chart="ev-cost"
      data-payback={timeline.status}
      className="h-auto w-full"
      style={SVG_STYLE}
    >
      {g.layout.rects.map((r) => (
        <rect key={r.id} x={r.x} y={r.y} width={r.width} height={r.height} rx="2" fill={r.fill} opacity={r.opacity} />
      ))}

      {/* Payback track: amber while the install is being recovered, emerald once fuel savings are net profit */}
      <rect x={track.x} y={track.y} width={track.width} height={track.height} rx="3" fill={timeline.status === "none" ? CHART_TRACK : CHART_EMERALD} opacity={timeline.status === "none" ? 1 : 0.85} />
      {track.recoverWidth > 0 && (
        <rect x={track.x} y={track.y} width={track.recoverWidth} height={track.height} rx="3" fill={CHART_AMBER} />
      )}
      {track.ticks.map((tick) => (
        <line key={tick.month} x1={tick.x} x2={tick.x} y1={track.y + track.height} y2={track.y + track.height + 4} stroke={CHART_MUTED} strokeWidth="1" />
      ))}
      <line x1={track.x} x2={track.x + track.width} y1={track.y + track.height} y2={track.y + track.height} stroke={CHART_GRID} strokeWidth="1" shapeRendering="crispEdges" />
      {track.markerX !== null && (
        <g data-marker="payback">
          <line x1={track.markerX} x2={track.markerX} y1={g.badge.y + g.badge.height} y2={track.y + track.height} stroke={CHART_INK} strokeWidth="1.25" />
          <g data-obstacle="payback-ring">
            <circle cx={track.markerX} cy={track.y + track.height / 2} r="6" fill="#FFFFFF" stroke={CHART_INK} strokeWidth="1.5" />
            <circle cx={track.markerX} cy={track.y + track.height / 2} r="2.75" fill={CHART_INK} />
          </g>
        </g>
      )}
      {g.badge.pointerX !== null && (
        <path d={`M${g.badge.pointerX - 5},${g.badge.y + g.badge.height - 0.5} l5,5.5 l5,-5.5 Z`} fill={g.badge.fill} />
      )}
      <rect x={g.badge.x} y={g.badge.y} width={g.badge.width} height={g.badge.height} rx="4" fill={g.badge.fill} />
      <SvgLabelLayer labels={g.labels} />
    </svg>
  );
}

export function EvChargerComparisonChart({ result, continuousAmps }: { result: EvChargerResult; continuousAmps: number }) {
  const time = computeEvChargeTimeGeometry(evChargeTimeInputFromResult(result), false);
  const cost = computeEvCostGeometry(evCostInputFromResult(result), false);
  const t = time.times;
  const net = cost.totals.netAfterChargerUsd;

  return (
    <div className="vp-card p-4 sm:p-5" data-testid="ev-charger-comparison-chart">
      <div className="min-w-0">
        <h2 className="font-display text-base font-bold tracking-[-0.01em] text-[#14181f]">
          Level 1 vs Level 2 Charging Time
        </h2>
        <p className="mt-0.5 text-xs leading-relaxed text-[#646e7d]">
          Wall energy ÷ charger power, against a {OVERNIGHT_WINDOW_HOURS}-hour overnight plug-in window
        </p>
      </div>
      <ul className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px] text-[#47505e]">
        <li className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="h-2.5 w-2.5 rounded-[2px] bg-[#8f98a6]" />
          Level 1 · {LEVEL1_VOLTS}V {LEVEL1_AMPS}A · {LEVEL1_KW} kW · +{t.level1MilesPerHour} mi/hr
        </li>
        <li className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="h-2.5 w-2.5 rounded-[2px] bg-[#0f766e]" />
          Level 2 · 240V {continuousAmps}A · {result.powerKw} kW · +{t.level2MilesPerHour} mi/hr
        </li>
        <li className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="h-0 w-4 border-t-2 border-dashed border-[#d97706]" />
          Overnight limit
        </li>
      </ul>

      <div className="mt-2 sm:hidden">
        <ChargeTimeSvg result={result} compact />
      </div>
      <div className="mt-2 hidden sm:block">
        <ChargeTimeSvg result={result} compact={false} />
      </div>

      <div className="mt-4 border-t border-[#efece4] pt-4">
        <h3 className="font-display text-sm font-bold text-[#14181f]">
          Home Charging vs Gasoline &amp; Charger Payback
        </h3>
        <ul className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px] text-[#47505e]">
          <li className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="h-2.5 w-2.5 rounded-[2px] bg-[#0f766e]" />
            EV electricity
          </li>
          <li className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="h-2.5 w-2.5 rounded-[2px] bg-[#d97706]" />
            Net charger install
          </li>
          <li className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="h-2.5 w-2.5 rounded-[2px] bg-[#47505e]" />
            Gasoline
          </li>
        </ul>
        <div className="mt-2 sm:hidden">
          <CostSvg result={result} compact />
        </div>
        <div className="mt-2 hidden sm:block">
          <CostSvg result={result} compact={false} />
        </div>
      </div>

      <dl className="mt-3 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-[#dfd9cc] bg-[#dfd9cc] text-xs sm:grid-cols-4">
        <div className="bg-[#f7f5f0] px-3 py-2.5">
          <dt className="text-[11px] leading-snug text-[#646e7d]">Daily top-up, Level 2</dt>
          <dd className="mt-0.5 font-mono-num text-sm font-bold text-[#0f766e]">{fmtChargeHours(t.daily.level2Hours)}</dd>
        </div>
        <div className="bg-[#f7f5f0] px-3 py-2.5">
          <dt className="text-[11px] leading-snug text-[#646e7d]">Daily top-up, Level 1</dt>
          <dd className="mt-0.5 font-mono-num text-sm font-bold text-[#14181f]">{fmtChargeHours(t.daily.level1Hours)}</dd>
        </div>
        <div className="bg-[#f7f5f0] px-3 py-2.5">
          <dt className="text-[11px] leading-snug text-[#646e7d]">{EV_COST_HORIZON_YEARS}-yr fuel savings</dt>
          <dd className={`mt-0.5 font-mono-num text-sm font-bold ${cost.totals.fuelSavingsUsd >= 0 ? "text-[#0f766e]" : "text-[#b45309]"}`}>
            {fmtUsdFull(cost.totals.fuelSavingsUsd)}
          </dd>
        </div>
        <div className="bg-[#f7f5f0] px-3 py-2.5">
          <dt className="text-[11px] leading-snug text-[#646e7d]">{EV_COST_HORIZON_YEARS}-yr net after charger</dt>
          <dd className={`mt-0.5 font-mono-num text-sm font-bold ${net >= 0 ? "text-[#0f766e]" : "text-[#b45309]"}`}>
            {net >= 0 ? "+" : ""}
            {fmtUsdFull(net)}
          </dd>
        </div>
      </dl>
    </div>
  );
}
