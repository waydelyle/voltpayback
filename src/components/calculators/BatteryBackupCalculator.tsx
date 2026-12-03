"use client";

import { useMemo, useState } from "react";
import { TouLoadShiftChart } from "@/components/charts/TouLoadShiftChart";
import { LocalInstallerFinder } from "@/components/LocalInstallerFinder";
import {
  calculateBatterySizing,
  DEFAULT_BACKUP_LOADS,
  type BackupScope,
} from "@/lib/energy/battery-backup";

export function BatteryBackupCalculator() {
  const [scope, setScope] = useState<BackupScope>("critical-loads");
  const [selectedIds, setSelectedIds] = useState<string[]>(
    DEFAULT_BACKUP_LOADS.filter((l) => l.defaultCritical).map((l) => l.id),
  );
  const [autonomyDays, setAutonomyDays] = useState(1.5);
  const [pairedSolarKw, setPairedSolarKw] = useState(7.5);
  const [touPeakCents, setTouPeakCents] = useState(52);
  const [touOffPeakCents, setTouOffPeakCents] = useState(22);
  const [costPerKwh, setCostPerKwh] = useState(1050);
  const [utilityRebate, setUtilityRebate] = useState(0);

  function switchScope(next: BackupScope) {
    setScope(next);
    setSelectedIds(
      DEFAULT_BACKUP_LOADS.filter((l) => (next === "whole-home" ? l.defaultWholeHome : l.defaultCritical)).map(
        (l) => l.id,
      ),
    );
  }

  function toggleLoad(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }

  const result = useMemo(
    () =>
      calculateBatterySizing({
        scope,
        selectedLoadIds: selectedIds,
        autonomyDays,
        pairedSolarKw,
        usableDodPct: 90,
        roundTripEfficiencyPct: 90,
        touPeakCentsKwh: touPeakCents,
        touOffPeakCentsKwh: touOffPeakCents,
        installedCostPerKwhUsd: costPerKwh,
        utilityBatteryRebateUsd: utilityRebate,
      }),
    [scope, selectedIds, autonomyDays, pairedSolarKw, touPeakCents, touOffPeakCents, costPerKwh, utilityRebate],
  );

  return (
    <div>
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-5 space-y-5 rounded-xl border border-[#dfd9cc] bg-white p-5 sm:p-6">
          <div>
            <span className="block text-xs font-semibold uppercase tracking-wider text-[#47505e]">
              Backup Panel Scope
            </span>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => switchScope("critical-loads")}
                className={`min-h-[44px] rounded-lg border text-xs font-semibold ${
                  scope === "critical-loads"
                    ? "border-[#14181f] bg-[#14181f] text-white"
                    : "border-[#dfd9cc] bg-[#f7f5f0] text-[#3e4652]"
                }`}
              >
                Critical Loads Panel
              </button>
              <button
                type="button"
                onClick={() => switchScope("whole-home")}
                className={`min-h-[44px] rounded-lg border text-xs font-semibold ${
                  scope === "whole-home"
                    ? "border-[#14181f] bg-[#14181f] text-white"
                    : "border-[#dfd9cc] bg-[#f7f5f0] text-[#3e4652]"
                }`}
              >
                Whole-Home Backup
              </button>
            </div>
          </div>

          <div>
            <span className="block text-xs font-semibold uppercase tracking-wider text-[#47505e]">
              Backed-Up Circuits (Running + Motor Surge)
            </span>
            <div className="mt-2 space-y-1.5">
              {DEFAULT_BACKUP_LOADS.map((load) => {
                const checked = selectedIds.includes(load.id);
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
                    <span className="font-mono-num text-[11px] text-[#646e7d]">
                      {load.runningWatts}W / {load.surgeWatts}W pk
                    </span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 border-t border-[#efece4] pt-4">
            <div>
              <label htmlFor="bat-days" className="block text-xs font-semibold uppercase text-[#47505e]">
                Outage Autonomy (Days)
              </label>
              <input
                id="bat-days"
                type="number"
                step={0.5}
                min={0.5}
                max={4}
                value={autonomyDays}
                onChange={(e) => setAutonomyDays(Number(e.target.value))}
                className="mt-1.5 min-h-[44px] w-full rounded-lg border border-[#dfd9cc] bg-[#f7f5f0] px-3 font-mono-num text-sm"
              />
            </div>
            <div>
              <label htmlFor="bat-solar" className="block text-xs font-semibold uppercase text-[#47505e]">
                Paired Solar (kW DC)
              </label>
              <input
                id="bat-solar"
                type="number"
                step={0.5}
                min={0}
                max={20}
                value={pairedSolarKw}
                onChange={(e) => setPairedSolarKw(Number(e.target.value))}
                className="mt-1.5 min-h-[44px] w-full rounded-lg border border-[#dfd9cc] bg-[#f7f5f0] px-3 font-mono-num text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="tou-peak" className="block text-xs font-semibold uppercase text-[#47505e]">
                TOU Peak Rate (¢/kWh)
              </label>
              <input
                id="tou-peak"
                type="number"
                min={10}
                max={95}
                value={touPeakCents}
                onChange={(e) => setTouPeakCents(Number(e.target.value))}
                className="mt-1.5 min-h-[44px] w-full rounded-lg border border-[#dfd9cc] bg-[#f7f5f0] px-3 font-mono-num text-sm"
              />
            </div>
            <div>
              <label htmlFor="tou-off" className="block text-xs font-semibold uppercase text-[#47505e]">
                TOU Off-Peak (¢/kWh)
              </label>
              <input
                id="tou-off"
                type="number"
                min={5}
                max={60}
                value={touOffPeakCents}
                onChange={(e) => setTouOffPeakCents(Number(e.target.value))}
                className="mt-1.5 min-h-[44px] w-full rounded-lg border border-[#dfd9cc] bg-[#f7f5f0] px-3 font-mono-num text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="bat-cost" className="block text-xs font-semibold uppercase text-[#47505e]">
                Installed Cost ($/kWh)
              </label>
              <input
                id="bat-cost"
                type="number"
                step={50}
                min={650}
                max={1800}
                value={costPerKwh}
                onChange={(e) => setCostPerKwh(Number(e.target.value))}
                className="mt-1.5 min-h-[44px] w-full rounded-lg border border-[#dfd9cc] bg-[#f7f5f0] px-3 font-mono-num text-sm"
              />
            </div>
            <div>
              <label htmlFor="bat-rebate" className="block text-xs font-semibold uppercase text-[#47505e]">
                Utility VPP / SGIP Rebate ($)
              </label>
              <input
                id="bat-rebate"
                type="number"
                step={250}
                min={0}
                max={20000}
                value={utilityRebate}
                onChange={(e) => setUtilityRebate(Number(e.target.value))}
                className="mt-1.5 min-h-[44px] w-full rounded-lg border border-[#dfd9cc] bg-[#f7f5f0] px-3 font-mono-num text-sm"
              />
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 space-y-5">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-[#dfd9cc] bg-white p-4">
              <div className="font-mono text-[11px] uppercase text-[#646e7d]">Recommended Bank</div>
              <div className="mt-1 font-mono-num text-2xl font-bold text-[#14181f]">
                {result.recommendedNameplateKwh} kWh
              </div>
              <div className="mt-0.5 text-xs text-[#646e7d]">
                {result.recommendedUnitCount} × 13.5 kWh LFP
              </div>
            </div>
            <div className="rounded-xl border border-[#dfd9cc] bg-white p-4">
              <div className="font-mono text-[11px] uppercase text-[#646e7d]">Peak Surge Power</div>
              <div className="mt-1 font-mono-num text-2xl font-bold text-[#b45309]">
                {result.peakSurgeKw} kW
              </div>
              <div className="mt-0.5 text-xs text-[#646e7d]">
                {result.continuousInverterKw} kW continuous
              </div>
            </div>
            <div className="rounded-xl border border-[#dfd9cc] bg-white p-4">
              <div className="font-mono text-[11px] uppercase text-[#646e7d]">Est. Net Installed</div>
              <div className="mt-1 font-mono-num text-2xl font-bold text-[#14181f]">
                ${result.netInstalledCostUsd.toLocaleString("en-US")}
              </div>
              <div className="mt-0.5 text-xs text-[#646e7d]">
                Daily load: {result.dailyEnergyKwh} kWh/d
              </div>
            </div>
            <div className="rounded-xl border border-[#dfd9cc] bg-white p-4">
              <div className="font-mono text-[11px] uppercase text-[#646e7d]">TOU Savings / Payback</div>
              <div className="mt-1 font-mono-num text-2xl font-bold text-[#0f766e]">
                ${result.touAnnualSavingsUsd.toLocaleString("en-US")}/yr
              </div>
              <div className="mt-0.5 text-xs text-[#646e7d]">
                {result.touPaybackYears !== null ? `${result.touPaybackYears} yr TOU payback` : "Backup resilience only"}
              </div>
            </div>
          </div>

          <TouLoadShiftChart profile={result.touHourlyProfile} />

          <div className="rounded-xl border border-[#dfd9cc] bg-white p-5">
            <h3 className="font-display text-sm font-bold text-[#14181f]">
              Engineering Sizing Breakdown (90% LFP DoD · 90% Round-Trip Efficiency)
            </h3>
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
            </dl>
          </div>
        </div>
      </div>

      <LocalInstallerFinder
        trade="solar"
        defaultStateCode="CA"
        projectContext={`${result.recommendedNameplateKwh} kWh home battery backup (${result.recommendedUnitCount} units, ${result.peakSurgeKw} kW surge)`}
      />
    </div>
  );
}
