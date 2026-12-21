"use client";

import type { BatterySizingResult } from "@/lib/energy/battery-backup";
import { SvgLabelLayer } from "./SvgLabelLayer";
import {
  batteryStackInputFromResult,
  BATTERY_UNIT_KWH,
  computeBatteryLoadPanelGeometry,
  computeBatteryStackGeometry,
  fmtAutonomy,
  GAUGE_MARKER_DROP,
  GAUGE_MARKER_RISE,
  type BatteryStackInput,
} from "./battery-backup-geometry";
import { CHART_EMERALD, CHART_INK, CHART_MUTED, CHART_STEEL, CHART_TRACK, roundTo } from "./svg-labels";

const SVG_STYLE = { fontFamily: "var(--font-mono)", fontVariantNumeric: "tabular-nums" } as const;

function LoadPanelSvg({ result, compact }: { result: BatterySizingResult; compact: boolean }) {
  const g = computeBatteryLoadPanelGeometry(result.activeLoads, compact);
  const summary = g.empty
    ? "No circuits selected."
    : g.rows.map((r) => `${r.shortLabel} ${r.dailyKwh.toFixed(2)} kilowatt-hours, ${Math.round(r.sharePct)} percent`).join("; ");
  return (
    <svg
      viewBox={`0 0 ${g.width} ${g.height}`}
      role="img"
      aria-label={`Critical-load panel allocation by daily energy. ${summary}${g.empty ? "" : `. Total ${roundTo(g.totalDailyKwh, 2)} kilowatt-hours per day.`}`}
      data-chart="battery-loads"
      data-load-count={g.rows.length}
      className="h-auto w-full"
      style={SVG_STYLE}
    >
      {g.empty ? (
        <rect x={g.strip.x} y={g.strip.y} width={g.strip.width} height={g.strip.height} rx="3" fill="none" stroke={CHART_STEEL} strokeWidth="1" strokeDasharray="4 4" />
      ) : (
        g.strip.segments.map((seg) => (
          <rect key={seg.id} x={seg.x} y={g.strip.y} width={seg.width} height={g.strip.height} rx="2" fill={seg.fill} />
        ))
      )}
      {g.layout?.rects.map((r) => (
        <rect key={r.id} x={r.x} y={r.y} width={r.width} height={r.height} rx="2" fill={r.fill} opacity={r.opacity} />
      ))}
      <SvgLabelLayer labels={g.labels} />
    </svg>
  );
}

function StackSvg({ input, compact }: { input: BatteryStackInput; compact: boolean }) {
  const g = computeBatteryStackGeometry(input, compact);
  const a = g.autonomy;
  const sized = a.unitCount > 0;
  return (
    <svg
      viewBox={`0 0 ${g.width} ${g.height}`}
      role="img"
      aria-label={
        sized
          ? `Battery stack of ${a.unitCount} ${BATTERY_UNIT_KWH} kilowatt-hour units, ${roundTo(a.nameplateKwh, 1)} kilowatt-hours nameplate. Required ${roundTo(
              a.requiredUsableKwh,
              1,
            )} of ${roundTo(a.usableKwh, 1)} usable kilowatt-hours. Battery-only autonomy ${fmtAutonomy(a.batteryOnlyHours)} against a ${fmtAutonomy(
              a.targetHours,
            )} target${a.hasSolar ? `, ${fmtAutonomy(a.solarAssistedHours)} with cloudy-day solar recharge` : ""}. Peak surge ${roundTo(
              input.peakSurgeKw,
              1,
            )} of ${roundTo(a.surgeCapacityKw, 1)} kilowatts, ${roundTo(a.surgeHeadroomKw, 1)} kilowatts of headroom.`
          : "Battery stack: no battery sized yet. Select at least one backed-up circuit."
      }
      data-chart="battery-stack"
      data-unit-count={a.unitCount}
      className="h-auto w-full"
      style={SVG_STYLE}
    >
      {g.cells.map((cell) => {
        const nub = Math.min(6, cell.width * 0.4);
        const fillH = (cell.height - 4) * cell.fillFraction;
        return (
          <g key={cell.id}>
            <rect x={cell.x + (cell.width - nub) / 2} y={cell.y - 3} width={nub} height={3} fill={sized ? CHART_INK : CHART_STEEL} />
            <rect
              x={cell.x}
              y={cell.y}
              width={cell.width}
              height={cell.height}
              rx="3"
              fill={sized ? "#FFFFFF" : "none"}
              stroke={sized ? CHART_INK : CHART_STEEL}
              strokeWidth="1.25"
              strokeDasharray={sized ? undefined : "4 4"}
            />
            {fillH > 0 && (
              <rect x={cell.x + 2} y={cell.y + cell.height - 2 - fillH} width={Math.max(0, cell.width - 4)} height={fillH} rx="1.5" fill={CHART_EMERALD} />
            )}
          </g>
        );
      })}

      {g.gauges.map((gauge) => (
        <g key={gauge.id} data-gauge={gauge.id}>
          <rect x={gauge.x} y={gauge.y} width={gauge.width} height={gauge.height} rx="3" fill={CHART_TRACK} />
          {gauge.fills.map((fill) => (
            <rect key={fill.id} data-fill={fill.id} x={fill.x} y={gauge.y} width={fill.width} height={gauge.height} rx="3" fill={fill.fill} opacity={fill.opacity} />
          ))}
          {gauge.markerX !== null && (
            <g data-obstacle="autonomy-target">
              <line x1={gauge.markerX} x2={gauge.markerX} y1={gauge.y - 3} y2={gauge.y + gauge.height + GAUGE_MARKER_DROP} stroke={CHART_INK} strokeWidth="2" />
              <path d={`M${gauge.markerX - 4},${gauge.y - GAUGE_MARKER_RISE} l4,5 l4,-5 Z`} fill={CHART_INK} />
            </g>
          )}
        </g>
      ))}
      {g.autonomyTicks.map((tick) => (
        <line key={tick.hours} x1={tick.x} x2={tick.x} y1={g.autonomyTickBaseY} y2={g.autonomyTickBaseY + 3} stroke={CHART_MUTED} strokeWidth="1" />
      ))}
      <SvgLabelLayer labels={g.labels} />
    </svg>
  );
}

