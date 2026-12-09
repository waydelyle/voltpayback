"use client";

import { useMemo, useState } from "react";
import { PropaneTrendChart } from "@/components/charts/PropaneTrendChart";
import { LocalInstallerFinder } from "@/components/LocalInstallerFinder";
import {
  ALL_STATES,
  FEED_METADATA,
  getPropaneRegion,
  getStateBenchmark,
  PROPANE_REGIONS,
  type ClimateZone,
} from "@/lib/energy/benchmarks";
import {
  calculatePropaneMetrics,
  NFPA_SAFE_FILL_MAX_PCT,
  STANDARD_TANK_SIZES,
} from "@/lib/energy/propane";

export function PropanePriceCalculator() {
  const [regionId, setRegionId] = useState("US");
  const [stateCode, setStateCode] = useState("ME");
  const [pricePerGal, setPricePerGal] = useState(FEED_METADATA.propane.usAverageUsdGal);
  const [tankSize, setTankSize] = useState<number>(500);
  const [currentPct, setCurrentPct] = useState(20);
  const [homeSqft, setHomeSqft] = useState(2200);
  const [climateZone, setClimateZone] = useState<ClimateZone>("cold");
  const [furnaceAfue, setFurnaceAfue] = useState(85);
  const [heatPumpCop, setHeatPumpCop] = useState(2.7);

  const activeRegion = getPropaneRegion(regionId);
  const activeState = getStateBenchmark(stateCode);

  function selectRegion(id: string) {
    setRegionId(id);
    const reg = getPropaneRegion(id);
    setPricePerGal(reg.latestUsdGal);
  }

  function selectState(code: string) {
    setStateCode(code);
    const st = getStateBenchmark(code);
    setPricePerGal(st.propaneUsdGal);
    setClimateZone(st.climateZone);
    setRegionId(st.padd);
  }

  const result = useMemo(
    () =>
      calculatePropaneMetrics({
        pricePerGallonUsd: pricePerGal,
        tankSizeGallons: tankSize,
        currentGaugePct: currentPct,
        targetFillPct: NFPA_SAFE_FILL_MAX_PCT,
        homeSqft,
        climateZone,
        furnaceAfuePct: furnaceAfue,
        electricityCentsKwh: activeState.electricityCentsKwh,
        comparisonHeatPumpCop: heatPumpCop,
      }),
    [pricePerGal, tankSize, currentPct, homeSqft, climateZone, furnaceAfue, activeState.electricityCentsKwh, heatPumpCop],
  );

  return (
    <div>
      {/* Live EIA Regional Price Strip */}
      <div className="mb-6 grid gap-2.5 grid-cols-2 sm:grid-cols-3 lg:grid-cols-5">
        {PROPANE_REGIONS.slice(0, 5).map((reg, idx) => {
          const active = reg.id === regionId;
          return (
            <button
              key={reg.id}
              type="button"
              onClick={() => selectRegion(reg.id)}
              aria-pressed={active}
              className={`min-h-[68px] rounded-[10px] border p-3 text-left shadow-[0_1px_2px_rgba(20,24,31,0.04)] transition-colors ${
                idx === 0 ? "col-span-2 sm:col-span-1" : ""
              } ${
                active
                  ? "border-[#14181f] bg-[#14181f] text-white"
                  : "border-[#dfd9cc] bg-white hover:border-[#d97706]"
              }`}
            >
              <div className={`font-mono text-[10px] uppercase ${active ? "text-[#f59e0b]" : "text-[#646e7d]"}`}>
                {reg.label.replace(/\s*\(PADD.*?\)/, "")}
              </div>
              <div className="mt-1 font-mono-num text-lg font-bold">${reg.latestUsdGal.toFixed(3)}/gal</div>
            </button>
          );
        })}
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="min-w-0 space-y-5 vp-card p-5 sm:p-6 lg:col-span-5 lg:self-start">
          <div>
            <label htmlFor="prop-state" className="vp-label">
              State Benchmark (EIA Weekly SHOPP / PADD)
            </label>
            <select
              id="prop-state"
              value={stateCode}
              onChange={(e) => selectState(e.target.value)}
              className="mt-1.5 vp-field px-3 text-sm"
            >
              {ALL_STATES.map((s) => (
                <option key={s.code} value={s.code}>
                  {s.name} ({s.code}) — ${s.propaneUsdGal.toFixed(2)}/gal · {s.electricityCentsKwh}¢/kWh
                </option>
              ))}
            </select>
            <p className="mt-1.5 font-mono text-[11px] text-[#646e7d]">
              {activeState.propaneSource === "baseline-estimate"
                ? "Regional estimate (EIA weekly SHOPP excludes West Coast PADD 5)"
                : activeState.propaneSource === "eia-state"
                  ? `Live EIA weekly state survey (${FEED_METADATA.propane.reportDateLabel})`
                  : `Live EIA weekly ${activeState.padd.replace("_", " ")} survey (${FEED_METADATA.propane.reportDateLabel})`}
            </p>
          </div>

          <div>
            <span className="vp-label">
              ASME Propane Tank Size (80% NFPA 58 Safe Fill)
            </span>
            <div className="mt-2 grid grid-cols-4 gap-2">
              {STANDARD_TANK_SIZES.map((sz) => (
                <button
                  key={sz}
                  type="button"
                  aria-pressed={tankSize === sz}
                  onClick={() => setTankSize(sz)}
                  className={`vp-choice rounded-lg border px-1 font-mono-num text-xs font-bold ${
                    tankSize === sz
                      ? "border-[#14181f] bg-[#14181f] text-white"
                      : "border-[#dfd9cc] bg-[#f7f5f0] text-[#14181f]"
                  }`}
                >
                  {sz} gal
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-xs text-[#646e7d]">
              Max safe liquid capacity at 80%: <strong className="font-mono-num text-[#14181f]">{result.safeFillCapacityGallons} gallons</strong>.
            </p>
          </div>

          <div className="grid grid-cols-2 items-end gap-3">
            <div>
              <label htmlFor="prop-price" className="vp-label">
                Propane Price ($/gal)
              </label>
              <input
                id="prop-price"
                type="number"
                step={0.05}
                min={1.2}
                max={7.5}
                value={pricePerGal}
                onChange={(e) => setPricePerGal(Number(e.target.value))}
                className="mt-1.5 vp-field px-3 font-mono-num text-sm"
              />
            </div>
            <div>
              <label htmlFor="prop-gauge" className="vp-label">
                Current Tank Gauge (%)
              </label>
              <input
                id="prop-gauge"
                type="number"
                min={0}
                max={75}
                step={5}
                value={currentPct}
                onChange={(e) => setCurrentPct(Number(e.target.value))}
                className="mt-1.5 vp-field px-3 font-mono-num text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 items-end gap-3 border-t border-[#efece4] pt-4">
            <div>
              <label htmlFor="prop-sqft" className="vp-label">
                Heated Home Area (sq ft)
              </label>
              <input
                id="prop-sqft"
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
              <label htmlFor="prop-afue" className="vp-label">
                Furnace Efficiency (AFUE %)
              </label>
              <input
                id="prop-afue"
                type="number"
                min={70}
                max={97}
                value={furnaceAfue}
                onChange={(e) => setFurnaceAfue(Number(e.target.value))}
                className="mt-1.5 vp-field px-3 font-mono-num text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 items-end gap-3">
            <div>
              <label htmlFor="prop-climate" className="vp-label">
                Winter Climate
              </label>
              <select
                id="prop-climate"
                value={climateZone}
                onChange={(e) => setClimateZone(e.target.value as ClimateZone)}
                className="mt-1.5 vp-field px-3 text-sm"
              >
                <option value="mild">Mild</option>
                <option value="moderate">Moderate</option>
                <option value="cold">Cold</option>
                <option value="severe">Severe Northern</option>
              </select>
            </div>
            <div>
              <label htmlFor="prop-cop" className="vp-label">
                Comparison Heat Pump COP
              </label>
              <input
                id="prop-cop"
                type="number"
                step={0.1}
                min={1.8}
                max={4.0}
                value={heatPumpCop}
                onChange={(e) => setHeatPumpCop(Number(e.target.value))}
                className="mt-1.5 vp-field px-3 font-mono-num text-sm"
              />
            </div>
          </div>
        </div>

        <div className="min-w-0 lg:col-span-7 space-y-5">
          <div className="vp-kpi-grid grid-cols-2 lg:grid-cols-4">
            <div className="vp-card p-4">
              <div className="vp-kpi-label">Tank Fill Cost</div>
              <div className="vp-kpi-value text-[#14181f]">
                ${Math.round(result.fillCostUsd).toLocaleString("en-US")}
              </div>
              <div className="vp-kpi-sub">
                {result.gallonsNeeded} gal ({result.effectiveCurrentPct}% → {result.effectiveTargetPct}%)
              </div>
            </div>
            <div className="vp-card p-4">
              <div className="vp-kpi-label">Peak Winter Burn</div>
              <div className="vp-kpi-value text-[#b45309]">
                ${result.peakWinterMonthlyCostUsd}/mo
              </div>
              <div className="vp-kpi-sub">
                ~{result.peakWinterMonthlyGallons} gal/mo · ~{result.daysPerFillPeakWinter}d/fill
              </div>
            </div>
            <div className="vp-card p-4">
              <div className="vp-kpi-label">Delivered $/MMBtu</div>
              <div className="vp-kpi-value text-[#14181f]">
                ${result.deliveredCostPerMmbtuUsd.toFixed(2)}
              </div>
              <div className="vp-kpi-sub">
                Heat pump: ${result.heatPumpCostPerMmbtuUsd.toFixed(2)}
              </div>
            </div>
            <div className="vp-card p-4">
              <div className="vp-kpi-label">vs Heat Pump / Yr</div>
              <div
                className={`vp-kpi-value ${
                  result.annualSavingsWithHeatPumpUsd > 0 ? "text-[#0f766e]" : "text-[#b45309]"
                }`}
              >
                {result.annualSavingsWithHeatPumpUsd > 0
                  ? `Save $${result.annualSavingsWithHeatPumpUsd.toLocaleString("en-US")}`
                  : `Propane -$${Math.abs(result.annualSavingsWithHeatPumpUsd).toLocaleString("en-US")}`}
              </div>
              <div className="vp-kpi-sub">
                Propane: ${result.annualPropaneCostUsd.toLocaleString("en-US")}/yr
              </div>
            </div>
          </div>

          <PropaneTrendChart region={activeRegion} />

          {/* All PADD Regions Reference Table */}
          <div className="vp-card p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-sm font-bold text-[#14181f]">
                Live U.S. EIA Regional Propane Benchmarks ({FEED_METADATA.propane.reportDateLabel})
              </h2>
              <span className="font-mono text-[11px] text-[#0f766e]">91,500 BTU/gal HHV</span>
            </div>
            <div className="mt-3 overflow-x-auto">
              <table className="vp-table">
                <thead>
                  <tr className="border-b border-[#dfd9cc] vp-kpi-label">
                    <th scope="col" className="py-2 pr-3">EIA PADD Region</th>
                    <th scope="col" className="num py-2 pr-3">Latest $/Gal</th>
                    <th scope="col" className="num py-2 pr-3">WoW Delta</th>
                    <th scope="col" className="num py-2">500-Gal Fill<span className="hidden sm:inline"> (20→80%)</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#efece4] font-mono-num">
                  {PROPANE_REGIONS.map((reg) => (
                    <tr key={reg.id} className={reg.id === regionId ? "bg-[#fffbeb]" : ""}>
                      <td className="py-2.5 pr-3 font-sans font-medium text-[#14181f] !whitespace-normal">
                        {reg.label}
                        {reg.isEstimate && (
                          <span className="ml-1.5 inline-block rounded border border-[#dfd9cc] bg-[#f7f5f0] px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase text-[#646e7d]">
                            Est.
                          </span>
                        )}
                      </td>
                      <td className="num py-2.5 pr-3 font-bold">${reg.latestUsdGal.toFixed(3)}</td>
                      <td
                        className={`num py-2.5 pr-3 ${
                          reg.isEstimate
                            ? "text-[#646e7d]"
                            : reg.weekOverWeekChangeUsd > 0
                              ? "text-[#b91c1c]"
                              : reg.weekOverWeekChangeUsd < 0
                                ? "text-[#0f766e]"
                                : "text-[#646e7d]"
                        }`}
                      >
                        {reg.isEstimate
                          ? "— (est.)"
                          : `${reg.weekOverWeekChangeUsd >= 0 ? "+" : ""}${reg.weekOverWeekChangeUsd.toFixed(3)}`}
                      </td>
                      <td className="num py-2.5">${Math.round(reg.latestUsdGal * 300).toLocaleString("en-US")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-2.5 text-[11px] text-[#646e7d]">
              EIA weekly SHOPP surveys PADD 1–4 heating states; West Coast (PADD 5) values are regional baseline estimates.
            </p>
          </div>
        </div>
      </div>

      <LocalInstallerFinder
        key={stateCode}
        trade="propane"
        defaultStateCode={stateCode}
        projectContext={`${tankSize}-gallon residential propane tank refill (~${result.gallonsNeeded} gal) in ${activeState.name}`}
      />
    </div>
  );
}
