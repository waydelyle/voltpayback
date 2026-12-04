"use client";

import type { TiltMonthRow } from "@/lib/energy/solar-tilt";

const INK = "#14181F";
const MUTED = "#646E7D";
const GRID = "#E6E1D5";
const BAR = "#E0A54A";
const AMBER_DEEP = "#B45309";
const EMERALD = "#0F766E";

export interface TiltMonthlyChartProps {
  months: TiltMonthRow[];
  /** Year-round optimal tilt, drawn as a reference line. */
  fixedTiltDeg: number;
  /** Tilt of the modelled array when it differs from the year-round optimum (a roof pitch), else null. */
  arrayTiltDeg: number | null;
}

function captureColor(pct: number): string {
  if (pct >= 97) return EMERALD;
  return pct >= 90 ? INK : AMBER_DEEP;
}

function MonthlySvg({ months, fixedTiltDeg, arrayTiltDeg, compact }: TiltMonthlyChartProps & { compact: boolean }) {
  const width = compact ? 350 : 640;
  const height = compact ? 236 : 262;
  const pad = compact
    ? { top: 22, right: 8, bottom: 44, left: 30 }
    : { top: 24, right: 12, bottom: 48, left: 40 };
  const fs = compact ? 10 : 11.5;
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;
  const plotBottom = height - pad.bottom;
  const plotRight = width - pad.right;

  const peak = Math.max(fixedTiltDeg, arrayTiltDeg ?? 0, ...months.map((m) => m.optimalTiltDeg));
  const yMax = Math.min(90, Math.max(30, Math.ceil((peak + 4) / 15) * 15));
  const ticks: number[] = [];
  for (let t = 0; t <= yMax; t += 15) ticks.push(t);
  const yOf = (deg: number) => pad.top + ((yMax - deg) / yMax) * plotH;

  const slot = plotW / 12;
  const barW = slot - (compact ? 6 : 12);
  const fixedY = yOf(fixedTiltDeg);
  const arrayY = arrayTiltDeg === null ? null : yOf(arrayTiltDeg);

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={`Monthly best tilt angle chart. The best tilt ranges from ${Math.min(...months.map((m) => m.optimalTiltDeg)).toFixed(0)} to ${Math.max(...months.map((m) => m.optimalTiltDeg)).toFixed(0)} degrees through the year against a year-round optimum of ${fixedTiltDeg.toFixed(1)} degrees.`}
      className="h-auto w-full"
      style={{ fontFamily: "var(--font-mono)", fontVariantNumeric: "tabular-nums" }}
    >
      {ticks.map((tick) => {
        const y = yOf(tick);
        return (
          <g key={tick}>
            {tick !== 0 && (
              <line x1={pad.left} x2={plotRight} y1={y} y2={y} stroke={GRID} strokeWidth="1" shapeRendering="crispEdges" />
            )}
            <text x={pad.left - 6} y={y + fs * 0.36} textAnchor="end" fontSize={fs} fill={MUTED}>
              {tick}°
            </text>
          </g>
        );
      })}

      {months.map((m) => {
        const x = pad.left + m.monthIndex * slot + (slot - barW) / 2;
        const top = yOf(m.optimalTiltDeg);
        const cx = x + barW / 2;
        return (
          <g key={m.monthIndex}>
            <rect x={x} y={top} width={barW} height={Math.max(1.5, plotBottom - top)} rx="1.5" fill={BAR} />
            <text x={cx} y={top - 4} textAnchor="middle" fontSize={compact ? 9 : fs} fontWeight={600} fill={INK}>
              {m.optimalTiltDeg.toFixed(0)}°
            </text>
            <text x={cx} y={plotBottom + fs + 5} textAnchor="middle" fontSize={fs} fill={MUTED}>
              {compact ? m.label.slice(0, 1) : m.label}
            </text>
            <text
              x={cx}
              y={plotBottom + fs * 2 + (compact ? 10 : 12)}
              textAnchor="middle"
              fontSize={compact ? 8.5 : fs - 0.5}
              fontWeight={600}
              fill={captureColor(m.arrayCapturePct)}
            >
              {m.arrayCapturePct.toFixed(0)}%
            </text>
          </g>
        );
      })}

      <line x1={pad.left} x2={plotRight} y1={fixedY} y2={fixedY} stroke={INK} strokeWidth="1.75" />
      {arrayY !== null && (
        <line x1={pad.left} x2={plotRight} y1={arrayY} y2={arrayY} stroke={AMBER_DEEP} strokeWidth="1.75" strokeDasharray="6 4" />
      )}

      <line x1={pad.left} x2={pad.left} y1={pad.top} y2={plotBottom} stroke={INK} strokeWidth="1" shapeRendering="crispEdges" />
      <line x1={pad.left} x2={plotRight} y1={plotBottom} y2={plotBottom} stroke={INK} strokeWidth="1.25" shapeRendering="crispEdges" />
    </svg>
  );
}

export function TiltMonthlyChart(props: TiltMonthlyChartProps) {
  return (
    <>
      <div className="sm:hidden print:hidden">
        <MonthlySvg {...props} compact />
      </div>
      <div className="hidden sm:block print:block">
        <MonthlySvg {...props} compact={false} />
      </div>
    </>
  );
}