interface Props {
  result: BatterySizingResult;
  usableDodPct: number;
  roundTripEfficiencyPct: number;
}

export function BatteryBackupVisual({ result, usableDodPct, roundTripEfficiencyPct }: Props) {
  const input = batteryStackInputFromResult(result, usableDodPct, roundTripEfficiencyPct);
  const a = computeBatteryStackGeometry(input, false).autonomy;
  const sized = a.unitCount > 0;

  return (
    <div className="no-print vp-card p-4 sm:p-5" data-testid="battery-backup-visual">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h2 className="font-display text-base font-bold tracking-[-0.01em] text-[#14181f]">
            Critical-Load Panel Allocation
          </h2>
          <p className="mt-0.5 text-xs leading-relaxed text-[#646e7d]">
            Each backed-up circuit&rsquo;s share of daily energy (running watts × hours per day)
          </p>
        </div>
        <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px] text-[#47505e]">
          <li className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="h-2.5 w-2.5 rounded-[2px] bg-[#0f766e]" />
            Essential
          </li>
          <li className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="h-2.5 w-2.5 rounded-[2px] bg-[#47505e]" />
            Comfort
          </li>
          <li className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="h-2.5 w-2.5 rounded-[2px] bg-[#d97706]" />
            Heavy motor
          </li>
        </ul>
      </div>

      <div className="mt-3 sm:hidden">
        <LoadPanelSvg result={result} compact />
      </div>
      <div className="mt-3 hidden sm:block">
        <LoadPanelSvg result={result} compact={false} />
      </div>

      <div className="mt-4 border-t border-[#efece4] pt-4">
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
          <h3 className="font-display text-sm font-bold text-[#14181f]">Battery Stack &amp; Hours-of-Autonomy Gauge</h3>
          <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px] text-[#47505e]">
            <li className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className="h-2.5 w-2.5 rounded-[2px] bg-[#0f766e]" />
              Battery only
            </li>
            <li className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className="h-2.5 w-2.5 rounded-[2px] bg-[#d97706]/55" />
              Cloudy-day solar
            </li>
            <li className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className="h-3 w-0.5 bg-[#14181f]" />
              Target
            </li>
          </ul>
        </div>
        <div className="mt-2 sm:hidden">
          <StackSvg input={input} compact />
        </div>
        <div className="mt-2 hidden sm:block">
          <StackSvg input={input} compact={false} />
        </div>
      </div>

      <dl className="mt-3 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-[#dfd9cc] bg-[#dfd9cc] text-xs sm:grid-cols-4">
        <div className="bg-[#f7f5f0] px-3 py-2.5">
          <dt className="text-[11px] leading-snug text-[#646e7d]">Recommended bank</dt>
          <dd className="mt-0.5 font-mono-num text-sm font-bold text-[#14181f]">
            {sized ? `${a.unitCount} × ${BATTERY_UNIT_KWH} kWh` : "—"}
          </dd>
        </div>
        <div className="bg-[#f7f5f0] px-3 py-2.5">
          <dt className="text-[11px] leading-snug text-[#646e7d]">Usable energy</dt>
          <dd className="mt-0.5 font-mono-num text-sm font-bold text-[#0f766e]">{sized ? `${roundTo(a.usableKwh, 1)} kWh` : "—"}</dd>
        </div>
        <div className="bg-[#f7f5f0] px-3 py-2.5">
          <dt className="text-[11px] leading-snug text-[#646e7d]">Battery-only runtime</dt>
          <dd className="mt-0.5 font-mono-num text-sm font-bold text-[#14181f]">{sized ? fmtAutonomy(a.batteryOnlyHours) : "—"}</dd>
        </div>
        <div className="bg-[#f7f5f0] px-3 py-2.5">
          <dt className="text-[11px] leading-snug text-[#646e7d]">With cloudy-day solar</dt>
          <dd className="mt-0.5 font-mono-num text-sm font-bold text-[#b45309]">
            {sized ? (a.hasSolar ? fmtAutonomy(a.solarAssistedHours) : "No solar paired") : "—"}
          </dd>
        </div>
      </dl>
    </div>
  );
}
