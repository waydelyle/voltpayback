"use client";

import type { TouHourBar } from "@/lib/energy/battery-backup";

const INK = "#14181F";
const MUTED = "#646E7D";
const GRID = "#E6E1D5";
const LOAD = "#D9D2C1";
const EMERALD = "#0F766E";
const AMBER = "#D97706";
const PEAK_START = 16;
const PEAK_END = 21;

function niceKwStep(raw: number): number {
  const candidates = [0.25, 0.5, 1, 2, 2.5, 5, 10, 20];
  return candidates.find((c) => c >= raw) ?? 25;
}

function TouSvg({ profile, compact }: { profile: TouHourBar[]; compact: boolean }) {
  const width = compact ? 350 : 640;
  const height = compact ? 232 : 262;
  const pad = compact
    ? { top: 32, right: 8, bottom: 28, left: 40 }
    : { top: 36, right: 12, bottom: 30, left: 50 };
  const fs = compact ? 10.5 : 12;
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;
  const plotBottom = height - pad.bottom;
  const plotRight = width - pad.right;

  const maxPos = Math.max(2.5, ...profile.map((h) => Math.max(h.loadKw, h.batteryKw)));
  const maxNeg = Math.max(0, ...profile.map((h) => -h.batteryKw));
  const step = niceKwStep((maxPos + maxNeg) / (compact ? 4 : 5));
  const yMax = Math.ceil((maxPos * 1.04) / step) * step;
  const yMin = maxNeg > 0 ? -Math.ceil((maxNeg * 1.04) / step) * step : 0;
  const ticks: number[] = [];
  for (let t = yMin; t <= yMax + step / 2; t += step) ticks.push(Number(t.toFixed(2)));

  const yOf = (kw: number) => pad.top + ((yMax - kw) / (yMax - yMin)) * plotH;
  const zeroY = yOf(0);
  const slot = plotW / 24;
  const gap = compact ? 2 : 3;
  const barW = slot - gap;
  const xOfHour = (hour: number) => pad.left + hour * slot;
  const labelEvery = compact ? 6 : 3;
  const peakX = xOfHour(PEAK_START);
  const peakW = (PEAK_END - PEAK_START) * slot;
  const fmtTick = (t: number) => (Number.isInteger(t) ? String(t) : t.toFixed(step < 0.5 ? 2 : 1));

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label="24-hour time-of-use load shift chart: battery discharges during the 4 to 9 PM peak window and recharges off-peak"
      className="h-auto w-full"
      style={{ fontFamily: "var(--font-mono)", fontVariantNumeric: "tabular-nums" }}
    >
      {/* Peak window band + bracket */}
      <rect x={peakX} y={pad.top} width={peakW} height={plotH} fill="#FEF3C7" opacity="0.7" />
      <path
        d={`M${peakX},${pad.top + 5} V${pad.top} H${peakX + peakW} V${pad.top + 5}`}
        fill="none"
        stroke={AMBER}
        strokeWidth="1.5"
      />
      <text
        x={compact ? plotRight : peakX + peakW / 2}
        y={pad.top - 9}
        textAnchor={compact ? "end" : "middle"}
        fontSize={compact ? 10 : 10.5}
        fontWeight={600}
        letterSpacing="0.06em"
        fill="#92400E"
      >
        {compact ? "PEAK 4–9 PM" : "PEAK TOU WINDOW · 4–9 PM"}
      </text>

      {ticks.map((tick) => {
        const y = yOf(tick);
        const isZero = tick === 0;
        return (
          <g key={tick}>
            {!isZero && (
              <line x1={pad.left} x2={plotRight} y1={y} y2={y} stroke={GRID} strokeWidth="1" shapeRendering="crispEdges" />
            )}
            <text
              x={pad.left - 7}
              y={y + fs * 0.36}
              textAnchor="end"
              fontSize={fs}
              fontWeight={isZero ? 600 : 400}
              fill={isZero ? INK : MUTED}
            >
              {tick > 0 ? "+" : tick < 0 ? "−" : ""}
              {fmtTick(Math.abs(tick))}
            </text>
          </g>
        );
      })}
      <text x={pad.left - 7} y={pad.top - 13} textAnchor="end" fontSize={fs - 1} fill={MUTED}>
        kW
      </text>

      {profile.map((h) => {
        const x = xOfHour(h.hour) + gap / 2;
        const loadTop = yOf(h.loadKw);
        const dischargeTop = h.batteryKw > 0 ? yOf(h.batteryKw) : zeroY;
        const chargeBottom = h.batteryKw < 0 ? yOf(h.batteryKw) : zeroY;

        return (
          <g key={h.hour}>
            <rect x={x} y={loadTop} width={barW} height={Math.max(0, zeroY - loadTop)} rx="1.5" fill={LOAD} />
            {h.batteryKw > 0 && (
              <rect x={x} y={dischargeTop} width={barW} height={Math.max(0, zeroY - dischargeTop)} rx="1.5" fill={EMERALD} />
            )}
            {h.batteryKw < 0 && (
              <rect x={x} y={zeroY} width={barW} height={Math.max(0, chargeBottom - zeroY)} rx="1.5" fill={AMBER} />
            )}
            {h.hour % labelEvery === 0 && (
              <>
                <line x1={x + barW / 2} x2={x + barW / 2} y1={plotBottom} y2={plotBottom + 4} stroke={MUTED} strokeWidth="1" />
                <text x={x + barW / 2} y={plotBottom + 4 + fs + 3} textAnchor="middle" fontSize={fs} fill={MUTED}>
                  {h.label}
                </text>
              </>
            )}
          </g>
        );
      })}

      <line x1={pad.left} x2={pad.left} y1={pad.top} y2={plotBottom} stroke={INK} strokeWidth="1" shapeRendering="crispEdges" />
      <line x1={pad.left} x2={plotRight} y1={zeroY} y2={zeroY} stroke={INK} strokeWidth="1.25" shapeRendering="crispEdges" />
      {yMin < 0 && (
        <line x1={pad.left} x2={plotRight} y1={plotBottom} y2={plotBottom} stroke={GRID} strokeWidth="1" shapeRendering="crispEdges" />
      )}
    </svg>
  );
}

