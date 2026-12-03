"use client";

import { useId, useState } from "react";
import { rangeStyle } from "@/components/ui/range";
import type { SolarYearPoint } from "@/lib/energy/solar-payback";

interface Props {
  schedule: SolarYearPoint[];
  paybackYears: number | null;
  initialOutlayUsd: number;
}

interface ChartPoint {
  year: number;
  cumulativeCashFlowUsd: number;
  annualNetCashFlowUsd: number;
  utilityRateCents: number;
}

const INK = "#14181F";
const MUTED = "#646E7D";
const GRID = "#E6E1D5";
const EMERALD = "#0F766E";
const AMBER = "#D97706";
const AMBER_DEEP = "#B45309";
const CORAL = "#B91C1C";
const HORIZON_YEARS = 25;

function fmtUsdShort(val: number): string {
  const abs = Math.abs(val);
  const sign = val < 0 ? "−" : "";
  if (abs >= 1000) {
    return `${sign}$${(abs / 1000).toFixed(abs >= 10_000 ? 0 : 1)}k`;
  }
  return `${sign}$${Math.round(abs)}`;
}

function fmtUsdSigned(val: number): string {
  return `${val >= 0 ? "+" : "−"}$${Math.abs(val).toLocaleString("en-US")}`;
}

/** Round a raw axis interval up to a 1 / 2 / 2.5 / 5 × 10ⁿ "drafting" step. */
function niceStep(rawStep: number): number {
  const mag = 10 ** Math.floor(Math.log10(Math.max(1, rawStep)));
  const norm = rawStep / mag;
  const step = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10;
  return step * mag;
}

interface SvgProps {
  points: ChartPoint[];
  paybackYears: number | null;
  initialOutlayUsd: number;
  inverterReserveYear: number | null;
  selectedYear: number;
  onSelect: (year: number) => void;
  compact: boolean;
}

