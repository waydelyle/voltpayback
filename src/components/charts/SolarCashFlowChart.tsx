"use client";

import { useState } from "react";
import type { SolarYearPoint } from "@/lib/energy/solar-payback";

interface Props {
  schedule: SolarYearPoint[];
  paybackYears: number | null;
  initialOutlayUsd: number;
}

function fmtUsd(val: number): string {
  const abs = Math.abs(val);
  const sign = val < 0 ? "-" : "";
  if (abs >= 1000) {
    return `${sign}$${(abs / 1000).toFixed(abs >= 10_000 ? 0 : 1)}k`;
  }
  return `${sign}$${Math.round(abs)}`;
}

export function SolarCashFlowChart({ schedule, paybackYears, initialOutlayUsd }: Props) {
  const [activeYear, setActiveYear] = useState<number>(
    paybackYears !== null && paybackYears >= 1 ? Math.min(25, Math.ceil(paybackYears)) : 12,
  );

  const points = [
    { year: 0, cumulativeCashFlowUsd: -initialOutlayUsd, annualNetCashFlowUsd: -initialOutlayUsd, productionKwh: 0, utilityRateCents: schedule[0]?.utilityRateCents ?? 0 },
    ...schedule,
  ];

  const width = 760;
  const height = 290;
  const pad = { top: 24, right: 24, bottom: 38, left: 62 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const vals = points.map((p) => p.cumulativeCashFlowUsd);
  const rawMin = Math.min(0, ...vals);
  const rawMax = Math.max(5000, ...vals);
  const range = Math.max(1000, rawMax - rawMin);
  const yMin = rawMin - range * 0.08;
  const yMax = rawMax + range * 0.1;

  const xOf = (yr: number) => pad.left + (yr / 25) * plotW;
  const yOf = (val: number) => pad.top + ((yMax - val) / (yMax - yMin)) * plotH;
  const zeroY = yOf(0);

  const linePath = points
    .map((p, i) => `${i === 0 ? "M" : "L"}${xOf(p.year).toFixed(1)},${yOf(p.cumulativeCashFlowUsd).toFixed(1)}`)
    .join(" ");

  const areaPath = `${linePath} L${xOf(25).toFixed(1)},${zeroY.toFixed(1)} L${xOf(0).toFixed(1)},${zeroY.toFixed(1)} Z`;

  const yTicks = [yMin, yMin + (yMax - yMin) * 0.33, 0, yMax * 0.5, yMax].filter(
    (v, idx, arr) => arr.findIndex((other) => Math.abs(other - v) < range * 0.08) === idx,
  );

  const selected = points.find((p) => p.year === activeYear) ?? points[points.length - 1];

  return (
    <div className="rounded-xl border border-[#dfd9cc] bg-white p-4 sm:p-5 print-break-inside-avoid">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-display text-base font-bold text-[#14181f]">
            25-Year Cumulative Net Cash-Flow &amp; Break-Even Curve
          </h3>
          <p className="text-xs text-[#646e7d]">
            Includes 0.5%/yr panel degradation, utility rate inflation &amp; Year-13 inverter reserve
          </p>
        </div>
        <div className="flex items-center gap-3 text-xs font-mono">
          <span className="inline-flex items-center gap-1.5 text-[#0f766e]">
            <span className="h-2.5 w-2.5 rounded-full bg-[#0f766e]" />
            Net Profit
          </span>
          <span className="inline-flex items-center gap-1.5 text-[#b45309]">
            <span className="h-2.5 w-2.5 rounded-full bg-[#d97706]" />
            Break-Even
          </span>
        </div>
      </div>

      <div className="mt-3 overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label="25-year solar cumulative cash flow chart"
          className="h-auto w-full min-w-[300px]"
        >
          <defs>
            <linearGradient id="vpCashFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0F766E" stopOpacity="0.28" />
              <stop offset="55%" stopColor="#0F766E" stopOpacity="0.06" />
              <stop offset="100%" stopColor="#D97706" stopOpacity="0.16" />
            </linearGradient>
          </defs>

          {yTicks.map((tick, i) => {
            const y = yOf(tick);
            const isZero = Math.abs(tick) < 1;
            return (
              <g key={i}>
                <line
                  x1={pad.left}
                  x2={width - pad.right}
                  y1={y}
                  y2={y}
                  stroke={isZero ? "#14181F" : "#E8E3D8"}
                  strokeWidth={isZero ? 1.5 : 1}
                  strokeDasharray={isZero ? "4 3" : undefined}
                />
                <text
                  x={pad.left - 8}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-[#646e7d] font-mono text-[10px]"
                >
                  {fmtUsd(tick)}
                </text>
              </g>
            );
          })}

          {[0, 5, 10, 15, 20, 25].map((yr) => (
            <text
              key={yr}
              x={xOf(yr)}
              y={height - 12}
              textAnchor="middle"
              className="fill-[#646e7d] font-mono text-[10px]"
            >
              Yr {yr}
            </text>
          ))}

          <path d={areaPath} fill="url(#vpCashFill)" />
          <path d={linePath} fill="none" stroke="#0F766E" strokeWidth="2.8" strokeLinejoin="round" />

          {paybackYears !== null && paybackYears > 0 && paybackYears <= 25 && (
            <g>
              <line
                x1={xOf(paybackYears)}
                x2={xOf(paybackYears)}
                y1={pad.top}
                y2={height - pad.bottom}
                stroke="#D97706"
                strokeWidth="1.5"
                strokeDasharray="3 3"
              />
              <circle cx={xOf(paybackYears)} cy={zeroY} r="5.5" fill="#D97706" stroke="#FFFFFF" strokeWidth="2" />
              <rect
                x={Math.min(width - 142, Math.max(pad.left + 4, xOf(paybackYears) - 52))}
                y={pad.top}
                width="112"
                height="22"
                rx="4"
                fill="#14181F"
              />
              <text
                x={Math.min(width - 86, Math.max(pad.left + 60, xOf(paybackYears) + 4))}
                y={pad.top + 14}
                textAnchor="middle"
                className="fill-[#F59E0B] font-mono text-[10px] font-semibold"
              >
                Break-Even Yr {paybackYears.toFixed(1)}
              </text>
            </g>
          )}

          {points.map((pt) => {
            const isActive = pt.year === selected.year;
            return (
              <g key={pt.year} className="cursor-pointer" onClick={() => setActiveYear(pt.year)}>
                <circle
                  cx={xOf(pt.year)}
                  cy={yOf(pt.cumulativeCashFlowUsd)}
                  r={isActive ? 5.5 : 3}
                  fill={pt.cumulativeCashFlowUsd >= 0 ? "#0F766E" : "#B45309"}
                  stroke="#FFFFFF"
                  strokeWidth={isActive ? 2 : 1}
                  opacity={isActive ? 1 : 0.65}
                />
                <circle
                  cx={xOf(pt.year)}
                  cy={yOf(pt.cumulativeCashFlowUsd)}
                  r="11"
                  fill="transparent"
                  onMouseEnter={() => setActiveYear(pt.year)}
                />
              </g>
            );
          })}
        </svg>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2 rounded-lg border border-[#efece4] bg-[#f7f5f0] p-3 text-xs sm:grid-cols-4">
        <div>
          <span className="text-[#646e7d]">Inspected Year</span>
          <div className="font-mono-num text-sm font-bold text-[#14181f]">Year {selected.year}</div>
        </div>
        <div>
          <span className="text-[#646e7d]">Cumulative Cash Flow</span>
          <div
            className={`font-mono-num text-sm font-bold ${
              selected.cumulativeCashFlowUsd >= 0 ? "text-[#0f766e]" : "text-[#b45309]"
            }`}
          >
            {selected.cumulativeCashFlowUsd >= 0 ? "+" : "-"}$
            {Math.abs(selected.cumulativeCashFlowUsd).toLocaleString("en-US")}
          </div>
        </div>
        <div>
          <span className="text-[#646e7d]">Year Net Cash Flow</span>
          <div className="font-mono-num text-sm font-bold text-[#14181f]">
            {selected.annualNetCashFlowUsd >= 0 ? "+" : "-"}$
            {Math.abs(selected.annualNetCashFlowUsd).toLocaleString("en-US")}
          </div>
        </div>
        <div>
          <span className="text-[#646e7d]">Est. Utility Rate</span>
          <div className="font-mono-num text-sm font-bold text-[#14181f]">
            {selected.utilityRateCents.toFixed(1)}¢/kWh
          </div>
        </div>
      </div>
    </div>
  );
}
