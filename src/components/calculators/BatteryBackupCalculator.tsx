"use client";

import { useScenarioLink } from "./useScenarioLink";

import { ArrowRight, Check, Printer, Share2, Sun } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { BatteryBackupVisual } from "@/components/charts/BatteryBackupVisual";
import { TouLoadShiftChart } from "@/components/charts/TouLoadShiftChart";
import { LocalInstallerFinder } from "@/components/LocalInstallerFinder";
import { ProvenanceChip } from "@/components/ProvenanceChip";
import { ALL_STATES, FEED_METADATA, getStateBenchmark } from "@/lib/energy/benchmarks";
import {
  buildDefaultBatteryUrlState,
  calculateBatterySizing,
  DEFAULT_BACKUP_LOADS,
  deriveStateTouRates,
  parseBatteryInputFromParams,
  serializeBatteryInputToParams,
  type BackupScope,
  type BatteryUrlState,
} from "@/lib/energy/battery-backup";
import {
  clearHandoffHash,
  clearVpJob,
  handoffHref,
  readHandoffParams,
  readVpJob,
  saveBatteryJobSnapshot,
  type SavedSolarSummary,
} from "@/lib/job";

interface ProvenanceBanner {
  message: string;
  actionLabel: string;
  tone: "amber" | "emerald";
  onAction: () => void;
}