function CashFlowSvg({
  points,
  paybackYears,
  initialOutlayUsd,
  inverterReserveYear,
  selectedYear,
  onSelect,
  compact,
}: SvgProps) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const width = compact ? 350 : 640;
  const height = compact ? 268 : 322;
  const pad = compact
    ? { top: 40, right: 12, bottom: 30, left: 44 }
    : { top: 44, right: 18, bottom: 36, left: 58 };
  const fs = compact ? 10.5 : 12;
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;
  const plotBottom = height - pad.bottom;
  const plotRight = width - pad.right;

  const vals = points.map((p) => p.cumulativeCashFlowUsd);
  const rawMin = Math.min(0, ...vals);
  const rawMax = Math.max(5000, ...vals);
  const range = Math.max(1000, rawMax - rawMin);
  const step = niceStep(range / (compact ? 4 : 5));
  const yMin = rawMin < 0 ? Math.floor((rawMin - range * 0.1) / step) * step : 0;
  const yMax = Math.ceil((rawMax + range * 0.04) / step) * step;
  const yTicks: number[] = [];
  for (let t = yMin; t <= yMax + step / 2; t += step) yTicks.push(Math.round(t));

  const xOf = (yr: number) => pad.left + (yr / HORIZON_YEARS) * plotW;
  const yOf = (val: number) => pad.top + ((yMax - val) / (yMax - yMin)) * plotH;
  const zeroY = yOf(0);

  const linePath = points
    .map((p, i) => `${i === 0 ? "M" : "L"}${xOf(p.year).toFixed(1)},${yOf(p.cumulativeCashFlowUsd).toFixed(1)}`)
    .join(" ");
  const areaPath = `${linePath} L${xOf(HORIZON_YEARS).toFixed(1)},${zeroY.toFixed(1)} L${xOf(0).toFixed(1)},${zeroY.toFixed(1)} Z`;

  const selected = points.find((p) => p.year === selectedYear) ?? points[points.length - 1];
  const last = points[points.length - 1];
  const first = points[0];
  const colW = plotW / HORIZON_YEARS;
  const reservePoint = inverterReserveYear !== null ? points.find((p) => p.year === inverterReserveYear) : undefined;

  const hasBreakEven = paybackYears !== null && paybackYears > 0 && paybackYears <= HORIZON_YEARS;
  const badgeLabel = hasBreakEven
    ? `BREAK-EVEN · YR ${(paybackYears as number).toFixed(1)}`
    : paybackYears === 0
      ? "CASH-POSITIVE FROM MONTH 1"
      : "NO BREAK-EVEN WITHIN 25 YRS";
  const badgeW = badgeLabel.length * (compact ? 6.35 : 7.05) + 22;
  const badgeH = 22;
  const badgeAnchorX = hasBreakEven ? xOf(paybackYears as number) : paybackYears === 0 ? xOf(0) : plotRight;
  const badgeX = Math.min(plotRight - badgeW, Math.max(pad.left, badgeAnchorX - badgeW / 2));
  const badgeY = 8;
  const badgeFill = hasBreakEven ? INK : paybackYears === 0 ? EMERALD : CORAL;
  const badgeText = hasBreakEven ? "#F59E0B" : "#FFFFFF";

  const endAbove = yOf(last.cumulativeCashFlowUsd) - pad.top > 22;
  const xLabels = [0, 5, 10, 15, 20, 25];

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={`25-year solar cumulative cash flow chart. ${
        hasBreakEven
          ? `Break-even in year ${(paybackYears as number).toFixed(1)}.`
          : paybackYears === 0
            ? "Cash-positive from month one."
            : "No break-even within 25 years."
      } Year 25 cumulative net ${fmtUsdSigned(last.cumulativeCashFlowUsd)}.`}
      className="h-auto w-full select-none"
      style={{ fontFamily: "var(--font-mono)", fontVariantNumeric: "tabular-nums" }}
    >
      <defs>
        <linearGradient id={`${uid}-pos`} gradientUnits="userSpaceOnUse" x1="0" y1={pad.top} x2="0" y2={zeroY}>
          <stop offset="0%" stopColor={EMERALD} stopOpacity="0.3" />
          <stop offset="100%" stopColor={EMERALD} stopOpacity="0.03" />
        </linearGradient>
        <linearGradient id={`${uid}-neg`} gradientUnits="userSpaceOnUse" x1="0" y1={zeroY} x2="0" y2={plotBottom}>
          <stop offset="0%" stopColor={AMBER} stopOpacity="0.05" />
          <stop offset="100%" stopColor={AMBER} stopOpacity="0.26" />
        </linearGradient>
        <clipPath id={`${uid}-above`}>
          <rect x={pad.left - 4} y={0} width={plotW + 8} height={Math.max(0, zeroY)} />
        </clipPath>
        <clipPath id={`${uid}-below`}>
          <rect x={pad.left - 4} y={zeroY} width={plotW + 8} height={Math.max(0, height - zeroY)} />
        </clipPath>
      </defs>

      {/* Plot frame + gridlines */}
      {yTicks.map((tick) => {
        const y = yOf(tick);
        const isZero = tick === 0;
        return (
          <g key={tick}>
            {!isZero && (
              <line x1={pad.left} x2={plotRight} y1={y} y2={y} stroke={GRID} strokeWidth="1" shapeRendering="crispEdges" />
            )}
            <text
              x={pad.left - 8}
              y={y + fs * 0.36}
              textAnchor="end"
              fontSize={fs}
              fontWeight={isZero ? 600 : 400}
              fill={isZero ? INK : MUTED}
            >
              {fmtUsdShort(tick)}
            </text>
          </g>
        );
      })}

      {xLabels.map((yr) => (
        <g key={yr}>
          {yr > 0 && (
            <line
              x1={xOf(yr)}
              x2={xOf(yr)}
              y1={pad.top}
              y2={plotBottom}
              stroke={GRID}
              strokeWidth="1"
              strokeDasharray="1 4"
              shapeRendering="crispEdges"
            />
          )}
          <line x1={xOf(yr)} x2={xOf(yr)} y1={plotBottom} y2={plotBottom + 4} stroke={MUTED} strokeWidth="1" />
          <text
            x={xOf(yr)}
            y={plotBottom + 4 + fs + 3}
            textAnchor={yr === 0 ? "start" : yr === HORIZON_YEARS ? "end" : "middle"}
            fontSize={fs}
            fill={MUTED}
          >
            {compact && yr > 0 ? yr : `Yr ${yr}`}
          </text>
        </g>
      ))}

      {/* Left axis + plot floor */}
      <line x1={pad.left} x2={pad.left} y1={pad.top} y2={plotBottom} stroke={INK} strokeWidth="1" shapeRendering="crispEdges" />
      <line x1={pad.left} x2={plotRight} y1={plotBottom} y2={plotBottom} stroke={GRID} strokeWidth="1" shapeRendering="crispEdges" />

      {/* Cumulative curve: amber while under water, emerald once in profit */}
      <path d={areaPath} fill={`url(#${uid}-pos)`} clipPath={`url(#${uid}-above)`} />
      <path d={areaPath} fill={`url(#${uid}-neg)`} clipPath={`url(#${uid}-below)`} />

      {/* Zero / break-even datum */}
      <line x1={pad.left} x2={plotRight} y1={zeroY} y2={zeroY} stroke={INK} strokeWidth="1.25" shapeRendering="crispEdges" />

      <path
        d={linePath}
        fill="none"
        stroke={AMBER_DEEP}
        strokeWidth="2.4"
        strokeLinejoin="round"
        strokeLinecap="round"
        clipPath={`url(#${uid}-below)`}
      />
      <path
        d={linePath}
        fill="none"
        stroke={EMERALD}
        strokeWidth="2.4"
        strokeLinejoin="round"
        strokeLinecap="round"
        clipPath={`url(#${uid}-above)`}
      />

      {/* Inverter-reserve annotation, pinned to the kink it causes in the curve */}
      {!compact && reservePoint && (
        <g>
          <line
            x1={xOf(reservePoint.year)}
            x2={xOf(reservePoint.year)}
            y1={yOf(reservePoint.cumulativeCashFlowUsd) + 4}
            y2={Math.min(plotBottom - 16, yOf(reservePoint.cumulativeCashFlowUsd) + 20)}
            stroke={MUTED}
            strokeWidth="1"
          />
          <text
            x={xOf(reservePoint.year) + 5}
            y={Math.min(plotBottom - 7, yOf(reservePoint.cumulativeCashFlowUsd) + 29)}
            fontSize={fs - 1.5}
            fill={MUTED}
            stroke="#FFFFFF"
            strokeWidth="3"
            paintOrder="stroke"
          >
            Yr {reservePoint.year} inverter reserve
          </text>
        </g>
      )}

      {/* Day-0 outlay annotation */}
      {initialOutlayUsd > 0 && (
        <text
          x={xOf(0) + 9}
          y={Math.min(plotBottom - 5, yOf(first.cumulativeCashFlowUsd) + fs + 5)}
          fontSize={fs}
          fontWeight={600}
          fill={AMBER_DEEP}
        >
          Outlay {fmtUsdShort(first.cumulativeCashFlowUsd)}
        </text>
      )}

      {/* Year-25 terminal annotation */}
      <g>
        <circle
          cx={xOf(last.year)}
          cy={yOf(last.cumulativeCashFlowUsd)}
          r="3.5"
          fill={last.cumulativeCashFlowUsd >= 0 ? EMERALD : CORAL}
          stroke="#FFFFFF"
          strokeWidth="1.5"
        />
        <text
          x={xOf(last.year) - 2}
          y={yOf(last.cumulativeCashFlowUsd) + (endAbove ? -10 : fs + 9)}
          textAnchor="end"
          fontSize={fs + 0.5}
          fontWeight={700}
          fill={last.cumulativeCashFlowUsd >= 0 ? EMERALD : CORAL}
          stroke="#FFFFFF"
          strokeWidth="3"
          paintOrder="stroke"
        >
          Yr 25 · {fmtUsdShort(last.cumulativeCashFlowUsd).replace(/^\$/, "+$")}
        </text>
      </g>

      {/* Break-even marker + callout badge */}
      {hasBreakEven && (
        <g>
          <line
            x1={xOf(paybackYears as number)}
            x2={xOf(paybackYears as number)}
            y1={badgeY + badgeH}
            y2={plotBottom}
            stroke={AMBER}
            strokeWidth="1.25"
            strokeDasharray="3 3"
          />
          <circle cx={xOf(paybackYears as number)} cy={zeroY} r="7.5" fill="#FFFFFF" stroke={AMBER} strokeWidth="1.25" />
          <circle cx={xOf(paybackYears as number)} cy={zeroY} r="4" fill={AMBER} />
        </g>
      )}
      <g>
        {hasBreakEven && (
          <path
            d={`M${xOf(paybackYears as number) - 5},${badgeY + badgeH - 0.5} l5,5.5 l5,-5.5 Z`}
            fill={badgeFill}
          />
        )}
        <rect x={badgeX} y={badgeY} width={badgeW} height={badgeH} rx="4" fill={badgeFill} />
        <text
          x={badgeX + badgeW / 2}
          y={badgeY + badgeH / 2 + 3.6}
          textAnchor="middle"
          fontSize={compact ? 10 : 11}
          fontWeight={600}
          letterSpacing="0.04em"
          fill={badgeText}
        >
          {badgeLabel}
        </text>
      </g>

      {/* Inspected-year crosshair */}
      <g pointerEvents="none">
        <line
          x1={xOf(selected.year)}
          x2={xOf(selected.year)}
          y1={pad.top}
          y2={plotBottom}
          stroke={INK}
          strokeWidth="1"
          opacity="0.35"
        />
        <circle
          cx={xOf(selected.year)}
          cy={yOf(selected.cumulativeCashFlowUsd)}
          r="5.5"
          fill={selected.cumulativeCashFlowUsd >= 0 ? EMERALD : AMBER_DEEP}
          stroke="#FFFFFF"
          strokeWidth="2"
        />
      </g>

      {/* Full-height hover / tap columns */}
      {points.map((pt) => (
        <rect
          key={pt.year}
          x={Math.max(pad.left - 6, xOf(pt.year) - colW / 2)}
          y={pad.top}
          width={colW}
          height={plotH}
          fill="transparent"
          className="cursor-crosshair"
          onMouseEnter={() => onSelect(pt.year)}
          onClick={() => onSelect(pt.year)}
        />
      ))}
    </svg>
  );
}

