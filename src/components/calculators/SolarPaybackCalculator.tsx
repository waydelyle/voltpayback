"use client";

import { AlertTriangle, Check, Copy, Info, Printer, Share2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { SolarCashFlowChart } from "@/components/charts/SolarCashFlowChart";
import { LocalInstallerFinder } from "@/components/LocalInstallerFinder";
import { SolarQuoteAuditWidget } from "@/components/SolarQuoteAuditWidget";
import { ALL_STATES, FEED_METADATA, getStateBenchmark } from "@/lib/energy/benchmarks";
import {
  buildDefaultSolarInput,
  calculateSolarPayback,
  parseSolarInputFromParams,
  ROOF_FACTORS,
  serializeSolarInputToParams,
  type FinancingMode,
  type RoofCondition,
  type SolarPaybackInput,
} from "@/lib/energy/solar-payback";

export function SolarPaybackCalculator() {
  const [input, setInput] = useState<SolarPaybackInput>(() => buildDefaultSolarInput("CA"));
  const [copied, setCopied] = useState(false);

  // Hydrate shareable URL query state asynchronously after hydration to preserve SSR parity
  useEffect(() => {
    const syncFromUrl = () => {
      const params = new URLSearchParams(window.location.search);
      if (params.has("st") || params.has("bill") || params.has("kwh")) {
        setInput(parseSolarInputFromParams(params));
      }
    };
    const timer = window.setTimeout(syncFromUrl, 0);
    window.addEventListener("popstate", syncFromUrl);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("popstate", syncFromUrl);
    };
  }, []);

  const result = useMemo(() => calculateSolarPayback(input), [input]);

  function handleStateChange(newCode: string) {
    const st = getStateBenchmark(newCode);
    setInput((prev) => ({
      ...prev,
      stateCode: st.code,
      cashPricePerWatt: st.benchmarkCashPricePerWatt,
      utilityRateCentsKwh: st.electricityCentsKwh,
      pairedWithBatterySelfConsumption: st.exportCreditRatio < 0.5,
    }));
  }

  async function handleCopyShareUrl() {
    const params = serializeSolarInputToParams(input);
    const url = `${window.location.origin}/?${params.toString()}`;
    window.history.replaceState(null, "", `/?${params.toString()}`);
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2400);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div>
      {/* Print-only Architectural Audit Sheet Header */}
      <div className="hidden print-only mb-6 border-b-2 border-[#14181f] pb-4">
        <div className="flex items-baseline justify-between">
          <div>
            <div className="font-display text-2xl font-bold">VoltPayback — Solar Proposal Audit Sheet</div>
            <div className="text-xs text-[#47505e]">
              https://voltpayback.com · EIA Electricity ({FEED_METADATA.electricity.periodLabel}) · NREL PVWatts Model
            </div>
          </div>
          <div className="font-mono text-xs text-[#47505e]">
            State: {result.state.name} ({result.state.code})
          </div>
        </div>
      </div>

      {/* Main Studio Workspace */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Controls Column */}
        <div className="no-print lg:col-span-5 space-y-5 rounded-xl border border-[#dfd9cc] bg-white p-5 sm:p-6">
          <div className="flex items-center justify-between border-b border-[#efece4] pb-3">
            <h2 className="font-display text-base font-bold text-[#14181f]">1. Location &amp; Load Profile</h2>
            <span className="font-mono text-[11px] uppercase text-[#0f766e]">50 States + DC</span>
          </div>

          <div>
            <label htmlFor="solar-state" className="block text-xs font-semibold uppercase tracking-wider text-[#47505e]">
              State (Live EIA Rate &amp; NREL Sun Hours)
            </label>
            <select
              id="solar-state"
              value={input.stateCode}
              onChange={(e) => handleStateChange(e.target.value)}
              className="mt-1.5 min-h-[44px] w-full rounded-lg border border-[#dfd9cc] bg-[#f7f5f0] px-3 text-sm font-medium text-[#14181f]"
            >
              {ALL_STATES.map((s) => (
                <option key={s.code} value={s.code}>
                  {s.name} ({s.code}) — {s.electricityCentsKwh}¢/kWh · {s.peakSunHours} PSH
                </option>
              ))}
            </select>
            <p className="mt-1.5 text-xs text-[#47505e]">
              <span className="font-semibold text-[#14181f]">Net Metering:</span> {result.state.netMeteringNote}
            </p>
          </div>

          {/* Bill vs kWh Toggle */}
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#47505e]">
                Household Electricity Usage
              </span>
              <div className="inline-flex rounded-lg border border-[#dfd9cc] bg-[#f7f5f0] p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setInput((p) => ({ ...p, usageMode: "monthly-bill" }))}
                  className={`min-h-[36px] rounded-md px-2.5 font-semibold ${
                    input.usageMode === "monthly-bill" ? "bg-[#14181f] text-white" : "text-[#47505e]"
                  }`}
                >
                  $/Month
                </button>
                <button
                  type="button"
                  onClick={() => setInput((p) => ({ ...p, usageMode: "annual-kwh" }))}
                  className={`min-h-[36px] rounded-md px-2.5 font-semibold ${
                    input.usageMode === "annual-kwh" ? "bg-[#14181f] text-white" : "text-[#47505e]"
                  }`}
                >
                  kWh/Year
                </button>
              </div>
            </div>

            {input.usageMode === "monthly-bill" ? (
              <div className="mt-2">
                <div className="flex justify-between text-xs font-mono">
                  <span>Average Monthly Electric Bill</span>
                  <span className="font-bold text-[#14181f]">${input.monthlyElectricBillUsd}/mo</span>
                </div>
                <input
                  aria-label="Average Monthly Electric Bill"
                  type="range"
                  min={60}
                  max={800}
                  step={10}
                  value={input.monthlyElectricBillUsd}
                  onChange={(e) => setInput((p) => ({ ...p, monthlyElectricBillUsd: Number(e.target.value) }))}
                  className="mt-1.5 w-full accent-[#d97706]"
                />
              </div>
            ) : (
              <div className="mt-2">
                <label htmlFor="annual-kwh" className="sr-only">Annual Electricity Usage kWh</label>
                <input
                  id="annual-kwh"
                  type="number"
                  min={1500}
                  max={60000}
                  step={250}
                  value={input.annualKwhOverride}
                  onChange={(e) => setInput((p) => ({ ...p, annualKwhOverride: Number(e.target.value) }))}
                  className="min-h-[44px] w-full rounded-lg border border-[#dfd9cc] bg-[#f7f5f0] px-3 font-mono-num text-sm"
                />
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="utility-rate" className="block text-xs font-semibold uppercase tracking-wider text-[#47505e]">
                Utility Rate (¢/kWh)
              </label>
              <input
                id="utility-rate"
                type="number"
                step={0.1}
                min={6}
                max={75}
                value={input.utilityRateCentsKwh}
                onChange={(e) => setInput((p) => ({ ...p, utilityRateCentsKwh: Number(e.target.value) }))}
                className="mt-1.5 min-h-[44px] w-full rounded-lg border border-[#dfd9cc] bg-[#f7f5f0] px-3 font-mono-num text-sm"
              />
            </div>
            <div>
              <label htmlFor="cash-ppw" className="block text-xs font-semibold uppercase tracking-wider text-[#47505e]">
                Cash Quote ($/W DC)
              </label>
              <input
                id="cash-ppw"
                type="number"
                step={0.05}
                min={1.8}
                max={6.5}
                value={input.cashPricePerWatt}
                onChange={(e) => setInput((p) => ({ ...p, cashPricePerWatt: Number(e.target.value) }))}
                className="mt-1.5 min-h-[44px] w-full rounded-lg border border-[#dfd9cc] bg-[#f7f5f0] px-3 font-mono-num text-sm"
              />
            </div>
          </div>

          <div>
            <label htmlFor="roof-cond" className="block text-xs font-semibold uppercase tracking-wider text-[#47505e]">
              Roof Orientation &amp; Shading
            </label>
            <select
              id="roof-cond"
              value={input.roofCondition}
              onChange={(e) => setInput((p) => ({ ...p, roofCondition: e.target.value as RoofCondition }))}
              className="mt-1.5 min-h-[44px] w-full rounded-lg border border-[#dfd9cc] bg-[#f7f5f0] px-3 text-sm"
            >
              {Object.entries(ROOF_FACTORS).map(([key, item]) => (
                <option key={key} value={key}>
                  {item.label} ({Math.round(item.multiplier * 100)}%)
                </option>
              ))}
            </select>
          </div>

          <div>
            <div className="flex justify-between text-xs font-mono">
              <span className="uppercase tracking-wider text-[#47505e] font-sans font-semibold">Utility Rate Inflation</span>
              <span className="font-bold text-[#14181f]">{input.utilityInflationPct.toFixed(1)}%/yr</span>
            </div>
            <input
              aria-label="Utility Rate Inflation Percent"
              type="range"
              min={2}
              max={6}
              step={0.5}
              value={input.utilityInflationPct}
              onChange={(e) => setInput((p) => ({ ...p, utilityInflationPct: Number(e.target.value) }))}
              className="mt-1.5 w-full accent-[#d97706]"
            />
          </div>

          {/* Financing & Dealer-Fee Trap */}
          <div className="border-t border-[#efece4] pt-4">
            <span className="block text-xs font-semibold uppercase tracking-wider text-[#47505e]">
              2. Payment Structure &amp; Dealer-Fee Trap Detector
            </span>
            <div className="mt-2 grid grid-cols-3 gap-2">
              {(
                [
                  { id: "cash", label: "Cash" },
                  { id: "solar-loan", label: "Solar Loan" },
                  { id: "tpo-lease", label: "Lease / PPA" },
                ] as Array<{ id: FinancingMode; label: string }>
              ).map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => setInput((p) => ({ ...p, financingMode: mode.id }))}
                  className={`min-h-[44px] rounded-lg border text-xs font-semibold transition-colors ${
                    input.financingMode === mode.id
                      ? "border-[#14181f] bg-[#14181f] text-white"
                      : "border-[#dfd9cc] bg-[#f7f5f0] text-[#3e4652] hover:border-[#d97706]"
                  }`}
                >
                  {mode.label}
                </button>
              ))}
            </div>

            {input.financingMode === "solar-loan" && (
              <div className="mt-3 space-y-3 rounded-lg border border-[#fde68a] bg-[#fffbeb] p-3.5">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="loan-apr" className="block text-[11px] font-semibold uppercase text-[#78350f]">
                      Loan APR (%)
                    </label>
                    <input
                      id="loan-apr"
                      type="number"
                      step={0.25}
                      min={0.99}
                      max={15}
                      value={input.loanAprPct}
                      onChange={(e) => setInput((p) => ({ ...p, loanAprPct: Number(e.target.value) }))}
                      className="mt-1 min-h-[44px] w-full rounded-md border border-[#fcd34d] bg-white px-2.5 font-mono-num text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="loan-term" className="block text-[11px] font-semibold uppercase text-[#78350f]">
                      Term (Years)
                    </label>
                    <select
                      id="loan-term"
                      value={input.loanTermYears}
                      onChange={(e) => setInput((p) => ({ ...p, loanTermYears: Number(e.target.value) }))}
                      className="mt-1 min-h-[44px] w-full rounded-md border border-[#fcd34d] bg-white px-2.5 font-mono-num text-sm"
                    >
                      {[10, 12, 15, 20, 25].map((yr) => (
                        <option key={yr} value={yr}>{yr} years</option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <div className="flex justify-between text-xs font-mono text-[#78350f]">
                    <span>Hidden Dealer Fee Markup</span>
                    <span className="font-bold">{input.dealerFeePct}% (+${result.dealerFeeTrapUsd.toLocaleString("en-US")})</span>
                  </div>
                  <input
                    aria-label="Solar Loan Dealer Fee Percent"
                    type="range"
                    min={0}
                    max={35}
                    step={1}
                    value={input.dealerFeePct}
                    onChange={(e) => setInput((p) => ({ ...p, dealerFeePct: Number(e.target.value) }))}
                    className="mt-1 w-full accent-[#b91c1c]"
                  />
                </div>
              </div>
            )}

            {input.financingMode === "tpo-lease" && (
              <div className="mt-3 grid grid-cols-2 gap-3 rounded-lg border border-[#dfd9cc] bg-[#f7f5f0] p-3">
                <div>
                  <label htmlFor="tpo-disc" className="block text-[11px] font-semibold uppercase text-[#47505e]">
                    Yr-1 Utility Discount (%)
                  </label>
                  <input
                    id="tpo-disc"
                    type="number"
                    min={5}
                    max={35}
                    value={input.tpoInitialDiscountPct}
                    onChange={(e) => setInput((p) => ({ ...p, tpoInitialDiscountPct: Number(e.target.value) }))}
                    className="mt-1 min-h-[44px] w-full rounded-md border border-[#dfd9cc] bg-white px-2.5 font-mono-num text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="tpo-esc" className="block text-[11px] font-semibold uppercase text-[#47505e]">
                    Annual Escalator (%)
                  </label>
                  <input
                    id="tpo-esc"
                    type="number"
                    step={0.1}
                    min={0}
                    max={5}
                    value={input.tpoMonthlyEscalatorPct}
                    onChange={(e) => setInput((p) => ({ ...p, tpoMonthlyEscalatorPct: Number(e.target.value) }))}
                    className="mt-1 min-h-[44px] w-full rounded-md border border-[#dfd9cc] bg-white px-2.5 font-mono-num text-sm"
                  />
                </div>
              </div>
            )}
          </div>

          {/* 2026 Incentives & Self-Consumption */}
          <div className="border-t border-[#efece4] pt-4 space-y-3">
            <div>
              <label htmlFor="extra-rebate" className="block text-xs font-semibold uppercase tracking-wider text-[#47505e]">
                Additional Utility / Local Rebate ($)
              </label>
              <input
                id="extra-rebate"
                type="number"
                min={0}
                max={30000}
                step={250}
                value={input.extraStateUtilityRebateUsd}
                onChange={(e) => setInput((p) => ({ ...p, extraStateUtilityRebateUsd: Number(e.target.value) }))}
                className="mt-1.5 min-h-[44px] w-full rounded-lg border border-[#dfd9cc] bg-[#f7f5f0] px-3 font-mono-num text-sm"
              />
            </div>

            {result.state.exportCreditRatio < 0.99 && (
              <label className="flex min-h-[44px] cursor-pointer items-start gap-2.5 rounded-lg border border-[#dfd9cc] bg-[#f7f5f0] p-3 text-xs text-[#2c333d]">
                <input
                  type="checkbox"
                  checked={input.pairedWithBatterySelfConsumption}
                  onChange={(e) =>
                    setInput((p) => ({ ...p, pairedWithBatterySelfConsumption: e.target.checked }))
                  }
                  className="mt-0.5 h-4 w-4 accent-[#0f766e]"
                />
                <span>
                  <strong className="text-[#14181f]">Battery Load-Shifting (78% self-consumption)</strong>
                  <span className="block text-[#646e7d]">
                    Raises effective blended value in {result.state.code} net-billing from{" "}
                    {Math.round(result.state.exportCreditRatio * 100)}% export credit to{" "}
                    {result.effectiveBlendedRateCents}¢/kWh.
                  </span>
                </span>
              </label>
            )}

            <label className="flex min-h-[44px] cursor-pointer items-start gap-2.5 rounded-lg border border-[#dfd9cc] bg-[#f7f5f0] p-3 text-xs text-[#2c333d]">
              <input
                type="checkbox"
                checked={input.includeLegacy25dCredit}
                onChange={(e) => setInput((p) => ({ ...p, includeLegacy25dCredit: e.target.checked }))}
                className="mt-0.5 h-4 w-4 accent-[#d97706]"
              />
              <span>
                <strong className="text-[#14181f]">Compare Legacy 2025 30% Federal 25D Credit</strong>
                <span className="block text-[#646e7d]">
                  Off by default: homeowner-owned Section 25D expired Dec 31, 2025 (P.L. 119-21 / IRS
                  FS-2025-05). Only check for 2025-installed carryforward comparison.
                </span>
              </span>
            </label>
          </div>
        </div>

        {/* Telemetry Results Column */}
        <div className="lg:col-span-7 space-y-5">
          {/* Action Bar */}
          <div className="no-print flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#dfd9cc] bg-[#14181f] px-4 py-3 text-white">
            <div className="flex items-center gap-2 text-xs font-mono">
              <span className="h-2 w-2 rounded-full bg-[#10b981]" />
              <span>
                {result.state.name}: {input.utilityRateCentsKwh}¢/kWh · {result.state.peakSunHours} PSH ·{" "}
                {result.state.netMeteringTier.toUpperCase()}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopyShareUrl}
                className="min-h-[44px] inline-flex items-center gap-1.5 rounded-lg border border-[#374151] bg-[#1f2633] px-3 py-1.5 text-xs font-semibold text-white hover:border-[#f59e0b]"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-[#10b981]" /> : <Share2 className="h-3.5 w-3.5 text-[#f59e0b]" />}
                {copied ? "Link Copied" : "Share URL"}
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="min-h-[44px] inline-flex items-center gap-1.5 rounded-lg bg-[#d97706] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#b45309]"
              >
                <Printer className="h-3.5 w-3.5" />
                Print / PDF Audit
              </button>
            </div>
          </div>

          {/* Primary KPI Telemetry Grid */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-[#dfd9cc] bg-white p-4">
              <div className="font-mono text-[11px] uppercase tracking-wider text-[#646e7d]">System Size</div>
              <div className="mt-1 font-mono-num text-2xl font-bold text-[#14181f]">
                {result.recommendedSystemKw} kW
              </div>
              <div className="mt-0.5 text-xs text-[#646e7d]">
                {result.panelCount} × 410W · {result.targetOffsetPct}% offset
              </div>
            </div>

            <div className="rounded-xl border border-[#dfd9cc] bg-white p-4">
              <div className="font-mono text-[11px] uppercase tracking-wider text-[#646e7d]">
                {input.financingMode === "solar-loan"
                  ? "Financed Principal"
                  : input.financingMode === "tpo-lease"
                    ? "Est. Yr-1 Lease"
                    : "Net Cash Cost"}
              </div>
              <div className="mt-1 font-mono-num text-2xl font-bold text-[#14181f]">
                {input.financingMode === "tpo-lease"
                  ? `$${result.monthlyLoanOrLeasePaymentUsd}/mo`
                  : input.financingMode === "solar-loan"
                    ? `$${(result.financedPrincipalUsd - result.totalUpfrontIncentivesUsd).toLocaleString("en-US")}`
                    : `$${result.netCashCostUsd.toLocaleString("en-US")}`}
              </div>
              <div className="mt-0.5 text-xs text-[#646e7d]">
                {input.financingMode === "solar-loan"
                  ? `$${result.monthlyLoanOrLeasePaymentUsd}/mo · $${result.effectiveFinancedPricePerWatt}/W`
                  : input.financingMode === "tpo-lease"
                    ? "$0 upfront (48E TPO)"
                    : `Gross $${result.grossCashCostUsd.toLocaleString("en-US")}`}
              </div>
            </div>

            <div className="rounded-xl border border-[#dfd9cc] bg-white p-4">
              <div className="font-mono text-[11px] uppercase tracking-wider text-[#646e7d]">Payback Period</div>
              <div className="mt-1 font-mono-num text-2xl font-bold text-[#b45309]">
                {result.paybackYears === null
                  ? "> 25 yrs"
                  : result.paybackYears === 0
                    ? "Month 1"
                    : `${result.paybackYears.toFixed(1)} yrs`}
              </div>
              <div className="mt-0.5 text-xs text-[#646e7d]">
                Solar LCOE: {result.solarLcoeCentsKwh}¢/kWh
              </div>
            </div>

            <div className="rounded-xl border border-[#dfd9cc] bg-white p-4">
              <div className="font-mono text-[11px] uppercase tracking-wider text-[#646e7d]">25-Yr Net Savings</div>
              <div
                className={`mt-1 font-mono-num text-2xl font-bold ${
                  result.netSavings25YrUsd >= 0 ? "text-[#0f766e]" : "text-[#b91c1c]"
                }`}
              >
                {result.netSavings25YrUsd >= 0 ? "+" : "-"}$
                {Math.abs(result.netSavings25YrUsd).toLocaleString("en-US")}
              </div>
              <div className="mt-0.5 text-xs text-[#646e7d]">
                vs ${result.utilityCostWithoutSolar25YrUsd.toLocaleString("en-US")} utility bill
              </div>
            </div>
          </div>

          {/* Dealer Fee Trap Warning */}
          {result.dealerFeeWarning && (
            <div className="rounded-xl border border-[#fecaca] bg-[#fef2f2] p-4 text-sm text-[#991b1b] print-break-inside-avoid">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#b91c1c]" />
                <div>
                  <div className="font-bold">Solar Loan Dealer-Fee Warning</div>
                  <p className="mt-1 text-xs leading-relaxed text-[#7f1d1d]">{result.dealerFeeWarning}</p>
                </div>
              </div>
            </div>
          )}

          {/* Interactive SVG 25-Year Cumulative Cash-Flow Chart */}
          <SolarCashFlowChart
            schedule={result.schedule}
            paybackYears={result.paybackYears}
            initialOutlayUsd={input.financingMode === "cash" ? result.netCashCostUsd : 0}
          />

          {/* 2026 State Incentives & Telemetry Ledger */}
          <div className="grid gap-4 sm:grid-cols-2 print-break-inside-avoid">
            <div className="rounded-xl border border-[#dfd9cc] bg-white p-4">
              <div className="flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-wider text-[#0f766e]">
                <Info className="h-3.5 w-3.5" />
                {result.state.name} 2026 Incentives &amp; SRECs
              </div>
              <p className="mt-2 text-xs leading-relaxed text-[#3e4652]">{result.state.incentiveSummary}</p>
              <dl className="mt-3 space-y-1 border-t border-[#efece4] pt-2.5 text-xs">
                <div className="flex justify-between">
                  <dt className="text-[#646e7d]">State Solar Tax Credit</dt>
                  <dd className="font-mono-num font-semibold text-[#14181f]">
                    ${result.stateTaxCreditUsd.toLocaleString("en-US")}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[#646e7d]">Est. Yr-1 SREC Income</dt>
                  <dd className="font-mono-num font-semibold text-[#14181f]">
                    ${(result.schedule[0]?.srecRevenueUsd ?? 0).toLocaleString("en-US")}/yr
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[#646e7d]">Federal 25D Credit (2026)</dt>
                  <dd className="font-mono-num font-semibold text-[#14181f]">
                    ${result.legacyFederalCreditUsd.toLocaleString("en-US")}
                  </dd>
                </div>
              </dl>
            </div>

            <div className="rounded-xl border border-[#dfd9cc] bg-white p-4">
              <div className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#14181f]">
                Year-1 Production &amp; Rate Telemetry
              </div>
              <dl className="mt-2.5 space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <dt className="text-[#646e7d]">Est. Annual Household Load</dt>
                  <dd className="font-mono-num font-semibold text-[#14181f]">
                    {result.annualUsageKwh.toLocaleString("en-US")} kWh/yr
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[#646e7d]">Year-1 NREL AC Output</dt>
                  <dd className="font-mono-num font-semibold text-[#14181f]">
                    {result.year1ProductionKwh.toLocaleString("en-US")} kWh/yr
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[#646e7d]">Effective Blended Offset Value</dt>
                  <dd className="font-mono-num font-semibold text-[#0f766e]">
                    {result.effectiveBlendedRateCents}¢/kWh
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[#646e7d]">Year-1 Net Cash Flow</dt>
                  <dd className="font-mono-num font-semibold text-[#14181f]">
                    {result.year1SavingsUsd >= 0 ? "+" : "-"}$
                    {Math.abs(result.year1SavingsUsd).toLocaleString("en-US")}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[#646e7d]">Total 25-Yr Financing Paid</dt>
                  <dd className="font-mono-num font-semibold text-[#14181f]">
                    ${result.totalFinancingCost25YrUsd.toLocaleString("en-US")}
                  </dd>
                </div>
              </dl>
            </div>
          </div>

          {/* Compact Milestone Ledger (Visible on Screen & Print!) */}
          <div className="rounded-xl border border-[#dfd9cc] bg-white p-4 print-break-inside-avoid">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-bold text-[#14181f]">
                25-Year Cash-Flow Milestone Ledger
              </h3>
              <button
                type="button"
                onClick={handleCopyShareUrl}
                className="no-print inline-flex items-center gap-1 text-xs font-mono text-[#b45309] hover:underline"
              >
                <Copy className="h-3.5 w-3.5" />
                {copied ? "Copied share URL" : "Copy scenario URL"}
              </button>
            </div>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#dfd9cc] font-mono text-[11px] uppercase text-[#646e7d]">
                    <th className="py-2 pr-3">Year</th>
                    <th className="py-2 pr-3">Output</th>
                    <th className="py-2 pr-3">Utility Rate</th>
                    <th className="py-2 pr-3">Avoided + SREC</th>
                    <th className="py-2 pr-3">Payment / Res.</th>
                    <th className="py-2 text-right">Cumulative Net</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#efece4] font-mono-num">
                  {[1, 5, 10, 13, 15, 20, 25].map((yr) => {
                    const row = result.schedule[yr - 1];
                    if (!row) return null;
                    return (
                      <tr key={yr}>
                        <td className="py-2 pr-3 font-semibold">Year {yr}</td>
                        <td className="py-2 pr-3">{row.productionKwh.toLocaleString("en-US")} kWh</td>
                        <td className="py-2 pr-3">{row.utilityRateCents.toFixed(1)}¢</td>
                        <td className="py-2 pr-3 text-[#0f766e]">
                          +${(row.avoidedUtilityUsd + row.srecRevenueUsd).toLocaleString("en-US")}
                        </td>
                        <td className="py-2 pr-3 text-[#646e7d]">
                          -${(row.financingOutflowUsd + row.maintenanceReserveUsd).toLocaleString("en-US")}
                        </td>
                        <td
                          className={`py-2 text-right font-bold ${
                            row.cumulativeCashFlowUsd >= 0 ? "text-[#0f766e]" : "text-[#b45309]"
                          }`}
                        >
                          {row.cumulativeCashFlowUsd >= 0 ? "+" : "-"}$
                          {Math.abs(row.cumulativeCashFlowUsd).toLocaleString("en-US")}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>

      {/* Inline Forensic AI Solar Quote Audit */}
      <SolarQuoteAuditWidget defaultStateCode={input.stateCode} />

      {/* Direct Local NABCEP Solar Installer Finder */}
      <LocalInstallerFinder
        trade="solar"
        defaultStateCode={input.stateCode}
        projectContext={`${result.recommendedSystemKw} kW residential solar system in ${result.state.name}, estimated $${result.grossCashCostUsd.toLocaleString("en-US")} cash benchmark`}
      />
    </div>
  );
}