export function BatteryBackupCalculator() {
  const [state, setState] = useState<BatteryUrlState>(() => buildDefaultBatteryUrlState("CA"));
  const { copied, copyScenario, manualCopy } = useScenarioLink();
  const [printedOn, setPrintedOn] = useState("");
  const [provenance, setProvenance] = useState<ProvenanceBanner | null>(null);
  const [savedSolar, setSavedSolar] = useState<SavedSolarSummary | null>(null);
  const userEditedRef = useRef(false);

  const activeState = getStateBenchmark(state.stateCode);

  const result = useMemo(
    () =>
      calculateBatterySizing({
        scope: state.scope,
        selectedLoadIds: state.selectedLoadIds,
        autonomyDays: state.autonomyDays,
        pairedSolarKw: state.pairedSolarKw,
        wholeHomeDailyKwh: state.wholeHomeDailyKwh,
        usableDodPct: 90,
        roundTripEfficiencyPct: 90,
        touPeakCentsKwh: state.touPeakCentsKwh,
        touOffPeakCentsKwh: state.touOffPeakCentsKwh,
        installedCostPerKwhUsd: state.installedCostPerKwhUsd,
        utilityBatteryRebateUsd: state.utilityBatteryRebateUsd,
      }),
    [state],
  );

  function updateState(updater: (prev: BatteryUrlState) => BatteryUrlState) {
    userEditedRef.current = true;
    setState(updater);
  }

  function persistBatterySnapshot(nextState: BatteryUrlState, nextResult = calculateBatterySizing({
    scope: nextState.scope,
    selectedLoadIds: nextState.selectedLoadIds,
    autonomyDays: nextState.autonomyDays,
    pairedSolarKw: nextState.pairedSolarKw,
    wholeHomeDailyKwh: nextState.wholeHomeDailyKwh,
    usableDodPct: 90,
    roundTripEfficiencyPct: 90,
    touPeakCentsKwh: nextState.touPeakCentsKwh,
    touOffPeakCentsKwh: nextState.touOffPeakCentsKwh,
    installedCostPerKwhUsd: nextState.installedCostPerKwhUsd,
    utilityBatteryRebateUsd: nextState.utilityBatteryRebateUsd,
  })) {
    saveBatteryJobSnapshot({
      stateCode: nextState.stateCode,
      scope: nextState.scope,
      selectedLoadIds: nextState.selectedLoadIds,
      autonomyDays: nextResult.effectiveInputs.autonomyDays,
      pairedSolarKw: nextResult.effectiveInputs.pairedSolarKw,
      wholeHomeDailyKwh: nextResult.effectiveInputs.wholeHomeDailyKwh,
      recommendedUnitCount: nextResult.recommendedUnitCount,
      recommendedNameplateKwh: nextResult.recommendedNameplateKwh,
      continuousInverterKw: nextResult.continuousInverterKw,
      peakSurgeKw: nextResult.peakSurgeKw,
      estimatedInstalledCostUsd: nextResult.estimatedInstalledCostUsd,
      netInstalledCostUsd: nextResult.netInstalledCostUsd,
      touAnnualSavingsUsd: nextResult.touAnnualSavingsUsd,
      touPeakCentsKwh: nextResult.effectiveInputs.touPeakCentsKwh,
      touOffPeakCentsKwh: nextResult.effectiveInputs.touOffPeakCentsKwh,
      touPaybackYears: nextResult.touPaybackYears,
    });
  }

  useEffect(() => {
    const syncFromUrlOrJob = () => {
      const job = readVpJob();
      setSavedSolar(job?.solarSummary ?? null);

      const handoff = readHandoffParams();
      if (handoff?.source === "hash") {
        const { params } = handoff;
        const from = params.get("from");
        const base = job?.battery
          ? {
              ...buildDefaultBatteryUrlState(job.battery.stateCode),
              scope: job.battery.scope,
              selectedLoadIds: job.battery.selectedLoadIds,
              autonomyDays: job.battery.autonomyDays,
              pairedSolarKw: job.battery.pairedSolarKw,
              wholeHomeDailyKwh: job.battery.wholeHomeDailyKwh,
              touPeakCentsKwh: job.battery.touPeakCentsKwh,
              touOffPeakCentsKwh: job.battery.touOffPeakCentsKwh,
            }
          : buildDefaultBatteryUrlState(job?.homeProfile?.stateCode ?? "CA");
        const next = parseBatteryInputFromParams(params, base);
        const st = getStateBenchmark(next.stateCode);
        setState(next);
        userEditedRef.current = true;
        persistBatterySnapshot(next);

        const label =
          from === "solar"
            ? `Pre-filled from Solar Payback: ${st.code} · ${next.pairedSolarKw} kW array · ${next.wholeHomeDailyKwh} kWh/day · ${next.touPeakCentsKwh}¢/${next.touOffPeakCentsKwh}¢ TOU.`
            : `Loaded ${st.name} (${st.code}) battery handoff parameters.`;

        setProvenance({
          message: label,
          actionLabel: "Undo",
          tone: "emerald",
          onAction: () => {
            setState(base);
            persistBatterySnapshot(base);
            setProvenance(null);
          },
        });
        clearHandoffHash();
        return;
      }

      if (handoff?.source === "search") {
        const { params } = handoff;
        if (
          params.has("st") ||
          params.has("skw") ||
          params.has("solar") ||
          params.has("dkwh") ||
          params.has("daily") ||
          params.has("sc") ||
          params.has("loads") ||
          params.has("peak")
        ) {
          setState(parseBatteryInputFromParams(params));
          return;
        }
      }

      if (job?.battery && (!job.homeProfile || job.homeProfile.stateCode === job.battery.stateCode)) {
        const saved = job.battery;
        const st = getStateBenchmark(saved.stateCode);
        const restored: BatteryUrlState = {
          ...buildDefaultBatteryUrlState(st.code),
          scope: saved.scope,
          selectedLoadIds: saved.selectedLoadIds,
          autonomyDays: saved.autonomyDays,
          pairedSolarKw: saved.pairedSolarKw,
          wholeHomeDailyKwh: saved.wholeHomeDailyKwh,
          touPeakCentsKwh: saved.touPeakCentsKwh,
          touOffPeakCentsKwh: saved.touOffPeakCentsKwh,
        };
        setState(restored);
        setProvenance({
          message: `Restored your saved ${st.name} (${st.code}) battery sizing profile.`,
          actionLabel: "Reset to defaults",
          tone: "emerald",
          onAction: () => {
            clearVpJob();
            setSavedSolar(null);
            userEditedRef.current = false;
            setState(buildDefaultBatteryUrlState("CA"));
            setProvenance(null);
          },
        });
      } else if (job?.homeProfile && job.homeProfile.stateCode !== "CA") {
        const st = getStateBenchmark(job.homeProfile.stateCode);
        const next = buildDefaultBatteryUrlState(st.code);
        if (job.solarSummary && job.solarSummary.stateCode === st.code) {
          next.pairedSolarKw = job.solarSummary.recommendedSystemKw;
          next.wholeHomeDailyKwh = job.solarSummary.wholeHomeDailyKwh;
        }
        setState(next);
        setProvenance({
          message: `Using ${st.name} (${st.code}) TOU rates from your saved home profile.`,
          actionLabel: "Reset to CA",
          tone: "emerald",
          onAction: () => {
            clearVpJob();
            setSavedSolar(null);
            userEditedRef.current = false;
            setState(buildDefaultBatteryUrlState("CA"));
            setProvenance(null);
          },
        });
      }
    };

    const stampPrintDate = () =>
      setPrintedOn(
        new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" }),
      );

    const timer = window.setTimeout(() => {
      syncFromUrlOrJob();
      stampPrintDate();
    }, 0);
    window.addEventListener("popstate", syncFromUrlOrJob);
    window.addEventListener("hashchange", syncFromUrlOrJob);
    window.addEventListener("beforeprint", stampPrintDate);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("popstate", syncFromUrlOrJob);
      window.removeEventListener("hashchange", syncFromUrlOrJob);
      window.removeEventListener("beforeprint", stampPrintDate);
    };
  }, []);

  useEffect(() => {
    if (!userEditedRef.current) return;
    const timer = window.setTimeout(() => {
      persistBatterySnapshot(state, result);
    }, 200);
    return () => window.clearTimeout(timer);
  }, [state, result]);

  function handleStateChange(code: string) {
    const st = getStateBenchmark(code);
    const tou = deriveStateTouRates(st.code);
    updateState((prev) => ({
      ...prev,
      stateCode: st.code,
      touPeakCentsKwh: tou.peakCents,
      touOffPeakCentsKwh: tou.offPeakCents,
    }));
  }

  function switchScope(next: BackupScope) {
    updateState((prev) => ({
      ...prev,
      scope: next,
      wholeHomeDailyKwh: next === "whole-home" ? Math.max(prev.wholeHomeDailyKwh, 38) : 24,
      selectedLoadIds: DEFAULT_BACKUP_LOADS.filter((l) =>
        next === "whole-home" ? l.defaultWholeHome : l.defaultCritical,
      ).map((l) => l.id),
    }));
  }

  function toggleLoad(id: string) {
    updateState((prev) => ({
      ...prev,
      selectedLoadIds: prev.selectedLoadIds.includes(id)
        ? prev.selectedLoadIds.filter((item) => item !== id)
        : [...prev.selectedLoadIds, id],
    }));
  }

  async function handleCopyShareUrl() {
    const params = serializeBatteryInputToParams(state);
    const url = `${window.location.origin}/battery-backup-calculator?${params.toString()}`;
    await copyScenario(url);
  }

  const solarReturnHref = handoffHref(
    "/",
    {
      st: state.stateCode,
      bat: 1,
      batc: result.netInstalledCostUsd,
      batkwh: result.recommendedNameplateKwh,
    },
    "battery",
  );

  const eff = result.effectiveInputs;
  const printScenarioRows: Array<{ label: string; value: string }> = [
    { label: "Backup scope", value: state.scope === "whole-home" ? "Whole-Home Backup" : "Critical Loads Panel" },
    { label: "Outage autonomy", value: `${eff.autonomyDays} days` },
    { label: "Paired solar array", value: `${eff.pairedSolarKw} kW DC` },
    { label: "Whole-home daily load", value: `${result.wholeHomeDailyKwh} kWh/day` },
    { label: "Backed-up daily load", value: `${result.dailyEnergyKwh} kWh/day` },
    { label: "TOU tariff modeled", value: `${eff.touPeakCentsKwh}¢ peak / ${eff.touOffPeakCentsKwh}¢ off-peak` },
    { label: "Installed unit cost", value: `$${eff.installedCostPerKwhUsd.toLocaleString("en-US")}/kWh` },
    { label: "VPP / utility rebate", value: `$${eff.utilityBatteryRebateUsd.toLocaleString("en-US")}` },
    { label: "Chemistry basis", value: "LFP · 90% DoD · 90% RTE" },
  ];

  return (
    <div className="print-sheet">
      {manualCopy}
      {/* Print-only Homeowner Solar + Storage Audit Sheet Header */}
      <div className="hidden print-only mb-4">
        <div className="flex items-end justify-between gap-6 border-b-2 border-[#14181f] pb-2.5">
          <div>
            <div className="font-mono text-[9px] uppercase tracking-[0.16em] text-[#47505e]">
              VoltPayback · Independent Home Energy Modeling
            </div>
            <div className="mt-1 font-display text-[22px] font-bold leading-tight tracking-[-0.02em]">
              Homeowner Solar + Storage Audit Sheet
            </div>
          </div>
          <div className="text-right font-mono text-[9.5px] leading-relaxed text-[#47505e]">
            <div className="text-[11px] font-semibold text-[#14181f]">
              {activeState.name} ({activeState.code})
            </div>
            <div>{printedOn ? `Prepared ${printedOn}` : "voltpayback.com"}</div>
            <div>EIA {FEED_METADATA.electricity.periodLabel} · LFP 90% DoD/RTE</div>
          </div>
        </div>

        <div className="mt-3 print-break-inside-avoid">
          <div className="font-mono text-[9px] font-semibold uppercase tracking-[0.14em] text-[#47505e]">
            Battery sizing &amp; TOU assumptions
          </div>
          <dl className="mt-1.5 grid grid-cols-3 gap-x-6 border-t border-[#14181f] text-[10.5px]">
            {printScenarioRows.map((row) => (
              <div key={row.label} className="flex items-baseline justify-between gap-3 border-b border-[#dfd9cc] py-1">
                <dt className="text-[#47505e]">{row.label}</dt>
                <dd className="font-mono-num text-right font-semibold text-[#14181f]">{row.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="no-print min-w-0 space-y-5 vp-card p-5 sm:p-6 lg:col-span-5 lg:self-start">
          {provenance && (
            <ProvenanceChip
              message={provenance.message}
              actionLabel={provenance.actionLabel}
              tone={provenance.tone}
              onAction={provenance.onAction}
              onDismiss={() => setProvenance(null)}
            />
          )}

          <div>
            <label htmlFor="bat-state" className="vp-label">
              State (Calibrates EIA Rate &amp; TOU Spread)
            </label>
            <select
              id="bat-state"
              value={state.stateCode}
              onChange={(e) => handleStateChange(e.target.value)}
              className="mt-1.5 vp-field px-3 text-sm font-medium"
            >
              {ALL_STATES.map((s) => (
                <option key={s.code} value={s.code}>
                  {s.name} ({s.code}) — {s.electricityCentsKwh}¢/kWh avg
                </option>
              ))}
            </select>
          </div>

          <div>
            <span className="vp-label">Backup Panel Scope</span>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <button
                type="button"
                aria-pressed={state.scope === "critical-loads"}
                onClick={() => switchScope("critical-loads")}
                className={`vp-choice rounded-lg border px-2 text-xs font-semibold ${
                  state.scope === "critical-loads"
                    ? "border-[#14181f] bg-[#14181f] text-white"
                    : "border-[#dfd9cc] bg-[#f7f5f0] text-[#3e4652]"
                }`}
              >
                Critical Loads Panel
              </button>
              <button
                type="button"
                aria-pressed={state.scope === "whole-home"}
                onClick={() => switchScope("whole-home")}
                className={`vp-choice rounded-lg border px-2 text-xs font-semibold ${
                  state.scope === "whole-home"
                    ? "border-[#14181f] bg-[#14181f] text-white"
                    : "border-[#dfd9cc] bg-[#f7f5f0] text-[#3e4652]"
                }`}
              >
                Whole-Home Backup
              </button>
            </div>
          </div>

          <div>
            <span className="vp-label">Backed-Up Circuits (Running + Motor Surge)</span>
            <div className="mt-2 space-y-1.5">
              {DEFAULT_BACKUP_LOADS.map((load) => {
                const checked = state.selectedLoadIds.includes(load.id);
                return (
                  <label
                    key={load.id}
                    className={`flex min-h-[44px] cursor-pointer items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${
                      checked
                        ? "border-[#d97706] bg-[#fffbeb]"
                        : "border-[#efece4] bg-[#f7f5f0]/70 text-[#47505e]"
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleLoad(load.id)}
                        className="h-4 w-4 accent-[#d97706]"
                      />
                      <span className="font-medium text-[#14181f]">{load.label}</span>
                    </span>
                    <span className="shrink-0 font-mono-num text-[11px] text-[#646e7d]">
                      {load.runningWatts}W · {load.surgeWatts}W surge
                    </span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 items-end gap-3 border-t border-[#efece4] pt-4">
            <div>
              <label htmlFor="bat-days" className="vp-label">
                Outage Autonomy (Days)
              </label>
              <input
                id="bat-days"
                type="number"
                step={0.5}
                min={0.5}
                max={4}
                value={state.autonomyDays}
                onChange={(e) => updateState((p) => ({ ...p, autonomyDays: Number(e.target.value) }))}
                className="mt-1.5 vp-field px-3 font-mono-num text-sm"
              />
            </div>
            <div>
              <label htmlFor="bat-solar" className="vp-label">
                Paired Solar (kW DC)
              </label>
              <input
                id="bat-solar"
                type="number"
                step={0.5}
                min={0}
                max={25}
                value={state.pairedSolarKw}
                onChange={(e) => updateState((p) => ({ ...p, pairedSolarKw: Number(e.target.value) }))}
                className="mt-1.5 vp-field px-3 font-mono-num text-sm"
              />
            </div>
          </div>

          <div>
            <label htmlFor="bat-home-kwh" className="vp-label">
              Whole-Home Daily Usage (kWh/day, caps 4–9 PM TOU shift)
            </label>
            <input
              id="bat-home-kwh"
              type="number"
              min={8}
              max={150}
              step={1}
              value={state.wholeHomeDailyKwh}
              onChange={(e) => updateState((p) => ({ ...p, wholeHomeDailyKwh: Number(e.target.value) }))}
              className="mt-1.5 vp-field px-3 font-mono-num text-sm"
            />
          </div>

          <div className="grid grid-cols-2 items-end gap-3">
            <div>
              <label htmlFor="tou-peak" className="vp-label">
                TOU Peak Rate (¢/kWh)
              </label>
              <input
                id="tou-peak"
                type="number"
                min={10}
                max={95}
                value={state.touPeakCentsKwh}
                onChange={(e) => updateState((p) => ({ ...p, touPeakCentsKwh: Number(e.target.value) }))}
                className="mt-1.5 vp-field px-3 font-mono-num text-sm"
              />
            </div>
            <div>
              <label htmlFor="tou-off" className="vp-label">
                TOU Off-Peak (¢/kWh)
              </label>
              <input
                id="tou-off"
                type="number"
                min={5}
                max={60}
                value={state.touOffPeakCentsKwh}
                onChange={(e) => updateState((p) => ({ ...p, touOffPeakCentsKwh: Number(e.target.value) }))}
                className="mt-1.5 vp-field px-3 font-mono-num text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 items-end gap-3">
            <div>
              <label htmlFor="bat-cost" className="vp-label">
                Installed Cost ($/kWh)
              </label>
              <input
                id="bat-cost"
                type="number"
                step={50}
                min={650}
                max={1800}
                value={state.installedCostPerKwhUsd}
                onChange={(e) => updateState((p) => ({ ...p, installedCostPerKwhUsd: Number(e.target.value) }))}
                className="mt-1.5 vp-field px-3 font-mono-num text-sm"
              />
            </div>
            <div>
              <label htmlFor="bat-rebate" className="vp-label">
                Utility VPP / SGIP Rebate ($)
              </label>
              <input
                id="bat-rebate"
                type="number"
                step={250}
                min={0}
                max={20000}
                value={state.utilityBatteryRebateUsd}
                onChange={(e) => updateState((p) => ({ ...p, utilityBatteryRebateUsd: Number(e.target.value) }))}
                className="mt-1.5 vp-field px-3 font-mono-num text-sm"
              />
            </div>
          </div>
        </div>

        <div className="min-w-0 lg:col-span-7 space-y-5 print:space-y-4">
          {/* Action Bar (Share URL + Print/PDF Audit) */}
          <div className="no-print flex flex-col gap-3 rounded-[10px] bg-[#14181f] p-3 pl-4 text-white shadow-[0_10px_24px_-16px_rgba(20,24,31,0.7)] sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-center gap-3">
              <span aria-hidden="true" className="relative flex h-2 w-2 shrink-0">
                <span className="absolute inline-flex h-full w-full rounded-full bg-[#10b981] opacity-60 motion-safe:animate-ping" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-[#10b981]" />
              </span>
              <div className="min-w-0 leading-tight">
                <div className="flex items-center gap-2">
                  <span className="truncate font-display text-[15px] font-bold tracking-[-0.01em]">
                    {activeState.name}
                  </span>
                  <span className="shrink-0 rounded-[3px] border border-[#0f766e] px-1.5 py-0.5 font-mono text-[9.5px] font-semibold uppercase tracking-[0.1em] text-[#5eead4]">
                    {result.recommendedUnitCount}× 13.5 kWh
                  </span>
                </div>
                <div className="mt-1 font-mono-num text-[11px] text-[#a8b0bc]">
                  {eff.touPeakCentsKwh}¢ peak / {eff.touOffPeakCentsKwh}¢ off-peak · {eff.pairedSolarKw} kW solar
                </div>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={handleCopyShareUrl}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#374151] bg-[#1f2633] px-3.5 text-xs font-semibold text-white transition-colors hover:border-[#f59e0b] sm:flex-none"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-[#10b981]" /> : <Share2 className="h-3.5 w-3.5 text-[#f59e0b]" />}
                {copied ? "Link Copied" : "Share URL"}
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#b45309] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#92400e] sm:flex-none"
              >
                <Printer className="h-3.5 w-3.5" />
                Print / PDF Audit
              </button>
            </div>
          </div>

          <div className="vp-kpi-grid grid-cols-2 lg:grid-cols-4 print:grid-cols-4">
            <div className="vp-card p-4">
              <div className="vp-kpi-label">Recommended Bank</div>
              <div className="vp-kpi-value text-[#14181f]">{result.recommendedNameplateKwh} kWh</div>
              <div className="vp-kpi-sub">{result.recommendedUnitCount} × 13.5 kWh LFP</div>
            </div>
            <div className="vp-card p-4">
              <div className="vp-kpi-label">Peak Surge Power</div>
              <div className="vp-kpi-value text-[#b45309]">{result.peakSurgeKw} kW</div>
              <div className="vp-kpi-sub">{result.continuousInverterKw} kW continuous</div>
            </div>
            <div className="vp-card p-4">
              <div className="vp-kpi-label">Est. Net Installed</div>
              <div className="vp-kpi-value text-[#14181f]">
                ${result.netInstalledCostUsd.toLocaleString("en-US")}
              </div>
              <div className="vp-kpi-sub">Daily load: {result.dailyEnergyKwh} kWh/d</div>
            </div>
            <div className="vp-card p-4">
              <div className="vp-kpi-label">TOU Savings / Payback</div>
              <div className="vp-kpi-value text-[#0f766e]">
                ${result.touAnnualSavingsUsd.toLocaleString("en-US")}/yr
              </div>
              <div className="vp-kpi-sub">
                {result.touPaybackYears !== null ? `${result.touPaybackYears} yr TOU payback` : "Backup resilience only"}
              </div>
            </div>
          </div>

          <BatteryBackupVisual result={result} usableDodPct={90} roundTripEfficiencyPct={90} />

          <TouLoadShiftChart profile={result.touHourlyProfile} />

          <div className="vp-card p-5 print-break-inside-avoid">
            <h2 className="font-display text-sm font-bold text-[#14181f]">
              Engineering Sizing Breakdown (90% LFP DoD · 90% Round-Trip Efficiency)
            </h2>
            <dl className="mt-3 grid gap-3 sm:grid-cols-2 text-xs">
              <div className="flex justify-between border-b border-[#efece4] pb-2">
                <dt className="text-[#646e7d]">Required Usable Capacity</dt>
                <dd className="font-mono-num font-bold text-[#14181f]">{result.requiredUsableKwh} kWh</dd>
              </div>
              <div className="flex justify-between border-b border-[#efece4] pb-2">
                <dt className="text-[#646e7d]">Minimum Nameplate (90% DoD)</dt>
                <dd className="font-mono-num font-bold text-[#14181f]">{result.requiredNameplateKwh} kWh</dd>
              </div>
              <div className="flex justify-between border-b border-[#efece4] pb-2">
                <dt className="text-[#646e7d]">Net Daily Drain After Cloudy Solar</dt>
                <dd className="font-mono-num font-bold text-[#14181f]">{result.netDailyEnergyAfterSolarKwh} kWh/day</dd>
              </div>
              <div className="flex justify-between border-b border-[#efece4] pb-2">
                <dt className="text-[#646e7d]">Net TOU Spread (After 10% RTE Loss)</dt>
                <dd className="font-mono-num font-bold text-[#0f766e]">{result.touEffectiveSpreadCents}¢/kWh</dd>
              </div>
              <div className="flex justify-between border-b border-[#efece4] pb-2 sm:col-span-2">
                <dt className="text-[#646e7d]">Daily 4–9 PM Peak Shift (Capped by Peak Load)</dt>
                <dd className="font-mono-num font-bold text-[#14181f]">
                  {result.dailyArbitrageKwh} kWh/day (of {result.peakWindowLoadKwh} kWh peak load)
                </dd>
              </div>
            </dl>
          </div>
        </div>
      </div>

      {/* Contextual Battery -> Solar Return Handoff Dock (in normal flow, server-rendered # fragment href) */}
      <div className="no-print mt-5 flex flex-col gap-3 rounded-[10px] border border-[#dfd9cc] bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#f3d199] bg-[#fffbeb] text-[#b45309]">
            <Sun className="h-4.5 w-4.5" />
          </div>
          <div className="min-w-0">
            <div className="font-display text-sm font-bold text-[#14181f]">
              Apply Sized Battery to 25-Year Solar Payback Model
            </div>
            <p className="mt-0.5 text-xs leading-relaxed text-[#47505e]">
              {result.recommendedUnitCount === 0 ? (
                <>Select at least one backed-up circuit above to size a battery bank for {activeState.name}.</>
              ) : (
                <>
                  Carries your {result.recommendedNameplateKwh} kWh bank (${result.netInstalledCostUsd.toLocaleString("en-US")}{" "}
                  net installed) back to Studio 01 for {activeState.name}.{" "}
                  {result.recommendedUnitCount > 1
                    ? "Solar Payback applies your full multi-unit hardware cost alongside its 78% self-consumption rate in net-billing states."
                    : "Updates gross cost, Year-13 reserve, and your unified Solar + Storage Print Audit Sheet."}
                </>
              )}
            </p>
          </div>
        </div>
        {result.recommendedUnitCount > 0 ? (
          <a
            href={solarReturnHref}
            onClick={() => persistBatterySnapshot(state, result)}
            className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[#14181f] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#272f3d]"
          >
            <span>
              Apply {result.recommendedNameplateKwh} kWh (+${result.netInstalledCostUsd.toLocaleString("en-US")}) to Solar Payback
            </span>
            <ArrowRight className="h-3.5 w-3.5 text-[#f59e0b]" />
          </a>
        ) : (
          <span className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-lg border border-[#dfd9cc] bg-[#f7f5f0] px-4 py-2.5 text-xs font-semibold text-[#646e7d]">
            Select circuits to size battery
          </span>
        )}
      </div>

      {/* Print-only Backed-Up Circuits Schedule & Optional Paired Solar Summary */}
      <div className="hidden print-only mt-4 space-y-4">
        <div className="vp-card p-4 print-break-inside-avoid">
          <div className="font-mono text-[9.5px] font-semibold uppercase tracking-[0.14em] text-[#14181f]">
            Backed-Up Circuit Schedule ({result.activeLoads.length} circuits)
          </div>
          <table className="vp-table mt-2">
            <thead>
              <tr>
                <th scope="col" className="py-1.5 pr-3">Circuit / Load</th>
                <th scope="col" className="num py-1.5 pr-3">Running W</th>
                <th scope="col" className="num py-1.5 pr-3">Motor Surge W</th>
                <th scope="col" className="num py-1.5 pr-3">Hours/Day</th>
                <th scope="col" className="num py-1.5">Daily kWh</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#efece4] font-mono-num">
              {result.activeLoads.map((load) => (
                <tr key={load.id}>
                  <td className="py-1.5 pr-3 font-sans font-medium text-[#14181f]">{load.label}</td>
                  <td className="num py-1.5 pr-3">{load.runningWatts.toLocaleString("en-US")} W</td>
                  <td className="num py-1.5 pr-3">{load.surgeWatts.toLocaleString("en-US")} W</td>
                  <td className="num py-1.5 pr-3">{load.dailyHours} h</td>
                  <td className="num py-1.5 font-semibold">
                    {((load.runningWatts * load.dailyHours) / 1000).toFixed(2)} kWh
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {savedSolar && (
          <div className="vp-card p-4 print-break-inside-avoid">
            <div className="font-mono text-[9.5px] font-semibold uppercase tracking-[0.14em] text-[#b45309]">
              Paired 25-Year Solar Payback Summary ({savedSolar.stateName})
            </div>
            <dl className="mt-2 grid grid-cols-3 gap-x-6 text-[10.5px]">
              <div className="flex justify-between border-b border-[#dfd9cc] py-1">
                <dt className="text-[#47505e]">Solar System Size</dt>
                <dd className="font-mono-num font-semibold">{savedSolar.recommendedSystemKw} kW DC</dd>
              </div>
              <div className="flex justify-between border-b border-[#dfd9cc] py-1">
                <dt className="text-[#47505e]">Modeled Payback</dt>
                <dd className="font-mono-num font-semibold">
                  {savedSolar.paybackYears === null ? "> 25 yrs" : `${savedSolar.paybackYears.toFixed(1)} yrs`}
                </dd>
              </div>
              <div className="flex justify-between border-b border-[#dfd9cc] py-1">
                <dt className="text-[#47505e]">25-Yr Net Savings</dt>
                <dd className="font-mono-num font-semibold">
                  {savedSolar.netSavings25YrUsd >= 0 ? "+" : "-"}$
                  {Math.abs(savedSolar.netSavings25YrUsd).toLocaleString("en-US")}
                </dd>
              </div>
            </dl>
          </div>
        )}

        <div className="border-t-2 border-[#14181f] pt-2.5 text-[9.5px] leading-snug text-[#47505e] print-break-inside-avoid">
          <span className="font-semibold text-[#14181f]">Basis &amp; limits:</span> LFP 13.5 kWh modular storage
          sizing (90% DoD, 90% AC-to-AC round-trip efficiency, 4–9 PM peak arbitrage capped by household peak load).
          Verify inverter LRA surge ratings, NEC 706 energy storage installation clearances, and utility VPP/SGIP
          eligibility with a licensed electrical contractor. voltpayback.com
        </div>
      </div>

      <LocalInstallerFinder
        key={state.stateCode}
        trade="solar"
        defaultStateCode={state.stateCode}
        projectContext={`${result.recommendedNameplateKwh} kWh home battery backup (${result.recommendedUnitCount} units, ${result.peakSurgeKw} kW surge) in ${activeState.name}`}
      />
    </div>
  );
}
