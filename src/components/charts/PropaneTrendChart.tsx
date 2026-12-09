"use client";

import { useId } from "react";
import type { PropaneRegionRecord } from "@/lib/energy/benchmarks";

const INK = "#14181F";
const MUTED = "#646E7D";
const GRID = "#E6E1D5";
const AMBER = "#D97706";

function niceUsdStep(span: number, maxTicks: number): number {
  const candidates = [0.01, 0.02, 0.05, 0.1, 0.2, 0.25, 0.5, 1, 2];
  return candidates.find((c) => span / c <= maxTicks) ?? 5;
}

function TrendSvg({ region, compact }: { region: PropaneRegionRecord; compact: boolean }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const series = region.weeklySeries;
  const width = compact ? 350 : 640;
  const height = compact ? 214 : 232;
  const pad = compact
    ? { top: 30, right: 8, bottom: 30, left: 46 }
    : { top: 32, right: 14, bottom: 32, left: 56 };
  const inset = compact ? 18 : 26;
  const fs = compact ? 10.5 : 12;
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;
  const plotBottom = height - pad.bottom;
  const plotRight = width - pad.right;

  const prices = series.map((s) => s.priceUsdGal);
  const rawMin = Math.min(...prices);
  const rawMax = Math.max(...prices);
  const rawSpan = Math.max(0.04, rawMax - rawMin);
  const step = niceUsdStep(rawSpan * 1.6, compact ? 3 : 4);
  const yMin = Math.floor((rawMin - rawSpan * 0.2) / step) * step;
  const yMax = Math.ceil((rawMax + rawSpan * 0.4) / step) * step;
  const ticks: number[] = [];
  for (let t = yMin; t <= yMax + step / 2; t += step) ticks.push(Number(t.toFixed(2)));

  const xOf = (idx: number) =>
    series.length <= 1
      ? pad.left + plotW / 2
      : pad.left + inset + (idx / (series.length - 1)) * (plotW - inset * 2);
  const yOf = (val: number) => pad.top + ((yMax - val) / Math.max(0.01, yMax - yMin)) * plotH;

  const linePath = series
    .map((pt, idx) => `${idx === 0 ? "M" : "L"}${xOf(idx).toFixed(1)},${yOf(pt.priceUsdGal).toFixed(1)}`)
    .join(" ");
  const areaPath =
    series.length > 1
      ? `${linePath} L${xOf(series.length - 1).toFixed(1)},${plotBottom} L${xOf(0).toFixed(1)},${plotBottom} Z`
      : "";
  const lastIdx = series.length - 1;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={`${series.length}-week EIA retail propane price trend for ${region.label}; latest $${region.latestUsdGal.toFixed(3)} per gallon`}
      className="h-auto w-full"
      style={{ fontFamily: "var(--font-mono)", fontVariantNumeric: "tabular-nums" }}
    >
      <defs>
        <linearGradient id={`${uid}-fill`} gradientUnits="userSpaceOnUse" x1="0" y1={pad.top} x2="0" y2={plotBottom}>
          <stop offset="0%" stopColor={AMBER} stopOpacity="0.24" />
          <stop offset="100%" stopColor={AMBER} stopOpacity="0.02" />
        </linearGradient>
      </defs>

      {ticks.map((tick) => (
        <g key={tick}>
          <line
            x1={pad.left}
            x2={plotRight}
            y1={yOf(tick)}
            y2={yOf(tick)}
            stroke={GRID}
            strokeWidth="1"
            shapeRendering="crispEdges"
          />
          <text x={pad.left - 7} y={yOf(tick) + fs * 0.36} textAnchor="end" fontSize={fs} fill={MUTED}>
            ${tick.toFixed(2)}
          </text>
        </g>
      ))}
      <text x={pad.left - 7} y={pad.top - 13} textAnchor="end" fontSize={fs - 1} fill={MUTED}>
        $/gal
      </text>

      <line x1={pad.left} x2={pad.left} y1={pad.top} y2={plotBottom} stroke={INK} strokeWidth="1" shapeRendering="crispEdges" />
      <line x1={pad.left} x2={plotRight} y1={plotBottom} y2={plotBottom} stroke={INK} strokeWidth="1" shapeRendering="crispEdges" />

      {areaPath && <path d={areaPath} fill={`url(#${uid}-fill)`} />}
      <path d={linePath} fill="none" stroke={AMBER} strokeWidth="2.25" strokeLinejoin="round" strokeLinecap="round" />

      {series.map((pt, idx) => {
        const isLast = idx === lastIdx;
        const x = xOf(idx);
        const y = yOf(pt.priceUsdGal);
        return (
          <g key={pt.date}>
            <line x1={x} x2={x} y1={plotBottom} y2={plotBottom + 4} stroke={MUTED} strokeWidth="1" />
            {isLast && (
              <line x1={x} x2={x} y1={y} y2={plotBottom} stroke={INK} strokeWidth="1" strokeDasharray="2 3" opacity="0.5" />
            )}
            {isLast && <circle cx={x} cy={y} r="8" fill={AMBER} opacity="0.18" />}
            <circle
              cx={x}
              cy={y}
              r={isLast ? 4.5 : 3.5}
              fill={isLast ? INK : "#FFFFFF"}
              stroke={isLast ? "#F59E0B" : INK}
              strokeWidth={isLast ? 2 : 1.5}
            />
            <text
              x={x}
              y={y - (isLast ? 13 : 10)}
              textAnchor="middle"
              fontSize={isLast ? fs + 0.5 : fs}
              fontWeight={isLast ? 700 : 500}
              fill={INK}
              stroke="#FFFFFF"
              strokeWidth="3"
              paintOrder="stroke"
            >
              ${pt.priceUsdGal.toFixed(2)}
            </text>
            <text
              x={x}
              y={plotBottom + 4 + fs + 3}
              textAnchor="middle"
              fontSize={fs}
              fontWeight={isLast ? 600 : 400}
              fill={isLast ? INK : MUTED}
            >
              {pt.date.replace(/\/\d{2,4}$/, "")}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export function PropaneTrendChart({ region }: { region: PropaneRegionRecord }) {
  const delta = region.weekOverWeekChangeUsd;
  const deltaTone =
    delta > 0
      ? "border-[#fecaca] bg-[#fef2f2] text-[#b91c1c]"
      : delta < 0
        ? "border-[#99d5cd] bg-[#f0fdfa] text-[#0f766e]"
        : "border-[#dfd9cc] bg-[#f7f5f0] text-[#646e7d]";

  return (
    <div className="vp-card p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h2 className="font-display text-base font-bold tracking-[-0.01em] text-[#14181f]">
            {region.isEstimate ? `Regional Propane Baseline — ${region.label}` : `${region.weeklySeries.length}-Week EIA Retail Propane Trend — ${region.label}`}
          </h2>
          <p className="mt-0.5 text-xs leading-relaxed text-[#646e7d]">
            {region.isEstimate ? "Regional baseline estimate (EIA weekly SHOPP surveys PADD 1–4 only)" : "Official weekly survey ($/gallon, excluding taxes)"}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="font-mono-num text-lg font-bold leading-none tracking-[-0.02em] text-[#14181f]">
            ${region.latestUsdGal.toFixed(3)}
            <span className="text-xs font-medium text-[#646e7d]">/gal</span>
          </span>
          <span className={`rounded-md border px-1.5 py-1 font-mono-num text-[11px] font-semibold leading-none ${deltaTone}`}>
            {region.isEstimate ? "Regional est." : `${delta > 0 ? "▲ +" : delta < 0 ? "▼ −" : "± "}${Math.abs(delta).toFixed(3)} WoW`}
          </span>
        </div>
      </div>

      <div className="mt-3 sm:hidden print:hidden">
        <TrendSvg region={region} compact />
      </div>
      <div className="mt-3 hidden sm:block print:block">
        <TrendSvg region={region} compact={false} />
      </div>
    </div>
  );
}
