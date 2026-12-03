"use client";

import type { TouHourBar } from "@/lib/energy/battery-backup";

export function TouLoadShiftChart({ profile }: { profile: TouHourBar[] }) {
  const width = 720;
  const height = 220;
  const pad = { top: 20, right: 16, bottom: 32, left: 46 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const maxKw = Math.max(2.5, ...profile.map((h) => Math.max(h.loadKw, Math.abs(h.batteryKw))));
  const zeroY = pad.top + plotH * 0.68;
  const posScale = (plotH * 0.64) / maxKw;
  const negScale = (plotH * 0.28) / maxKw;
  const barW = plotW / 24 - 4;

  return (
    <div className="rounded-xl border border-[#dfd9cc] bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-display text-base font-bold text-[#14181f]">
            24-Hour TOU Peak-Shaving &amp; Recharge Profile
          </h3>
          <p className="text-xs text-[#646e7d]">
            Discharges during 4–9 PM utility peak window; recharges off-peak or via midday solar
          </p>
        </div>
        <div className="flex items-center gap-3 text-xs font-mono">
          <span className="inline-flex items-center gap-1.5 text-[#0f766e]">
            <span className="h-2.5 w-2.5 rounded-sm bg-[#0f766e]" />
            Peak Discharge
          </span>
          <span className="inline-flex items-center gap-1.5 text-[#d97706]">
            <span className="h-2.5 w-2.5 rounded-sm bg-[#d97706]" />
            Off-Peak Charge
          </span>
        </div>
      </div>

      <div className="mt-3 overflow-x-auto">
        <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="24-hour TOU load shift chart" className="h-auto w-full min-w-[300px]">
          <rect
            x={pad.left + (16 / 24) * plotW}
            y={pad.top}
            width={(5 / 24) * plotW}
            height={plotH}
            fill="#FEF3C7"
            opacity="0.65"
          />
          <text
            x={pad.left + (18.5 / 24) * plotW}
            y={pad.top + 12}
            textAnchor="middle"
            className="fill-[#92400E] font-mono text-[9px] font-semibold"
          >
            PEAK TOU (4–9 PM)
          </text>

          <line x1={pad.left} x2={width - pad.right} y1={zeroY} y2={zeroY} stroke="#14181F" strokeWidth="1.2" />
          <text x={pad.left - 6} y={zeroY + 4} textAnchor="end" className="fill-[#646e7d] font-mono text-[10px]">
            0 kW
          </text>
          <text x={pad.left - 6} y={pad.top + 8} textAnchor="end" className="fill-[#646e7d] font-mono text-[10px]">
            +{maxKw.toFixed(1)}
          </text>

          {profile.map((h) => {
            const x = pad.left + (h.hour / 24) * plotW + 2;
            const loadH = h.loadKw * posScale;
            const batPosH = h.batteryKw > 0 ? h.batteryKw * posScale : 0;
            const batNegH = h.batteryKw < 0 ? Math.abs(h.batteryKw) * negScale : 0;

            return (
              <g key={h.hour}>
                <rect
                  x={x}
                  y={zeroY - loadH}
                  width={barW}
                  height={loadH}
                  rx="2"
                  fill="#CBD5E1"
                />
                {batPosH > 0 && (
                  <rect
                    x={x}
                    y={zeroY - batPosH}
                    width={barW}
                    height={batPosH}
                    rx="2"
                    fill="#0F766E"
                  />
                )}
                {batNegH > 0 && (
                  <rect
                    x={x}
                    y={zeroY}
                    width={barW}
                    height={batNegH}
                    rx="2"
                    fill="#D97706"
                  />
                )}
                {h.hour % 3 === 0 && (
                  <text
                    x={x + barW / 2}
                    y={height - 10}
                    textAnchor="middle"
                    className="fill-[#646e7d] font-mono text-[9px]"
                  >
                    {h.label}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
