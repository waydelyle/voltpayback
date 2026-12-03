"use client";

import type { PropaneRegionRecord } from "@/lib/energy/benchmarks";

export function PropaneTrendChart({ region }: { region: PropaneRegionRecord }) {
  const series = region.weeklySeries;
  const width = 560;
  const height = 165;
  const pad = { top: 20, right: 24, bottom: 28, left: 50 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const prices = series.map((s) => s.priceUsdGal);
  const minP = Math.min(...prices) - 0.12;
  const maxP = Math.max(...prices) + 0.12;
  const span = Math.max(0.1, maxP - minP);

  const xOf = (idx: number) =>
    series.length <= 1 ? pad.left + plotW / 2 : pad.left + (idx / (series.length - 1)) * plotW;
  const yOf = (val: number) => pad.top + ((maxP - val) / span) * plotH;

  const path = series
    .map((pt, idx) => `${idx === 0 ? "M" : "L"}${xOf(idx).toFixed(1)},${yOf(pt.priceUsdGal).toFixed(1)}`)
    .join(" ");

  return (
    <div className="rounded-xl border border-[#dfd9cc] bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-display text-sm font-bold text-[#14181f]">
            6-Week EIA Retail Propane Trend — {region.label}
          </h3>
          <p className="text-xs text-[#646e7d]">Official weekly survey ($/gallon, excluding taxes)</p>
        </div>
        <div className="font-mono-num text-sm font-bold text-[#14181f]">
          ${region.latestUsdGal.toFixed(3)}/gal{" "}
          <span
            className={`text-xs ${
              region.weekOverWeekChangeUsd > 0
                ? "text-[#b91c1c]"
                : region.weekOverWeekChangeUsd < 0
                  ? "text-[#0f766e]"
                  : "text-[#646e7d]"
            }`}
          >
            ({region.weekOverWeekChangeUsd >= 0 ? "+" : ""}
            {region.weekOverWeekChangeUsd.toFixed(3)} WoW)
          </span>
        </div>
      </div>

      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="6-week EIA propane price trend" className="mt-2 h-auto w-full">
        {[minP, (minP + maxP) / 2, maxP].map((tick, i) => (
          <g key={i}>
            <line x1={pad.left} x2={width - pad.right} y1={yOf(tick)} y2={yOf(tick)} stroke="#EFECE4" />
            <text x={pad.left - 8} y={yOf(tick) + 4} textAnchor="end" className="fill-[#646e7d] font-mono text-[10px]">
              ${tick.toFixed(2)}
            </text>
          </g>
        ))}

        <path d={path} fill="none" stroke="#D97706" strokeWidth="2.6" strokeLinejoin="round" />

        {series.map((pt, idx) => (
          <g key={pt.date}>
            <circle cx={xOf(idx)} cy={yOf(pt.priceUsdGal)} r="4" fill="#14181F" stroke="#F59E0B" strokeWidth="2" />
            <text x={xOf(idx)} y={yOf(pt.priceUsdGal) - 8} textAnchor="middle" className="fill-[#14181F] font-mono text-[9px] font-semibold">
              ${pt.priceUsdGal.toFixed(2)}
            </text>
            <text x={xOf(idx)} y={height - 8} textAnchor="middle" className="fill-[#646e7d] font-mono text-[9px]">
              {pt.date}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}
