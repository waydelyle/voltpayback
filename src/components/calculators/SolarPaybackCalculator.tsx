"use client";

import { AlertTriangle, Check, Copy, Info, Printer, Share2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { SolarCashFlowChart } from "@/components/charts/SolarCashFlowChart";
import { LocalInstallerFinder } from "@/components/LocalInstallerFinder";
import { SolarQuoteAuditWidget } from "@/components/SolarQuoteAuditWidget";
import { rangeStyle } from "@/components/ui/range";
import { useWebMcpTools } from "@/hooks/useWebMcpTools";
import { solarPaybackWebMcpTools } from "@/lib/webmcp/solar-payback-tool";
import { ALL_STATES, FEED_METADATA, getStateBenchmark } from "@/lib/energy/benchmarks";
import {
  buildDefaultSolarInput,
  calculateSolarPayback,
  DEFAULT_BATTERY_ADDON_USD,
  parseSolarInputFromParams,
  ROOF_FACTORS,
  serializeSolarInputToParams,
  type FinancingMode,
  type RoofCondition,
  type SolarPaybackInput,
} from "@/lib/energy/solar-payback";

export function SolarPaybackCalculator() {
  useWebMcpTools(solarPaybackWebMcpTools);
  const [input, setInput] = useState<SolarPaybackInput>(() => buildDefaultSolarInput("CA"));
  const [copied, setCopied] = useState(false);
  const [printedOn, setPrintedOn] = useState("");

  // Hydrate shareable URL query state asynchronously after hydration to preserve SSR parity
  useEffect(() => {
    const syncFromUrl = () => {
      const params = new URLSearchParams(window.location.search);
      if (params.has("st") || params.has("bill") || params.has("kwh") || params.has("fin")) {
        setInput(parseSolarInputFromParams(params));
      }
    };
    const stampPrintDate = () =>
      setPrintedOn(
        new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" }),
      );
    const timer = window.setTimeout(() => {
      syncFromUrl();
      stampPrintDate();
    }, 0);
    window.addEventListener("popstate", syncFromUrl);
    window.addEventListener("beforeprint", stampPrintDate);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("popstate", syncFromUrl);
      window.removeEventListener("beforeprint", stampPrintDate);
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

  const financingLabel =
    input.financingMode === "solar-loan"
      ? "Solar loan"
      : input.financingMode === "tpo-lease"
        ? "Lease / PPA (TPO)"
        : "Cash purchase";
  const eff = result.effectiveInputs;
  const scenarioRows: Array<{ label: string; value: string }> = [
    {
      label: "Electric usage",
      value:
        input.usageMode === "monthly-bill"
          ? `${Math.round(eff.monthlyElectricBillUsd)}/mo bill`
          : `${eff.annualKwhOverride.toLocaleString("en-US")} kWh/yr`,
    },
    { label: "Utility rate", value: `${eff.utilityRateCentsKwh}¢/kWh` },
    { label: "Rate inflation", value: `${eff.utilityInflationPct.toFixed(1)}%/yr` },
    { label: "Cash quote", value: `${eff.cashPricePerWatt}/W DC` },
    { label: "Roof factor", value: `${Math.round((ROOF_FACTORS[input.roofCondition]?.multiplier ?? 1) * 100)}%` },
    { label: "Peak sun hours", value: `${result.state.peakSunHours} PSH` },
    { label: "Financing", value: financingLabel },
    ...(input.financingMode === "solar-loan"
      ? [
          { label: "Loan terms", value: `${eff.loanAprPct}% APR · ${eff.loanTermYears} yr` },
          {
            label: "Dealer fee",
            value: `${eff.dealerFeePct}% (+${result.dealerFeeTrapUsd.toLocaleString("en-US")})`,
          },
        ]
      : input.financingMode === "tpo-lease"
        ? [
            { label: "Yr-1 discount", value: `${eff.tpoInitialDiscountPct}%` },
            { label: "Escalator", value: `${eff.tpoAnnualEscalatorPct}%/yr` },
          ]
        : []),
    { label: "Extra rebate", value: `${eff.extraStateUtilityRebateUsd.toLocaleString("en-US")}` },
    {
      label: "Battery load-shift",
      value: input.pairedWithBatterySelfConsumption
        ? `Yes (78%, +${result.batteryAddOnCostUsd.toLocaleString("en-US")})`
        : "No (solar-only)",
    },
    { label: "Legacy 25D compare", value: input.includeLegacy25dCredit ? "On (2025 basis)" : "Off — expired" },
  ];

  return (
    <div className="print-sheet">
      {/* Print-only Architectural Audit Sheet Header */}
      <div className="hidden print-only mb-4">
        <div className="flex items-end justify-between gap-6 border-b-2 border-[#14181f] pb-2.5">
          <div>
            <div className="font-mono text-[9px] uppercase tracking-[0.16em] text-[#47505e]">
              VoltPayback · Independent Home Energy Modeling
            </div>
            <div className="mt-1 font-display text-[22px] font-bold leading-tight tracking-[-0.02em]">
              Solar Proposal Audit Sheet
            </div>
          </div>
          <div className="text-right font-mono text-[9.5px] leading-relaxed text-[#47505e]">
            <div className="text-[11px] font-semibold text-[#14181f]">
              {result.state.name} ({result.state.code})
            </div>
            <div>{printedOn ? `Prepared ${printedOn}` : "voltpayback.com"}</div>
            <div>EIA {FEED_METADATA.electricity.periodLabel} · NREL PVWatts</div>
          </div>
        </div>

        <div className="mt-3 print-break-inside-avoid">
          <div className="font-mono text-[9px] font-semibold uppercase tracking-[0.14em] text-[#47505e]">
            Scenario inputs under audit
          </div>
          <dl className="mt-1.5 grid grid-cols-3 gap-x-6 border-t border-[#14181f] text-[10.5px]">
            {scenarioRows.map((row) => (
              <div key={row.label} className="flex items-baseline justify-between gap-3 border-b border-[#dfd9cc] py-1">
                <dt className="text-[#47505e]">{row.label}</dt>
                <dd className="font-mono-num text-right font-semibold text-[#14181f]">{row.value}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-1.5 text-[9.5px] leading-snug text-[#47505e]">
            <span className="font-semibold text-[#14181f]">Net metering:</span> {result.state.netMeteringNote}
          </p>
        </div>
      </div>

      {/* Main Studio Workspace */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Controls Column */}
        <div className="no-print min-w-0 space-y-6 vp-card p-5 sm:p-6 lg:col-span-5 lg:self-start">
          <div className="flex items-center justify-between gap-3 border-b border-[#14181f] pb-3">
            <h2 className="flex items-center gap-2.5 font-display text-base font-bold tracking-[-0.01em] text-[#14181f]">
              <span className="font-mono text-[11px] font-semibold text-[#b45309]">01</span>
              Location &amp; Load Profile
            </h2>
            <span className="vp-eyebrow shrink-0 text-[10px] text-[#0f766e]">50 States + DC</span>
          </div>

          <div>
            <label htmlFor="solar-state" className="vp-label">
              State (Live EIA Rate &amp; NREL Sun Hours)
            </label>
            <select
              id="solar-state"
              value={input.stateCode}
              onChange={(e) => handleStateChange(e.target.value)}
              className="mt-1.5 vp-field px-3 text-sm font-medium"
            >
              {ALL_STATES.map((s) => (
                <option key={s.code} value={s.code}>
                  {s.name} ({s.code}) — {s.electricityCentsKwh}¢/kWh · {s.peakSunHours} PSH
                </option>
              ))}
            </select>
            <p className="mt-2 border-l-2 border-[#0f766e] pl-2.5 text-xs leading-relaxed text-[#47505e]">
              <span className="font-semibold text-[#14181f]">Net Metering:</span> {result.state.netMeteringNote}
            </p>
          </div>

          {/* Bill vs kWh Toggle */}
          <div>
            <div className="flex items-center justify-between gap-3">
              <span className="vp-label">Household Electricity Usage</span>
              <div className="vp-seg shrink-0" role="group" aria-label="Usage input mode">
                <button
                  type="button"
                  aria-pressed={input.usageMode === "monthly-bill"}
                  onClick={() => setInput((p) => ({ ...p, usageMode: "monthly-bill" }))}
                >
                  $/Month
                </button>
                <button
                  type="button"
                  aria-pressed={input.usageMode === "annual-kwh"}
                  onClick={() => setInput((p) => ({ ...p, usageMode: "annual-kwh" }))}
                >
                  kWh/Year
                </button>
              </div>
            </div>

            {input.usageMode === "monthly-bill" ? (
              <div className="mt-2">
                <div className="flex items-baseline justify-between gap-3 text-xs">
                  <span className="text-[#47505e]">Average monthly electric bill</span>
                  <span className="font-mono-num text-sm font-bold text-[#14181f]">${input.monthlyElectricBillUsd}/mo</span>
                </div>
                <input
                  aria-label="Average Monthly Electric Bill"
                  type="range"
                  min={60}
                  max={800}
                  step={10}
                  value={input.monthlyElectricBillUsd}
                  onChange={(e) => setInput((p) => ({ ...p, monthlyElectricBillUsd: Number(e.target.value) }))}
                  style={rangeStyle(input.monthlyElectricBillUsd, 60, 800)}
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
                  className="vp-field px-3 font-mono-num text-sm"
                />
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 items-end gap-3">
            <div>
              <label htmlFor="utility-rate" className="vp-label">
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
                className="mt-1.5 vp-field px-3 font-mono-num text-sm"
              />
            </div>
            <div>
              <label htmlFor="cash-ppw" className="vp-label">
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
                className="mt-1.5 vp-field px-3 font-mono-num text-sm"
              />
            </div>
          </div>

          <div>
            <label htmlFor="roof-cond" className="vp-label">
              Roof Orientation &amp; Shading
            </label>
            <select
              id="roof-cond"
              value={input.roofCondition}
              onChange={(e) => setInput((p) => ({ ...p, roofCondition: e.target.value as RoofCondition }))}
              className="mt-1.5 vp-field px-3 text-sm"
            >
              {Object.entries(ROOF_FACTORS).map(([key, item]) => (
                <option key={key} value={key}>
                  {item.label} ({Math.round(item.multiplier * 100)}%)
                </option>
              ))}
            </select>
          </div>

          <div>
            <div className="flex items-baseline justify-between gap-3">
              <span className="vp-label">Utility Rate Inflation</span>
              <span className="font-mono-num text-sm font-bold text-[#14181f]">{input.utilityInflationPct.toFixed(1)}%/yr</span>
            </div>
            <input
              aria-label="Utility Rate Inflation Percent"
              type="range"
              min={2}
              max={6}
              step={0.5}
              value={input.utilityInflationPct}
              onChange={(e) => setInput((p) => ({ ...p, utilityInflationPct: Number(e.target.value) }))}
              style={rangeStyle(input.utilityInflationPct, 2, 6)}
            />
          </div>

          {/* Financing & Dealer-Fee Trap */}
          <div className="pt-1">
            <h2 className="flex items-center gap-2.5 border-b border-[#14181f] pb-3 font-display text-base font-bold tracking-[-0.01em] text-[#14181f]">
              <span className="font-mono text-[11px] font-semibold text-[#b45309]">02</span>
              Payment &amp; Dealer-Fee Trap Detector
            </h2>
            <div className="mt-4 grid grid-cols-3 gap-2" role="group" aria-label="Financing mode">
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
                  aria-pressed={input.financingMode === mode.id}
                  onClick={() => setInput((p) => ({ ...p, financingMode: mode.id }))}
                  className={`vp-choice rounded-lg border px-1 text-xs font-semibold ${
                    input.financingMode === mode.id
                      ? "border-[#14181f] bg-[#14181f] text-white shadow-[inset_0_-2px_0_#d97706]"
                      : "border-[#dfd9cc] bg-[#f7f5f0] text-[#3e4652] hover:border-[#c7beab] hover:bg-white"
                  }`}
                >
                  {mode.label}
                </button>
              ))}
            </div>

            {input.financingMode === "solar-loan" && (
              <div className="mt-3 space-y-3 rounded-lg border border-[#fecaca] border-l-[3px] border-l-[#b91c1c] bg-[#fef7f5] p-3.5">
                <div className="grid grid-cols-2 items-end gap-3">
                  <div>
                    <label htmlFor="loan-apr" className="vp-label text-[#7f1d1d]">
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
                      className="mt-1.5 vp-field bg-white px-3 font-mono-num text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="loan-term" className="vp-label text-[#7f1d1d]">
                      Term (Years)
                    </label>
                    <select
                      id="loan-term"
                      value={input.loanTermYears}
                      onChange={(e) => setInput((p) => ({ ...p, loanTermYears: Number(e.target.value) }))}
                      className="mt-1.5 vp-field bg-white px-3 font-mono-num text-sm"
                    >
                      {[10, 12, 15, 20, 25].map((yr) => (
                        <option key={yr} value={yr}>{yr} years</option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <div className="flex items-baseline justify-between gap-3 text-[#7f1d1d]">
                    <span className="vp-label text-[#7f1d1d]">Hidden Dealer Fee Markup</span>
                    <span className="shrink-0 whitespace-nowrap font-mono-num text-sm font-bold text-[#b91c1c]">
                      {input.dealerFeePct}% (+${result.dealerFeeTrapUsd.toLocaleString("en-US")})
                    </span>
                  </div>
                  <input
                    aria-label="Solar Loan Dealer Fee Percent"
                    type="range"
                    min={0}
                    max={35}
                    step={1}
                    value={input.dealerFeePct}
                    onChange={(e) => setInput((p) => ({ ...p, dealerFeePct: Number(e.target.value) }))}
                    style={rangeStyle(input.dealerFeePct, 0, 35, "#b91c1c")}
                  />
                </div>
              </div>
            )}

            {input.financingMode === "tpo-lease" && (
              <div className="mt-3 grid grid-cols-2 items-end gap-3 rounded-lg border border-[#dfd9cc] bg-[#f7f5f0] p-3">
                <div>
                  <label htmlFor="tpo-disc" className="vp-label">
                    Yr-1 Utility Discount (%)
                  </label>
                  <input
                    id="tpo-disc"
                    type="number"
                    min={5}
                    max={35}
                    value={input.tpoInitialDiscountPct}
                    onChange={(e) => setInput((p) => ({ ...p, tpoInitialDiscountPct: Number(e.target.value) }))}
                    className="mt-1.5 vp-field bg-white px-3 font-mono-num text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="tpo-esc" className="vp-label">
                    Annual Escalator (%)
                  </label>
                  <input
                    id="tpo-esc"
                    type="number"
                    step={0.1}
                    min={0}
                    max={5}
                    value={input.tpoAnnualEscalatorPct}
                    onChange={(e) => setInput((p) => ({ ...p, tpoAnnualEscalatorPct: Number(e.target.value) }))}
                    className="mt-1.5 vp-field bg-white px-3 font-mono-num text-sm"
                  />
                </div>
              </div>
            )}
          </div>

          {/* 2026 Incentives & Self-Consumption */}
          <div className="space-y-3 border-t border-[#dfd9cc] pt-5">
            <div>
              <label htmlFor="extra-rebate" className="vp-label">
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
                className="mt-1.5 vp-field px-3 font-mono-num text-sm"
              />
            </div>

            {result.state.exportCreditRatio < 0.99 && (
              <div className="space-y-2.5">
                <label className="flex min-h-[44px] cursor-pointer items-start gap-3 rounded-lg border border-[#dfd9cc] bg-[#f7f5f0] p-3 text-xs leading-relaxed text-[#2c333d] transition-colors hover:border-[#c7beab] has-[:checked]:border-[#14181f] has-[:checked]:bg-white">
                  <input
                    type="checkbox"
                    checked={input.pairedWithBatterySelfConsumption}
                    onChange={(e) =>
                      setInput((p) => ({ ...p, pairedWithBatterySelfConsumption: e.target.checked }))
                    }
                    className="mt-0.5 h-4 w-4 accent-[#0f766e]"
                  />
                  <span>
                    <strong className="text-[#14181f]">
                      Add 13.5 kWh Battery (+${(input.batteryAddOnCostUsd ?? DEFAULT_BATTERY_ADDON_USD).toLocaleString("en-US")})
                    </strong>
                    <span className="mt-0.5 block text-[#646e7d]">
                      Includes battery hardware cost &amp; Year-13 reserve; raises {result.state.code}{" "}
                      self-consumption from 42% to 78% ({result.effectiveBlendedRateCents}¢/kWh blended).
                    </span>
                  </span>
                </label>
                {input.pairedWithBatterySelfConsumption && (
                  <div>
                    <label htmlFor="battery-addon-cost" className="vp-label">
                      Paired Battery Installed Cost ($)
                    </label>
                    <input
                      id="battery-addon-cost"
                      type="number"
                      min={0}
                      max={45000}
                      step={500}
                      value={input.batteryAddOnCostUsd ?? DEFAULT_BATTERY_ADDON_USD}
                      onChange={(e) =>
                        setInput((p) => ({ ...p, batteryAddOnCostUsd: Number(e.target.value) }))
                      }
                      className="mt-1.5 vp-field px-3 font-mono-num text-sm"
                    />
                  </div>
                )}
              </div>
            )}

            <label className="flex min-h-[44px] cursor-pointer items-start gap-3 rounded-lg border border-[#dfd9cc] bg-[#f7f5f0] p-3 text-xs leading-relaxed text-[#2c333d] transition-colors hover:border-[#c7beab] has-[:checked]:border-[#14181f] has-[:checked]:bg-white">
              <input
                type="checkbox"
                checked={input.includeLegacy25dCredit}
                onChange={(e) => setInput((p) => ({ ...p, includeLegacy25dCredit: e.target.checked }))}
                className="mt-0.5 h-4 w-4 accent-[#d97706]"
              />
              <span>
                <strong className="text-[#14181f]">Compare Legacy 2025 30% Federal 25D Credit</strong>
                <span className="mt-0.5 block text-[#646e7d]">
                  Off by default: homeowner-owned Section 25D expired Dec 31, 2025 (P.L. 119-21 / IRS
                  FS-2025-05). Only check for 2025-installed carryforward comparison.
                </span>
              </span>
            </label>
          </div>
        </div>

        {/* Telemetry Results Column */}
        <div className="min-w-0 space-y-5 lg:col-span-7 print:space-y-4">
          {/* Action Bar */}
          <div className="no-print flex flex-col gap-3 rounded-[10px] bg-[#14181f] p-3 pl-4 text-white shadow-[0_10px_24px_-16px_rgba(20,24,31,0.7)] sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-center gap-3">
              <span aria-hidden="true" className="relative flex h-2 w-2 shrink-0">
                <span className="absolute inline-flex h-full w-full rounded-full bg-[#10b981] opacity-60 motion-safe:animate-ping" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-[#10b981]" />
              </span>
              <div className="min-w-0 leading-tight">
                <div className="flex items-center gap-2">
                  <span className="truncate font-display text-[15px] font-bold tracking-[-0.01em]">{result.state.name}</span>
                  <span className="shrink-0 rounded-[3px] border border-[#7c4a06] px-1.5 py-0.5 font-mono text-[9.5px] font-semibold uppercase tracking-[0.1em] text-[#f59e0b]">
                    {result.state.netMeteringTier}
                  </span>
                </div>
                <div className="mt-1 font-mono-num text-[11px] text-[#a8b0bc]">
                  {input.utilityRateCentsKwh}¢/kWh · {result.state.peakSunHours} peak sun hrs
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
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#d97706] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#b45309] sm:flex-none"
              >
                <Printer className="h-3.5 w-3.5" />
                Print / PDF Audit
              </button>
            </div>
          </div>

          {/* Primary KPI Telemetry Grid */}
          <div className="vp-kpi-grid grid-cols-2 lg:grid-cols-4 print:grid-cols-4">
            <div className="vp-card p-4">
              <div className="vp-kpi-label">System Size</div>
              <div className="vp-kpi-value text-[#14181f]">
                {result.recommendedSystemKw} kW
              </div>
              <div className="vp-kpi-sub">
                {result.panelCount} × 410W · {result.targetOffsetPct}% offset
              </div>
            </div>

            <div className="vp-card p-4">
              <div className="vp-kpi-label">
                {input.financingMode === "solar-loan"
                  ? "Financed Principal"
                  : input.financingMode === "tpo-lease"
                    ? "Est. Yr-1 Lease"
                    : "Net Cash Cost"}
              </div>
              <div className="vp-kpi-value text-[#14181f]">
                {input.financingMode === "tpo-lease"
                  ? `$${result.monthlyLoanOrLeasePaymentUsd}/mo`
                  : input.financingMode === "solar-loan"
                    ? `$${(result.financedPrincipalUsd - result.totalUpfrontIncentivesUsd).toLocaleString("en-US")}`
                    : `$${result.netCashCostUsd.toLocaleString("en-US")}`}
              </div>
              <div className="vp-kpi-sub">
                {input.financingMode === "solar-loan"
                  ? `$${result.monthlyLoanOrLeasePaymentUsd}/mo · $${result.effectiveFinancedPricePerWatt}/W`
                  : input.financingMode === "tpo-lease"
                    ? "$0 upfront (48E TPO)"
                    : result.batteryAddOnCostUsd > 0
                      ? `Solar ${result.solarOnlyCashCostUsd.toLocaleString("en-US")} + Bat ${result.batteryAddOnCostUsd.toLocaleString("en-US")}`
                      : `Gross ${result.grossCashCostUsd.toLocaleString("en-US")}`}
              </div>
            </div>

            <div className="vp-card p-4">
              <div className="vp-kpi-label">Payback Period</div>
              <div className="vp-kpi-value text-[#b45309]">
                {result.paybackYears === null
                  ? "> 25 yrs"
                  : result.paybackYears === 0
                    ? "Month 1"
                    : `${result.paybackYears.toFixed(1)} yrs`}
              </div>
              <div className="vp-kpi-sub">
                Simple LCOE: {result.solarLcoeCentsKwh}¢/kWh
              </div>
            </div>

            <div className="vp-card p-4">
              <div className="vp-kpi-label">25-Yr Net Savings</div>
              <div
                className={`vp-kpi-value ${
                  result.netSavings25YrUsd >= 0 ? "text-[#0f766e]" : "text-[#b91c1c]"
                }`}
              >
                {result.netSavings25YrUsd >= 0 ? "+" : "-"}$
                {Math.abs(result.netSavings25YrUsd).toLocaleString("en-US")}
              </div>
              <div className="vp-kpi-sub">
                vs ${result.utilityCostWithoutSolar25YrUsd.toLocaleString("en-US")} utility bill
              </div>
            </div>
          </div>

          {/* Dealer Fee Trap Warning */}
          {result.dealerFeeWarning && (
            <div role="alert" className="rounded-[10px] border border-[#fecaca] border-l-[3px] border-l-[#b91c1c] bg-[#fef2f2] p-4 text-sm text-[#991b1b] print-break-inside-avoid">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#b91c1c]" />
                <div>
                  <div className="font-display font-bold tracking-[-0.01em]">Solar Loan Dealer-Fee Warning</div>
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
          <div className="grid gap-4 sm:grid-cols-2 print:gap-3 print-break-inside-avoid">
            <div className="vp-card p-4">
              <div className="vp-eyebrow flex items-center gap-1.5 border-b border-[#dfd9cc] pb-2.5 text-[#0f766e]">
                <Info className="h-3.5 w-3.5" />
                {result.state.name} 2026 Incentives &amp; SRECs
              </div>
              <p className="mt-3 text-xs leading-relaxed text-[#3e4652]">{result.state.incentiveSummary}</p>
              <dl className="mt-3 space-y-1.5 border-t border-[#efece4] pt-3 text-xs">
                <div className="vp-leader">
                  <dt className="text-[#646e7d]">State Solar Tax Credit</dt>
                  <dd className="font-mono-num font-semibold text-[#14181f]">
                    ${result.stateTaxCreditUsd.toLocaleString("en-US")}
                  </dd>
                </div>
                <div className="vp-leader">
                  <dt className="text-[#646e7d]">Est. Yr-1 SREC Income</dt>
                  <dd className="font-mono-num font-semibold text-[#14181f]">
                    ${(result.schedule[0]?.srecRevenueUsd ?? 0).toLocaleString("en-US")}/yr
                  </dd>
                </div>
                <div className="vp-leader">
                  <dt className="text-[#646e7d]">
                    {input.includeLegacy25dCredit
                      ? "Legacy 25D (2025-Basis Comparison)"
                      : "Federal 25D Credit (2026)"}
                  </dt>
                  <dd className="font-mono-num font-semibold text-[#14181f]">
                    {input.includeLegacy25dCredit
                      ? `${result.legacyFederalCreditUsd.toLocaleString("en-US")}`
                      : "$0 (Expired)"}
                  </dd>
                </div>
              </dl>
            </div>

            <div className="vp-card p-4">
              <div className="vp-eyebrow border-b border-[#dfd9cc] pb-2.5 text-[#14181f]">
                Year-1 Production &amp; Rate Telemetry
              </div>
              <dl className="mt-3 space-y-1.5 text-xs">
                <div className="vp-leader">
                  <dt className="text-[#646e7d]">Est. Annual Household Load</dt>
                  <dd className="font-mono-num font-semibold text-[#14181f]">
                    {result.annualUsageKwh.toLocaleString("en-US")} kWh/yr
                  </dd>
                </div>
                <div className="vp-leader">
                  <dt className="text-[#646e7d]">Year-1 NREL AC Output</dt>
                  <dd className="font-mono-num font-semibold text-[#14181f]">
                    {result.year1ProductionKwh.toLocaleString("en-US")} kWh/yr
                  </dd>
                </div>
                <div className="vp-leader">
                  <dt className="text-[#646e7d]">Effective Blended Offset Value</dt>
                  <dd className="font-mono-num font-semibold text-[#0f766e]">
                    {result.effectiveBlendedRateCents}¢/kWh
                  </dd>
                </div>
                <div className="vp-leader">
                  <dt className="text-[#646e7d]">Year-1 Net Cash Flow</dt>
                  <dd className="font-mono-num font-semibold text-[#14181f]">
                    {result.year1SavingsUsd >= 0 ? "+" : "-"}$
                    {Math.abs(result.year1SavingsUsd).toLocaleString("en-US")}
                  </dd>
                </div>
                <div className="vp-leader">
                  <dt className="text-[#646e7d]">Total 25-Yr Financing Paid</dt>
                  <dd className="font-mono-num font-semibold text-[#14181f]">
                    ${result.totalFinancingCost25YrUsd.toLocaleString("en-US")}
                  </dd>
                </div>
              </dl>
            </div>
          </div>
        </div>
      </div>

      <div className="mt-5 space-y-5 print:mt-4 print:space-y-4">
        {/* Compact Milestone Ledger (Visible on Screen & Print!) */}
        <div className="vp-card p-4 sm:p-5 print-break-inside-avoid">
          <div className="flex flex-wrap items-center justify-between gap-x-4">
            <h3 className="font-display text-base font-bold tracking-[-0.01em] text-[#14181f]">
              25-Year Cash-Flow Milestone Ledger
            </h3>
            <button
              type="button"
              onClick={handleCopyShareUrl}
              className="no-print -mr-1 inline-flex min-h-[44px] items-center gap-1.5 rounded-md px-1 font-mono text-xs font-medium text-[#b45309] underline-offset-4 hover:underline"
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? "Copied share URL" : "Copy scenario URL"}
            </button>
          </div>
          <div className="mt-1 overflow-x-auto print:mt-2">
            <table className="vp-table">
              <thead>
                <tr>
                  <th scope="col" className="py-2 pr-3">Year</th>
                  <th scope="col" className="num hidden py-2 pr-3 sm:table-cell">Output</th>
                  <th scope="col" className="num hidden py-2 pr-3 sm:table-cell">Utility Rate</th>
                  <th scope="col" className="num py-2 pr-3">
                    Avoided<span className="hidden sm:inline"> + SREC</span>
                  </th>
                  <th scope="col" className="num py-2 pr-3">
                    Payment<span className="hidden sm:inline"> / Res.</span>
                  </th>
                  <th scope="col" className="num py-2">
                    <span className="sm:hidden">Cumul.</span>
                    <span className="hidden sm:inline">Cumulative</span> Net
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#efece4] font-mono-num">
                {[1, 5, 10, 13, 15, 20, 25].map((yr) => {
                  const row = result.schedule[yr - 1];
                  if (!row) return null;
                  return (
                    <tr key={yr}>
                      <th scope="row" className="py-2.5 pr-3 text-left font-semibold text-[#14181f] print:py-1.5">
                        Year {yr}
                      </th>
                      <td className="num hidden py-2.5 pr-3 sm:table-cell print:py-1.5">
                        {row.productionKwh.toLocaleString("en-US")} kWh
                      </td>
                      <td className="num hidden py-2.5 pr-3 sm:table-cell print:py-1.5">
                        {row.utilityRateCents.toFixed(1)}¢
                      </td>
                      <td className="num py-2.5 pr-3 text-[#0f766e] print:py-1.5">
                        +${(row.avoidedUtilityUsd + row.srecRevenueUsd).toLocaleString("en-US")}
                      </td>
                      <td className="num py-2.5 pr-3 text-[#646e7d] print:py-1.5">
                        -${(row.financingOutflowUsd + row.maintenanceReserveUsd).toLocaleString("en-US")}
                      </td>
                      <td
                        className={`num py-2.5 font-bold print:py-1.5 ${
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

        {/* Print-only audit sign-off block */}
        <div className="hidden print-only print-break-inside-avoid">
          <div className="grid grid-cols-2 gap-6 border-t-2 border-[#14181f] pt-2.5 text-[9.5px] leading-snug text-[#47505e]">
            <div>
              <div className="font-mono text-[9px] font-semibold uppercase tracking-[0.14em] text-[#14181f]">
                Ask the installer before signing
              </div>
              <ol className="mt-1 list-decimal space-y-0.5 pl-3.5">
                <li>Zero-dealer-fee cash price in $/W DC, in writing.</li>
                <li>Loan principal vs cash price — the difference is the dealer fee.</li>
                <li>Year-1 kWh production guarantee and the net-metering tariff assumed.</li>
                <li>Which 2026 incentives are assumed; owned-system Section 25D expired 12/31/2025.</li>
              </ol>
            </div>
            <div>
              <div className="font-mono text-[9px] font-semibold uppercase tracking-[0.14em] text-[#14181f]">
                Basis &amp; limits
              </div>
              <p className="mt-1">
                Modeled from U.S. EIA Table 5.6.A residential rates ({FEED_METADATA.electricity.periodLabel}) and
                NREL PVWatts irradiance with 0.5%/yr degradation and a Year-13 inverter reserve. Informational
                estimate only — not tax, legal, or financial advice. Verify utility tariffs, permits, and tax
                rules before signing. voltpayback.com
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Inline Forensic AI Solar Quote Audit */}
      <SolarQuoteAuditWidget key={input.stateCode} defaultStateCode={input.stateCode} />

      {/* Direct Local NABCEP Solar Installer Finder */}
      <LocalInstallerFinder
        key={input.stateCode}
        trade="solar"
        defaultStateCode={input.stateCode}
        projectContext={`${result.recommendedSystemKw} kW residential solar system in ${result.state.name}, estimated $${result.grossCashCostUsd.toLocaleString("en-US")} cash benchmark`}
      />
    </div>
  );
}
