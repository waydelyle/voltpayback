"use client";

import { ArrowRight } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { HeatPumpPaybackChart } from "@/components/charts/HeatPumpPaybackChart";
import { LocalInstallerFinder } from "@/components/LocalInstallerFinder";
import { ProvenanceChip } from "@/components/ProvenanceChip";
import { clearVpJob, handoffHref, readVpJob, saveHomeState } from "@/lib/job";
import { ALL_STATES, getStateBenchmark, type ClimateZone } from "@/lib/energy/benchmarks";
import { calculateHeatPumpComparison, type InsulationLevel } from "@/lib/energy/heat-pump";

export function HeatPumpCalculator() {
  const [stateCode, setStateCode] = useState("ME");
  const initState = getStateBenchmark("ME");
  const [elecCents, setElecCents] = useState(initState.electricityCentsKwh);
  const [gasTherm, setGasTherm] = useState(initState.natGasUsdTherm);
  const [propaneGal, setPropaneGal] = useState(initState.propaneUsdGal);
  const [climateZone, setClimateZone] = useState<ClimateZone>(initState.climateZone);
  const [homeSqft, setHomeSqft] = useState(2100);
  const [insulation, setInsulation] = useState<InsulationLevel>("average");
  const [hspf2, setHspf2] = useState(9.2);
  const [gasAfue, setGasAfue] = useState(85);
  const [propaneAfue, setPropaneAfue] = useState(85);
  const [upgradeCost, setUpgradeCost] = useState(14_500);
  const [rebateUsd, setRebateUsd] = useState(3000);
  const [profileNotice, setProfileNotice] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const job = readVpJob();
      const savedCode = job?.homeProfile?.stateCode;
      if (savedCode && savedCode !== "ME") {
        const st = getStateBenchmark(savedCode);
        setStateCode(st.code);
        setElecCents(st.electricityCentsKwh);
        setGasTherm(st.natGasUsdTherm);
        setPropaneGal(st.propaneUsdGal);
        setClimateZone(st.climateZone);
        setProfileNotice(`Using ${st.name} (${st.code}) EIA rates from your saved home profile.`);
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  function handleState(code: string) {
    const st = getStateBenchmark(code);
    setStateCode(st.code);
    setElecCents(st.electricityCentsKwh);
    setGasTherm(st.natGasUsdTherm);
    setPropaneGal(st.propaneUsdGal);
    setClimateZone(st.climateZone);
    setProfileNotice(null);
    saveHomeState(st.code, "heat-pump");
  }

  function handleResetProfile() {
    clearVpJob();
    const st = getStateBenchmark("ME");
    setStateCode(st.code);
    setElecCents(st.electricityCentsKwh);
    setGasTherm(st.natGasUsdTherm);
    setPropaneGal(st.propaneUsdGal);
    setClimateZone(st.climateZone);
    setProfileNotice(null);
  }

  const result = useMemo(
    () =>
      calculateHeatPumpComparison({
        stateCode,
        homeSqft,
        climateZone,
        insulation,
        electricityCentsKwh: elecCents,
        natGasUsdTherm: gasTherm,
        propaneUsdGal: propaneGal,
        heatPumpHspf2: hspf2,
        gasFurnaceAfuePct: gasAfue,
        propaneFurnaceAfuePct: propaneAfue,
        heatPumpUpgradeCostUsd: upgradeCost,
        stateUtilityRebateUsd: rebateUsd,
      }),
    [stateCode, homeSqft, climateZone, insulation, elecCents, gasTherm, propaneGal, hspf2, gasAfue, propaneAfue, upgradeCost, rebateUsd],
  );

  const maxAnnual = Math.max(
    result.annualCostUsd.heatPump,
    result.annualCostUsd.natGas,
    result.annualCostUsd.propane,
    1,
  );

  return (
    <div>
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="min-w-0 space-y-4 vp-card p-5 sm:p-6 lg:col-span-5 lg:self-start">
          {profileNotice && (
            <ProvenanceChip
              message={profileNotice}
              actionLabel="Reset to ME"
              onAction={handleResetProfile}
              onDismiss={() => setProfileNotice(null)}
            />
          )}
          <div>
            <label htmlFor="hp-state" className="vp-label">
              State (Live EIA Electricity, Gas &amp; Propane Rates)
            </label>
            <select
              id="hp-state"
              value={stateCode}
              onChange={(e) => handleState(e.target.value)}
              className="mt-1.5 vp-field px-3 text-sm"
            >
              {ALL_STATES.map((s) => (
                <option key={s.code} value={s.code}>
                  {s.name} ({s.code}) — {s.electricityCentsKwh}¢ · ${s.natGasUsdTherm.toFixed(2)}/th · ${s.propaneUsdGal.toFixed(2)}/gal
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-3 items-end gap-2">
            <div>
              <label htmlFor="hp-elec" className="vp-label">Elec ¢/kWh</label>
              <input
                id="hp-elec"
                type="number"
                min={5}
                max={80}
                step={0.2}
                value={elecCents}
                onChange={(e) => setElecCents(Number(e.target.value))}
                className="mt-1 vp-field px-2 font-mono-num text-xs"
              />
            </div>
            <div>
              <label htmlFor="hp-gas" className="vp-label">Gas $/therm</label>
              <input
                id="hp-gas"
                type="number"
                min={0.5}
                max={7.0}
                step={0.05}
                value={gasTherm}
                onChange={(e) => setGasTherm(Number(e.target.value))}
                className="mt-1 vp-field px-2 font-mono-num text-xs"
              />
            </div>
            <div>
              <label htmlFor="hp-prop" className="vp-label">Propane $/gal</label>
              <input
                id="hp-prop"
                type="number"
                min={1.0}
                max={9.0}
                step={0.05}
                value={propaneGal}
                onChange={(e) => setPropaneGal(Number(e.target.value))}
                className="mt-1 vp-field px-2 font-mono-num text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 items-end gap-3">
            <div>
              <label htmlFor="hp-sqft" className="vp-label">Home Area (sq ft)</label>
              <input
                id="hp-sqft"
                type="number"
                step={100}
                min={600}
                max={7500}
                value={homeSqft}
                onChange={(e) => setHomeSqft(Number(e.target.value))}
                className="mt-1.5 vp-field px-3 font-mono-num text-sm"
              />
            </div>
            <div>
              <label htmlFor="hp-ins" className="vp-label">Envelope Insulation</label>
              <select
                id="hp-ins"
                value={insulation}
                onChange={(e) => setInsulation(e.target.value as InsulationLevel)}
                className="mt-1.5 vp-field px-2.5 text-sm"
              >
                <option value="poor">Older / Drafty (+25%)</option>
                <option value="average">Average Code Home</option>
                <option value="tight">Air-Sealed / Tight (-24%)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-3 items-end gap-2 border-t border-[#efece4] pt-4">
            <div>
              <label htmlFor="hp-hspf" className="vp-label">HP HSPF2</label>
              <input
                id="hp-hspf"
                type="number"
                step={0.2}
                min={7.0}
                max={12.0}
                value={hspf2}
                onChange={(e) => setHspf2(Number(e.target.value))}
                className="mt-1 vp-field px-2 font-mono-num text-xs"
              />
            </div>
            <div>
              <label htmlFor="hp-gafue" className="vp-label">Gas AFUE %</label>
              <input
                id="hp-gafue"
                type="number"
                min={70}
                max={97}
                value={gasAfue}
                onChange={(e) => setGasAfue(Number(e.target.value))}
                className="mt-1 vp-field px-2 font-mono-num text-xs"
              />
            </div>
            <div>
              <label htmlFor="hp-pafue" className="vp-label">Prop AFUE %</label>
              <input
                id="hp-pafue"
                type="number"
                min={70}
                max={96}
                value={propaneAfue}
                onChange={(e) => setPropaneAfue(Number(e.target.value))}
                className="mt-1 vp-field px-2 font-mono-num text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 items-end gap-3">
            <div>
              <label htmlFor="hp-cost" className="vp-label">
                Heat Pump Install ($)
              </label>
              <input
                id="hp-cost"
                type="number"
                step={500}
                min={3000}
                max={35000}
                value={upgradeCost}
                onChange={(e) => setUpgradeCost(Number(e.target.value))}
                className="mt-1.5 vp-field px-3 font-mono-num text-sm"
              />
            </div>
            <div>
              <label htmlFor="hp-reb" className="vp-label">
                State / HOMES / Utility Rebate ($)
              </label>
              <input
                id="hp-reb"
                type="number"
                step={250}
                min={0}
                max={14000}
                value={rebateUsd}
                onChange={(e) => setRebateUsd(Number(e.target.value))}
                className="mt-1.5 vp-field px-3 font-mono-num text-sm"
              />
            </div>
          </div>
        </div>

        <div className="min-w-0 lg:col-span-7 space-y-5">
          <div className="vp-kpi-grid sm:grid-cols-3">
            <div className="vp-card p-4">
              <div className="vp-kpi-label text-[#0f766e]">Heat Pump (COP {result.seasonalCop})</div>
              <div className="vp-kpi-value text-[#14181f]">
                ${result.annualCostUsd.heatPump.toLocaleString("en-US")}/yr
              </div>
              <div className="vp-kpi-sub">${result.costPerMmbtuUsd.heatPump.toFixed(2)} / MMBtu</div>
            </div>
            <div className="vp-card p-4">
              <div className="vp-kpi-label">Gas Furnace ({result.effectiveInputs.gasFurnaceAfuePct}% AFUE)</div>
              <div className="vp-kpi-value text-[#14181f]">
                ${result.annualCostUsd.natGas.toLocaleString("en-US")}/yr
              </div>
              <div className="vp-kpi-sub">${result.costPerMmbtuUsd.natGas.toFixed(2)} / MMBtu</div>
            </div>
            <div className="vp-card p-4">
              <div className="vp-kpi-label text-[#b45309]">Propane ({result.effectiveInputs.propaneFurnaceAfuePct}% AFUE)</div>
              <div className="vp-kpi-value text-[#14181f]">
                ${result.annualCostUsd.propane.toLocaleString("en-US")}/yr
              </div>
              <div className="vp-kpi-sub">${result.costPerMmbtuUsd.propane.toFixed(2)} / MMBtu</div>
            </div>
          </div>

          <HeatPumpPaybackChart result={result} />

          {/* Visual Bar Comparison */}
          <div className="vp-card p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold text-[#14181f]">
                Annual Heating Cost Comparison ({result.annualHeatingLoadMmbtu} MMBtu/yr Load)
              </h2>
              <span className="rounded-md bg-[#f7f5f0] px-2.5 py-1 font-mono text-xs font-semibold text-[#0f766e]">
                Lowest OpEx: {result.lowestOperatingCostFuel.toUpperCase()}
              </span>
            </div>

            <div className="mt-4 space-y-3.5">
              {[
                { label: "Cold-Climate Heat Pump", cost: result.annualCostUsd.heatPump, cum15: result.cumulative15YrUsd.heatPump, color: "bg-[#0f766e]" },
                { label: "Natural Gas Furnace", cost: result.annualCostUsd.natGas, cum15: result.cumulative15YrUsd.natGas, color: "bg-[#47505e]" },
                { label: "Propane Furnace", cost: result.annualCostUsd.propane, cum15: result.cumulative15YrUsd.propane, color: "bg-[#d97706]" },
              ].map((bar) => (
                <div key={bar.label}>
                  <div className="flex justify-between text-xs">
                    <span className="font-semibold text-[#14181f]">{bar.label}</span>
                    <span className="font-mono-num text-[#47505e]">
                      <strong className="text-[#14181f]">${bar.cost.toLocaleString("en-US")}/yr</strong> · 15-yr: ${bar.cum15.toLocaleString("en-US")}
                    </span>
                  </div>
                  <div className="mt-1.5 h-4 w-full overflow-hidden rounded-full bg-[#efece4]">
                    <div
                      className={`h-full rounded-full ${bar.color}`}
                      style={{ width: `${Math.max(8, Math.round((bar.cost / maxAnnual) * 100))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-5 grid gap-3 border-t border-[#efece4] pt-4 sm:grid-cols-2 text-xs">
              <div className="rounded-lg bg-[#f7f5f0] p-3">
                <div className="font-mono uppercase text-[#646e7d]">Replacing Propane Furnace</div>
                <div className="mt-1 font-mono-num text-base font-bold text-[#0f766e]">
                  {result.annualSavingsVsPropaneUsd >= 0
                    ? `Saves $${result.annualSavingsVsPropaneUsd.toLocaleString("en-US")}/yr`
                    : `Costs +$${Math.abs(result.annualSavingsVsPropaneUsd).toLocaleString("en-US")}/yr`}
                </div>
                <div className="text-[#47505e]">
                  {result.paybackYearsVsPropane !== null
                    ? `Net payback: ${result.paybackYearsVsPropane} yrs (on $${result.netUpgradeCostUsd.toLocaleString("en-US")})`
                    : "Payback depends on solar offset or lower off-peak rate"}
                </div>
              </div>
              <div className="rounded-lg bg-[#f7f5f0] p-3">
                <div className="font-mono uppercase text-[#646e7d]">Replacing Natural Gas Furnace</div>
                <div className="mt-1 font-mono-num text-base font-bold text-[#14181f]">
                  {result.annualSavingsVsGasUsd >= 0
                    ? `Saves $${result.annualSavingsVsGasUsd.toLocaleString("en-US")}/yr`
                    : `Gas is $${Math.abs(result.annualSavingsVsGasUsd).toLocaleString("en-US")}/yr cheaper`}
                </div>
                <div className="text-[#47505e]">
                  {result.paybackYearsVsGas !== null
                    ? `Net payback: ${result.paybackYearsVsGas} yrs · CO₂ vs propane: -${Math.max(0, result.annualCo2SavingsVsPropaneLbs).toLocaleString("en-US")} lb/yr`
                    : "Consider dual-fuel backup or pairing with rooftop solar"}
                </div>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#efece4] pt-3 text-xs">
              <span className="text-[#47505e]">
                Est. annual heat pump electricity: <strong className="font-mono-num text-[#14181f]">+{result.annualHeatPumpKwh.toLocaleString("en-US")} kWh/yr</strong>
              </span>
              <a
                href={handoffHref("/", { st: stateCode, add: result.annualHeatPumpKwh }, "heat-pump")}
                className="inline-flex items-center gap-1 font-mono font-semibold text-[#b45309] underline-offset-4 hover:underline"
              >
                <span>Add +{result.annualHeatPumpKwh.toLocaleString("en-US")} kWh/yr to Solar Payback</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </a>
            </div>
          </div>
        </div>
      </div>

      <LocalInstallerFinder
        key={stateCode}
        trade="heat-pump"
        defaultStateCode={stateCode}
        projectContext={`Cold-climate heat pump (HSPF2 ${result.effectiveInputs.heatPumpHspf2}, ${result.annualHeatingLoadMmbtu} MMBtu/yr home load) in ${result.stateName}`}
      />
    </div>
  );
}
