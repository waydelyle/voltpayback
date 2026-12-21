"use client";

import { ArrowRight } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { EvChargerComparisonChart } from "@/components/charts/EvChargerComparisonChart";
import { LocalInstallerFinder } from "@/components/LocalInstallerFinder";
import { ProvenanceChip } from "@/components/ProvenanceChip";
import { clearVpJob, handoffHref, readVpJob, saveHomeState } from "@/lib/job";
import { rangeStyle } from "@/components/ui/range";
import { ALL_STATES, getStateBenchmark } from "@/lib/energy/benchmarks";
import {
  calculateEvChargerCost,
  CIRCUIT_TIERS,
  type ChargerCircuitTier,
  type HardwareTier,
  type PanelUpgradeOption,
} from "@/lib/energy/ev-charger";

export function EvChargerCalculator() {
  const [stateCode, setStateCode] = useState("TX");
  const [elecRate, setElecRate] = useState(() => getStateBenchmark("TX").electricityCentsKwh);
  const [touDiscount, setTouDiscount] = useState(15);
  const [circuitTier, setCircuitTier] = useState<ChargerCircuitTier>("60a-48a");
  const [wireRunFeet, setWireRunFeet] = useState(35);
  const [needsTrenching, setNeedsTrenching] = useState(false);
  const [trenchFeet, setTrenchFeet] = useState(25);
  const [panelUpgrade, setPanelUpgrade] = useState<PanelUpgradeOption>("none");
  const [hardwareTier, setHardwareTier] = useState<HardwareTier>("mid");
  const [utilityRebate, setUtilityRebate] = useState(250);
  const [annualMiles, setAnnualMiles] = useState(12_000);
  const [evEff, setEvEff] = useState(3.4);
  const [gasMpg, setGasMpg] = useState(28);
  const [gasPrice, setGasPrice] = useState(3.45);
  const [profileNotice, setProfileNotice] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const job = readVpJob();
      const savedCode = job?.homeProfile?.stateCode;
      if (savedCode && savedCode !== "TX") {
        const st = getStateBenchmark(savedCode);
        setStateCode(st.code);
        setElecRate(st.electricityCentsKwh);
        setProfileNotice(`Using ${st.name} (${st.code}) EIA rate from your saved home profile.`);
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  function handleState(code: string) {
    const st = getStateBenchmark(code);
    setStateCode(st.code);
    setElecRate(st.electricityCentsKwh);
    setProfileNotice(null);
    saveHomeState(st.code, "ev");
  }

  function handleResetProfile() {
    clearVpJob();
    const st = getStateBenchmark("TX");
    setStateCode(st.code);
    setElecRate(st.electricityCentsKwh);
    setProfileNotice(null);
  }

  const result = useMemo(
    () =>
      calculateEvChargerCost({
        stateCode,
        electricityCentsKwh: elecRate,
        touOffPeakDiscountPct: touDiscount,
        circuitTier,
        wireRunFeet,
        needsTrenching,
        trenchFeet,
        panelUpgrade,
        hardwareTier,
        utilityRebateUsd: utilityRebate,
        annualMiles,
        evEfficiencyMiPerKwh: evEff,
        gasMpg,
        gasPricePerGalUsd: gasPrice,
      }),
    [stateCode, elecRate, touDiscount, circuitTier, wireRunFeet, needsTrenching, trenchFeet, panelUpgrade, hardwareTier, utilityRebate, annualMiles, evEff, gasMpg, gasPrice],
  );

  return (
    <div>
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="min-w-0 space-y-5 vp-card p-5 sm:p-6 lg:col-span-5 lg:self-start">
          {profileNotice && (
            <ProvenanceChip
              message={profileNotice}
              actionLabel="Reset to TX"
              onAction={handleResetProfile}
              onDismiss={() => setProfileNotice(null)}
            />
          )}
          <div>
            <label htmlFor="ev-state" className="vp-label">
              State (Live EIA Electricity Rate)
            </label>
            <select
              id="ev-state"
              value={stateCode}
              onChange={(e) => handleState(e.target.value)}
              className="mt-1.5 vp-field px-3 text-sm"
            >
              {ALL_STATES.map((s) => (
                <option key={s.code} value={s.code}>
                  {s.name} ({s.code}) — {s.electricityCentsKwh}¢/kWh
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="ev-circuit" className="vp-label">
              240V Circuit &amp; Amperage (NEC 625.41 80% Rule)
            </label>
            <select
              id="ev-circuit"
              value={circuitTier}
              onChange={(e) => setCircuitTier(e.target.value as ChargerCircuitTier)}
              className="mt-1.5 vp-field px-3 text-sm"
            >
              {Object.entries(CIRCUIT_TIERS).map(([id, tier]) => (
                <option key={id} value={id}>
                  {tier.label}
                </option>
              ))}
            </select>
            <p className="mt-1 text-xs text-[#646e7d]">{CIRCUIT_TIERS[circuitTier].connectionNote}</p>
          </div>

          <div>
            <div className="flex items-baseline justify-between gap-3">
              <span className="vp-label">Copper Wire Run Distance</span>
              <span className="shrink-0 font-mono-num text-sm font-bold text-[#14181f]">{wireRunFeet} ft</span>
            </div>
            <input
              aria-label="Wire Run Feet"
              type="range"
              min={10}
              max={150}
              step={5}
              value={wireRunFeet}
              onChange={(e) => setWireRunFeet(Number(e.target.value))}
              style={rangeStyle(wireRunFeet, 10, 150)}
            />
          </div>

          <div className="grid grid-cols-2 items-end gap-3">
            <div>
              <label htmlFor="ev-panel" className="vp-label">
                Panel Capacity Work
              </label>
              <select
                id="ev-panel"
                value={panelUpgrade}
                onChange={(e) => setPanelUpgrade(e.target.value as PanelUpgradeOption)}
                className="mt-1.5 vp-field px-2.5 text-xs"
              >
                <option value="none">Panel has space ($0)</option>
                <option value="load-management">Smart EVEMS (+$950)</option>
                <option value="200a-upgrade">200A Panel Upgrade (+$3,200)</option>
              </select>
            </div>
            <div>
              <label htmlFor="ev-hw" className="vp-label">
                EVSE Hardware Tier
              </label>
              <select
                id="ev-hw"
                value={hardwareTier}
                onChange={(e) => setHardwareTier(e.target.value as HardwareTier)}
                className="mt-1.5 vp-field px-2.5 text-xs"
              >
                <option value="budget">Basic UL-Listed ($450)</option>
                <option value="mid">Smart Wi-Fi EVSE ($650)</option>
                <option value="premium">Dual/Bi-Directional ($850)</option>
              </select>
            </div>
          </div>

          <div className="flex min-h-[44px] items-center justify-between gap-2 rounded-lg border border-[#dfd9cc] bg-[#f7f5f0] px-3 py-2 text-xs">
            <label className="flex min-h-[36px] flex-1 cursor-pointer items-center gap-2 font-medium text-[#14181f]">
              <input
                type="checkbox"
                checked={needsTrenching}
                onChange={(e) => setNeedsTrenching(e.target.checked)}
                className="h-4 w-4 accent-[#d97706]"
              />
              Detached Garage Trenching / PVC Conduit
            </label>
            {needsTrenching && (
              <input
                aria-label="Trench length feet"
                type="number"
                min={5}
                max={120}
                value={trenchFeet}
                onChange={(e) => setTrenchFeet(Number(e.target.value))}
                className="vp-field w-24 shrink-0 bg-white px-2.5 font-mono-num text-sm"
              />
            )}
          </div>

          <div className="grid grid-cols-2 items-end gap-3 border-t border-[#efece4] pt-4">
            <div>
              <label htmlFor="ev-miles" className="vp-label">
                Annual Miles Driven
              </label>
              <input
                id="ev-miles"
                type="number"
                step={500}
                min={2000}
                max={40000}
                value={annualMiles}
                onChange={(e) => setAnnualMiles(Number(e.target.value))}
                className="mt-1.5 vp-field px-3 font-mono-num text-sm"
              />
            </div>
            <div>
              <label htmlFor="ev-rebate" className="vp-label">
                Utility EVSE Rebate ($)
              </label>
              <input
                id="ev-rebate"
                type="number"
                step={50}
                min={0}
                max={2500}
                value={utilityRebate}
                onChange={(e) => setUtilityRebate(Number(e.target.value))}
                className="mt-1.5 vp-field px-3 font-mono-num text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 items-end gap-2">
            <div>
              <label htmlFor="ev-eff" className="vp-label">EV mi/kWh</label>
              <input
                id="ev-eff"
                type="number"
                step={0.1}
                min={2.0}
                max={5.0}
                value={evEff}
                onChange={(e) => setEvEff(Number(e.target.value))}
                className="mt-1 vp-field px-2 font-mono-num text-xs"
              />
            </div>
            <div>
              <label htmlFor="ev-mpg" className="vp-label">Gas MPG</label>
              <input
                id="ev-mpg"
                type="number"
                min={12}
                max={55}
                value={gasMpg}
                onChange={(e) => setGasMpg(Number(e.target.value))}
                className="mt-1 vp-field px-2 font-mono-num text-xs"
              />
            </div>
            <div>
              <label htmlFor="ev-gas" className="vp-label">Gas $/gal</label>
              <input
                id="ev-gas"
                type="number"
                step={0.1}
                min={2.0}
                max={7.5}
                value={gasPrice}
                onChange={(e) => setGasPrice(Number(e.target.value))}
                className="mt-1 vp-field px-2 font-mono-num text-xs"
              />
            </div>
          </div>

          <div>
            <div className="flex items-baseline justify-between gap-3">
              <span className="vp-label">Overnight TOU Off-Peak Discount</span>
              <span className="shrink-0 font-mono-num text-sm font-bold text-[#14181f]">{touDiscount}% ({result.effectiveEvRateCentsKwh}¢/kWh)</span>
            </div>
            <input
              aria-label="TOU Off-Peak Discount"
              type="range"
              min={0}
              max={50}
              step={5}
              value={touDiscount}
              onChange={(e) => setTouDiscount(Number(e.target.value))}
              style={rangeStyle(touDiscount, 0, 50, "#0f766e")}
            />
          </div>
        </div>

        <div className="min-w-0 lg:col-span-7 space-y-5">
          <div className="vp-kpi-grid grid-cols-2 lg:grid-cols-4">
            <div className="vp-card p-4">
              <div className="vp-kpi-label">Net Install Cost</div>
              <div className="vp-kpi-value text-[#14181f]">
                ${result.netInstallCostUsd.toLocaleString("en-US")}
              </div>
              <div className="vp-kpi-sub">Gross ${result.grossInstallCostUsd.toLocaleString("en-US")}</div>
            </div>
            <div className="vp-card p-4">
              <div className="vp-kpi-label">Charging Speed</div>
              <div className="vp-kpi-value text-[#b45309]">
                +{result.milesAddedPerHour} mi/hr
              </div>
              <div className="vp-kpi-sub">{result.powerKw} kW · {result.hoursFor200Miles}h / 200 mi</div>
            </div>
            <div className="vp-card p-4">
              <div className="vp-kpi-label">Cost Per Mile</div>
              <div className="vp-kpi-value text-[#0f766e]">
                {result.evCostPerMileCents}¢/mi
              </div>
              <div className="vp-kpi-sub">vs {result.gasCostPerMileCents}¢/mi gas</div>
            </div>
            <div className="vp-card p-4">
              <div className="vp-kpi-label">Annual Fuel Savings</div>
              <div className="vp-kpi-value text-[#0f766e]">
                ${result.annualFuelSavingsUsd.toLocaleString("en-US")}/yr
              </div>
              <div className="vp-kpi-sub">
                {result.paybackMonths ? `EV fuel savings vs install: ${result.paybackMonths} mos` : "Verify utility rate"}
              </div>
            </div>
          </div>

          <EvChargerComparisonChart result={result} continuousAmps={CIRCUIT_TIERS[circuitTier].continuousAmps} />

          {/* Itemized Estimate */}
          <div className="vp-card p-5">
            <h2 className="font-display text-base font-bold text-[#14181f]">
              Itemized Level 2 Installation Cost Breakdown
            </h2>
            <dl className="mt-4 space-y-2.5 text-sm">
              {[
                { label: "Level 2 EVSE Hardware", val: result.breakdown.hardwareUsd },
                { label: `Copper Conductors & Breaker (${wireRunFeet} ft)`, val: result.breakdown.wireAndBreakerUsd },
                { label: "Licensed Electrician Labor", val: result.breakdown.electricianLaborUsd },
                { label: "Electrical Permit & Inspection", val: result.breakdown.permitAndInspectionUsd },
                { label: "Underground Trenching & Conduit", val: result.breakdown.trenchingUsd },
                { label: "Panel Upgrade / EVEMS Load Manager", val: result.breakdown.panelWorkUsd },
              ].map((row) => (
                <div key={row.label} className="flex justify-between border-b border-[#efece4] pb-2">
                  <dt className="text-[#47505e]">{row.label}</dt>
                  <dd className="font-mono-num font-semibold text-[#14181f]">
                    ${row.val.toLocaleString("en-US")}
                  </dd>
                </div>
              ))}
              <div className="flex justify-between pt-1 text-base font-bold text-[#14181f]">
                <dt>Estimated Net Out-of-Pocket (After Utility Rebate)</dt>
                <dd className="font-mono-num text-[#0f766e]">${result.netInstallCostUsd.toLocaleString("en-US")}</dd>
              </div>
            </dl>
            <p className="mt-3 text-xs text-[#646e7d]">
              Note: Federal Section 30C residential EV charger credits expired June 30, 2026 (P.L. 119-21).
              Check your local electric utility for $250–$1,000 Level 2 charger rebates and off-peak TOU rates.
            </p>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#efece4] pt-3 text-xs">
              <span className="text-[#47505e]">
                Est. annual EV charging load: <strong className="font-mono-num text-[#14181f]">+{result.annualEvKwh.toLocaleString("en-US")} kWh/yr</strong>
              </span>
              <a
                href={handoffHref("/", { st: stateCode, add: result.annualEvKwh }, "ev")}
                className="inline-flex items-center gap-1 font-mono font-semibold text-[#b45309] underline-offset-4 hover:underline"
              >
                <span>Add +{result.annualEvKwh.toLocaleString("en-US")} kWh/yr to Solar Payback</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </a>
            </div>
          </div>
        </div>
      </div>

      <LocalInstallerFinder
        key={stateCode}
        trade="ev-charger"
        defaultStateCode={stateCode}
        projectContext={`Level 2 EV charger (${CIRCUIT_TIERS[circuitTier].label}, ${wireRunFeet} ft run) in ${result.stateName}`}
      />
    </div>
  );
}
