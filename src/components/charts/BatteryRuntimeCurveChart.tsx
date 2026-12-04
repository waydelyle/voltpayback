"use client";

import type { BatteryRuntimeResult } from "@/lib/energy/battery-runtime";
import { formatRuntime } from "@/lib/energy/battery-runtime";

const INK = "#14181F";
const MUTED = "#646E7D";
const GRID = "#E6E1D5";
const EMERALD = "#0F766E";
const AMBER = "#D97706";
const LINEAR_STROKE = "#8F98A6";

function niceStep(raw: number): number {
  const candidates = [0.25, 0.5, 1, 2, 2.5, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2500];
  return candidates.find((c) => c >= raw) ?? Math.ceil(raw / 1000) * 1000;
}

function formatHourTick(h: number): string {
  if (h >= 100) return `${Math.round(h)}h`;
  if (Number.isInteger(h)) return `${h}h`;
  return `${h.toFixed(1)}h`;
}

function formatWattTick(w: number): string {
  if (w >= 1000) {
    const kw = w / 1000;
    return Number.isInteger(kw) ? `${kw}kW` : `${kw.toFixed(1)}kW`;
  }
  return `${Math.round(w)}W`;
}

function RuntimeCurveSvg({
  result,
  compact,
}: {
  result: BatteryRuntimeResult;
  compact: boolean;
}) {
  const points = result.curvePoints;
  const width = compact ? 350 : 640;
  const height = compact ? 236 : 272;
  const pad = compact
    ? { top: 26, right: 14, bottom: 36, left: 46 }
    : { top: 28, right: 20, bottom: 40, left: 56 };
  const fs = compact ? 10.5 : 11.5;
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;
  const plotBottom = height - pad.bottom;
  const plotRight = width - pad.right;

  const maxLoadW = Math.max(100, points[points.length - 1]?.loadWatts ?? 500);
  const currentLoadW = result.directDcLoadWatts + result.acLoadWatts;

  // Cap vertical axis cleanly so tiny loads don't squash the entire operating range
  const rawMaxH = Math.max(
    1,
    ...points.map((p) => Math.max(p.peukertRuntimeHours, p.linearRuntimeHours)),
  );
  const cappedMaxH =
    result.runtimeHours > 0
      ? Math.min(rawMaxH, Math.max(result.runtimeHours * 3.2, rawMaxH * 0.7))
      : rawMaxH;
  const yStep = niceStep(cappedMaxH / (compact ? 4 : 5));
  const yMax = Math.max(yStep, Math.ceil(cappedMaxH / yStep) * yStep);

  const yTicks: number[] = [];
  for (let t = 0; t <= yMax + yStep * 0.01; t += yStep) {
    yTicks.push(Number(t.toFixed(2)));
  }

  const xTickCount = compact ? 4 : 5;
  const xTicks: number[] = [];
  for (let i = 0; i <= xTickCount; i++) {
    xTicks.push(Math.round((maxLoadW * i) / xTickCount));
  }

  const xOf = (w: number) => pad.left + (Math.min(maxLoadW, Math.max(0, w)) / maxLoadW) * plotW;
  const yOf = (h: number) => pad.top + ((yMax - Math.min(yMax, Math.max(0, h))) / yMax) * plotH;

  const peukertPath = points
    .map((p, i) => `${i === 0 ? "M" : "L"}${xOf(p.loadWatts).toFixed(1)},${yOf(p.peukertRuntimeHours).toFixed(1)}`)
    .join(" ");

  const linearPath = points
    .map((p, i) => `${i === 0 ? "M" : "L"}${xOf(p.loadWatts).toFixed(1)},${yOf(p.linearRuntimeHours).toFixed(1)}`)
    .join(" ");

  const areaPath =
    points.length > 1
      ? `${peukertPath} L${xOf(points[points.length - 1].loadWatts).toFixed(1)},${plotBottom.toFixed(1)} L${xOf(points[0].loadWatts).toFixed(1)},${plotBottom.toFixed(1)} Z`
      : "";

  const showMarker = currentLoadW > 0 && currentLoadW <= maxLoadW && result.runtimeHours > 0;
  const markerX = xOf(currentLoadW);
  const markerY = yOf(result.runtimeHours);
  const labelOnLeft = markerX > pad.left + plotW * 0.62;
  const labelText = `${Math.round(currentLoadW)}W → ${formatRuntime(result.runtimeHours)}`;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={`Battery runtime versus load curve for ${result.effectiveVoltage}V ${result.nominalAh}Ah ${result.chemistry.shortName} battery`}
      className="h-auto w-full"
      style={{ fontFamily: "var(--font-mono)", fontVariantNumeric: "tabular-nums" }}
    >
      {/* Horizontal grid + Y ticks */}
      {yTicks.map((tick) => {
        const y = yOf(tick);
        return (
          <g key={tick}>
            {tick > 0 && (
              <line
                x1={pad.left}
                x2={plotRight}
                y1={y}
                y2={y}
                stroke={GRID}
                strokeWidth="1"
                shapeRendering="crispEdges"
              />
            )}
            <text
              x={pad.left - 7}
              y={y + fs * 0.35}
              textAnchor="end"
              fontSize={fs}
              fill={tick === 0 ? INK : MUTED}
            >
              {formatHourTick(tick)}
            </text>
          </g>
        );
      })}
      <text x={pad.left - 7} y={pad.top - 10} textAnchor="end" fontSize={fs - 1} fill={MUTED}>
        Runtime
      </text>

      {/* X ticks */}
      {xTicks.map((w) => {
        const x = xOf(w);
        return (
          <g key={w}>
            <line x1={x} x2={x} y1={plotBottom} y2={plotBottom + 4} stroke={MUTED} strokeWidth="1" />
            <text x={x} y={plotBottom + 4 + fs + 3} textAnchor="middle" fontSize={fs} fill={MUTED}>
              {formatWattTick(w)}
            </text>
          </g>
        );
      })}
      <text
        x={pad.left + plotW / 2}
        y={height - 4}
        textAnchor="middle"
        fontSize={fs - 1}
        fill={MUTED}
      >
        {result.inverterActive ? "Useful AC / DC Load (W) · Incl. Inverter Loss" : "Direct DC Load (W)"}
      </text>

      {/* Subtle fill under Peukert curve */}
      {areaPath ? <path d={areaPath} fill={EMERALD} opacity="0.08" /> : null}

      {/* Linear (non-Peukert) reference curve */}
      {linearPath ? (
        <path
          d={linearPath}
          fill="none"
          stroke={LINEAR_STROKE}
          strokeWidth="1.5"
          strokeDasharray="4 4"
        />
      ) : null}

      {/* Peukert-adjusted runtime curve */}
      {peukertPath ? (
        <path
          d={peukertPath}
          fill="none"
          stroke={EMERALD}
          strokeWidth="2.4"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      ) : null}

      {/* Axes */}
      <line x1={pad.left} x2={pad.left} y1={pad.top} y2={plotBottom} stroke={INK} strokeWidth="1" shapeRendering="crispEdges" />
      <line x1={pad.left} x2={plotRight} y1={plotBottom} y2={plotBottom} stroke={INK} strokeWidth="1.25" shapeRendering="crispEdges" />

      {/* Current operating point marker */}
      {showMarker ? (
        <g>
          <line
            x1={markerX}
            x2={markerX}
            y1={markerY}
            y2={plotBottom}
            stroke={AMBER}
            strokeWidth="1.25"
            strokeDasharray="3 3"
          />
          <circle cx={markerX} cy={markerY} r="5.5" fill="#FFFFFF" stroke={AMBER} strokeWidth="2.5" />
          <text
            x={labelOnLeft ? markerX - 10 : markerX + 10}
            y={Math.max(pad.top + 12, markerY - 8)}
            textAnchor={labelOnLeft ? "end" : "start"}
            fontSize={compact ? 10 : 11}
            fontWeight={700}
            fill={INK}
          >
            {labelText}
          </text>
        </g>
      ) : null}
    </svg>
  );
}