export function TouLoadShiftChart({ profile }: { profile: TouHourBar[] }) {
  const dischargedKwh = profile.reduce((sum, h) => sum + Math.max(0, h.batteryKw), 0);
  const rechargedKwh = profile.reduce((sum, h) => sum + Math.max(0, -h.batteryKw), 0);
  const peakLoadKw = Math.max(0, ...profile.map((h) => h.loadKw));

  return (
    <div className="vp-card p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h2 className="font-display text-base font-bold tracking-[-0.01em] text-[#14181f]">
            24-Hour TOU Peak-Shaving &amp; Recharge Profile
          </h2>
          <p className="mt-0.5 text-xs leading-relaxed text-[#646e7d]">
            Discharges during 4–9 PM utility peak window; recharges off-peak or via midday solar
          </p>
        </div>
        <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px] text-[#47505e]">
          <li className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="h-2.5 w-2.5 rounded-[2px] bg-[#d9d2c1]" />
            Household load
          </li>
          <li className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="h-2.5 w-2.5 rounded-[2px] bg-[#0f766e]" />
            Peak discharge
          </li>
          <li className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="h-2.5 w-2.5 rounded-[2px] bg-[#d97706]" />
            Off-peak charge
          </li>
        </ul>
      </div>

      <div className="mt-3 sm:hidden print:hidden">
        <TouSvg profile={profile} compact />
      </div>
      <div className="mt-3 hidden sm:block print:block">
        <TouSvg profile={profile} compact={false} />
      </div>

      <dl className="mt-3 grid grid-cols-3 gap-px overflow-hidden rounded-lg border border-[#dfd9cc] bg-[#dfd9cc] text-xs">
        <div className="bg-[#f7f5f0] px-3 py-2.5">
          <dt className="text-[11px] leading-snug text-[#646e7d]">Discharged 4–9 PM</dt>
          <dd className="mt-0.5 font-mono-num text-sm font-bold text-[#0f766e]">{dischargedKwh.toFixed(1)} kWh</dd>
        </div>
        <div className="bg-[#f7f5f0] px-3 py-2.5">
          <dt className="text-[11px] leading-snug text-[#646e7d]">Recharged off-peak</dt>
          <dd className="mt-0.5 font-mono-num text-sm font-bold text-[#b45309]">{rechargedKwh.toFixed(1)} kWh</dd>
        </div>
        <div className="bg-[#f7f5f0] px-3 py-2.5">
          <dt className="text-[11px] leading-snug text-[#646e7d]">Peak-hour load</dt>
          <dd className="mt-0.5 font-mono-num text-sm font-bold text-[#14181f]">{peakLoadKw.toFixed(2)} kW</dd>
        </div>
      </dl>
    </div>
  );
}