export function SolarCashFlowChart({ schedule, paybackYears, initialOutlayUsd }: Props) {
  const [activeYear, setActiveYear] = useState<number>(
    paybackYears !== null && paybackYears >= 1 ? Math.min(HORIZON_YEARS, Math.ceil(paybackYears)) : 12,
  );

  const points: ChartPoint[] = [
    {
      year: 0,
      cumulativeCashFlowUsd: -initialOutlayUsd,
      annualNetCashFlowUsd: -initialOutlayUsd,
      utilityRateCents: schedule[0]?.utilityRateCents ?? 0,
    },
    ...schedule,
  ];

  const selected = points.find((p) => p.year === activeYear) ?? points[points.length - 1];
  const reserveRow = schedule.find((row) => row.maintenanceReserveUsd > 0);
  const svgProps = {
    points,
    paybackYears,
    initialOutlayUsd,
    inverterReserveYear: reserveRow ? reserveRow.year : null,
    selectedYear: selected.year,
    onSelect: setActiveYear,
  };

  return (
    <div className="vp-card p-4 sm:p-5 print-break-inside-avoid">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h3 className="font-display text-base font-bold tracking-[-0.01em] text-[#14181f]">
            25-Year Cumulative Net Cash-Flow &amp; Break-Even Curve
          </h3>
          <p className="mt-0.5 text-xs leading-relaxed text-[#646e7d]">
            Includes 0.5%/yr panel degradation, utility rate inflation &amp; Year-13 inverter reserve
          </p>
        </div>
        <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px] text-[#47505e]">
          <li className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="h-[3px] w-4 rounded-full bg-[#0f766e]" />
            Net profit
          </li>
          <li className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="h-[3px] w-4 rounded-full bg-[#b45309]" />
            Recovering cost
          </li>
          <li className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="h-2 w-2 rounded-full bg-[#d97706] ring-2 ring-[#d97706]/25" />
            Break-even
          </li>
        </ul>
      </div>

      <div className="mt-3 sm:hidden print:hidden">
        <CashFlowSvg {...svgProps} compact />
      </div>
      <div className="mt-3 hidden sm:block print:block">
        <CashFlowSvg {...svgProps} compact={false} />
      </div>

      <div className="no-print mt-1 flex items-center gap-3">
        <span className="shrink-0 font-mono text-[11px] uppercase tracking-[0.08em] text-[#646e7d]">Inspect</span>
        <input
          type="range"
          aria-label="Inspect cash-flow year"
          min={0}
          max={HORIZON_YEARS}
          step={1}
          value={selected.year}
          onChange={(e) => setActiveYear(Number(e.target.value))}
          style={rangeStyle(selected.year, 0, HORIZON_YEARS, "#14181f")}
        />
        <span className="w-12 shrink-0 text-right font-mono-num text-xs font-bold text-[#14181f]">
          Yr {selected.year}
        </span>
      </div>

      <dl className="no-print mt-2 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-[#dfd9cc] bg-[#dfd9cc] text-xs sm:grid-cols-4">
        <div className="bg-[#f7f5f0] px-3 py-2.5">
          <dt className="text-[11px] text-[#646e7d]">Inspected year</dt>
          <dd className="mt-0.5 font-mono-num text-sm font-bold text-[#14181f]">Year {selected.year}</dd>
        </div>
        <div className="bg-[#f7f5f0] px-3 py-2.5">
          <dt className="text-[11px] text-[#646e7d]">Cumulative cash flow</dt>
          <dd
            className={`mt-0.5 font-mono-num text-sm font-bold ${
              selected.cumulativeCashFlowUsd >= 0 ? "text-[#0f766e]" : "text-[#b45309]"
            }`}
          >
            {fmtUsdSigned(selected.cumulativeCashFlowUsd)}
          </dd>
        </div>
        <div className="bg-[#f7f5f0] px-3 py-2.5">
          <dt className="text-[11px] text-[#646e7d]">Year net cash flow</dt>
          <dd className="mt-0.5 font-mono-num text-sm font-bold text-[#14181f]">
            {fmtUsdSigned(selected.annualNetCashFlowUsd)}
          </dd>
        </div>
        <div className="bg-[#f7f5f0] px-3 py-2.5">
          <dt className="text-[11px] text-[#646e7d]">Est. utility rate</dt>
          <dd className="mt-0.5 font-mono-num text-sm font-bold text-[#14181f]">
            {selected.utilityRateCents.toFixed(1)}¢/kWh
          </dd>
        </div>
      </dl>
    </div>
  );
}