export function BatteryRuntimeCurveChart({ result }: { result: BatteryRuntimeResult }) {
  return (
    <div className="vp-card p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h3 className="font-display text-base font-bold tracking-[-0.01em] text-[#14181f]">
            Runtime vs. Load Curve ({result.effectiveVoltage}V {result.nominalAh}Ah {result.chemistry.shortName})
          </h3>
          <p className="mt-0.5 text-xs leading-relaxed text-[#646e7d]">
            Peukert-adjusted runtime (k = {result.peukertExponent.toFixed(2)}) compared against nominal linear Wh ÷ W math
          </p>
        </div>
        <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px] text-[#47505e]">
          <li className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="h-0.5 w-4 bg-[#0f766e]" />
            Peukert runtime
          </li>
          <li className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="h-0.5 w-4 border-t-2 border-dashed border-[#8f98a6]" />
            Linear nominal
          </li>
          <li className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full border-2 border-[#d97706] bg-white" />
            Current load
          </li>
        </ul>
      </div>

      <div className="mt-3 sm:hidden">
        <RuntimeCurveSvg result={result} compact />
      </div>
      <div className="mt-3 hidden sm:block">
        <RuntimeCurveSvg result={result} compact={false} />
      </div>

      <dl className="mt-3 grid grid-cols-3 gap-px overflow-hidden rounded-lg border border-[#dfd9cc] bg-[#dfd9cc] text-xs">
        <div className="bg-[#f7f5f0] px-3 py-2.5">
          <dt className="text-[11px] leading-snug text-[#646e7d]">Effective capacity</dt>
          <dd className="mt-0.5 font-mono-num text-sm font-bold text-[#0f766e]">
            {result.peukertEffectiveFullAh.toFixed(1)} Ah
          </dd>
        </div>
        <div className="bg-[#f7f5f0] px-3 py-2.5">
          <dt className="text-[11px] leading-snug text-[#646e7d]">Peukert derating</dt>
          <dd className="mt-0.5 font-mono-num text-sm font-bold text-[#b45309]">
            {result.peukertCapacityLossPct > 0 ? `−${result.peukertCapacityLossPct.toFixed(1)}%` : "0.0%"}
          </dd>
        </div>
        <div className="bg-[#f7f5f0] px-3 py-2.5">
          <dt className="text-[11px] leading-snug text-[#646e7d]">Discharge rate</dt>
          <dd className="mt-0.5 font-mono-num text-sm font-bold text-[#14181f]">
            {result.cRateLabel}
          </dd>
        </div>
      </dl>
    </div>
  );
}
