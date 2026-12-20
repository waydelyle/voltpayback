"use client";

import { useScenarioLink } from "./useScenarioLink";

import { AlertTriangle, ArrowDown, ArrowRight, BatteryCharging, Check, Copy, Info, Printer, Share2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { SolarCashFlowChart } from "@/components/charts/SolarCashFlowChart";
import { JumpLink } from "@/components/JumpLink";
import { LocalInstallerFinder } from "@/components/LocalInstallerFinder";
import { ProvenanceChip } from "@/components/ProvenanceChip";
import { SolarQuoteAuditWidget } from "@/components/SolarQuoteAuditWidget";
import { rangeStyle } from "@/components/ui/range";
import { useWebMcpTools } from "@/hooks/useWebMcpTools";
import { trackEvent } from "@/lib/analytics";
import { DEFAULT_BACKUP_LOADS, deriveStateTouRates } from "@/lib/energy/battery-backup";
import { ALL_STATES, FEED_METADATA, getStateBenchmark } from "@/lib/energy/benchmarks";
import {
  applyAuditedQuoteToSolarInput,
  applySolarHandoffParams,
  buildDefaultSolarInput,
  calculateSolarPayback,
  DEFAULT_BATTERY_ADDON_USD,
  PANEL_WATTAGE,
  parseSolarInputFromParams,
  ROOF_FACTORS,
  serializeSolarInputToParams,
  toStorableSolarInput,
  type FinancingMode,
  type RoofCondition,
  type SolarPaybackInput,
} from "@/lib/energy/solar-payback";
import { formatPanelCount, formatPaybackYears, formatSignedUsd } from "@/lib/energy/solar-result-format";
import {
  clearHandoffHash,
  clearVpJob,
  handoffHref,
  readHandoffParams,
  readVpJob,
  saveSolarJobSnapshot,
  type SavedAuditedQuote,
  type SavedBatterySnapshot,
} from "@/lib/job";
import type { SolarQuoteAuditResult } from "@/lib/quote-audit";
import { solarPaybackWebMcpTools } from "@/lib/webmcp/solar-payback-tool";

interface ProvenanceBanner {
  message: string;
  actionLabel: string;
  tone: "amber" | "emerald";
  onAction: () => void;
}

export function SolarPaybackCalculator() {
  useWebMcpTools(solarPaybackWebMcpTools);
  const [input, setInput] = useState<SolarPaybackInput>(() => buildDefaultSolarInput("CA"));
  const { copied, copyScenario, manualCopy } = useScenarioLink();
  const [printedOn, setPrintedOn] = useState("");
  const [provenance, setProvenance] = useState<ProvenanceBanner | null>(null);
  const [savedBattery, setSavedBattery] = useState<SavedBatterySnapshot | null>(null);
  const [savedAudit, setSavedAudit] = useState<SavedAuditedQuote | null>(null);
  const userEditedRef = useRef(false);
  const engagedRef = useRef(false);
  const studioTopRef = useRef<HTMLDivElement | null>(null);
  const kpiGridRef = useRef<HTMLDivElement | null>(null);
  const [kpisInView, setKpisInView] = useState(false);

  const result = useMemo(() => calculateSolarPayback(input), [input]);

  function updateInput(updater: (prev: SolarPaybackInput) => SolarPaybackInput) {
    userEditedRef.current = true;
    if (!engagedRef.current) {
      engagedRef.current = true;
      trackEvent("calc_engaged", { tool: "solar-payback" });
    }
    setInput(updater);
  }

  function persistSolarSnapshot(nextInput: SolarPaybackInput, nextResult = calculateSolarPayback(nextInput)) {
    // A half-typed yield factor must not fail SolarInputSchema and silently stop vp_job_v1 persistence.
    saveSolarJobSnapshot(toStorableSolarInput(nextInput, nextResult), {
      stateCode: nextResult.state.code,
      stateName: nextResult.state.name,
      recommendedSystemKw: nextResult.recommendedSystemKw,
      annualUsageKwh: nextResult.annualUsageKwh,
      wholeHomeDailyKwh: Math.max(8, Math.round(nextResult.annualUsageKwh / 365)),
      utilityRateCentsKwh: nextResult.effectiveInputs.utilityRateCentsKwh,
      netMeteringTier: nextResult.state.netMeteringTier,
      paybackYears: nextResult.paybackYears,
      netSavings25YrUsd: nextResult.netSavings25YrUsd,
    });
  }

  // Hydrate fragment handoff, shareable URL query state, or vp_job_v1 profile strictly post-mount (SSR parity intact)
  useEffect(() => {
    const syncFromUrlOrJob = () => {
      const job = readVpJob();
      setSavedBattery(job?.battery ?? null);
      setSavedAudit(job?.auditedQuote ?? null);

      const handoff = readHandoffParams();
      if (handoff?.source === "hash") {
        const { params } = handoff;
        const from = params.get("from");
        const hashState = params.get("st");
        const baseInput =
          job?.solarInput ?? buildDefaultSolarInput(hashState || job?.homeProfile?.stateCode || "CA");
        const nextInput = applySolarHandoffParams(baseInput, params);
        const st = getStateBenchmark(nextInput.stateCode);
        setInput(nextInput);
        userEditedRef.current = true;
        persistSolarSnapshot(nextInput);

        let message = `Applied ${st.name} (${st.code}) handoff inputs.`;
        if (from === "battery" || params.has("bat")) {
          const kwhLabel = nextInput.batteryNameplateKwh ? `${nextInput.batteryNameplateKwh} kWh ` : "";
          const costLabel = `$${(nextInput.batteryAddOnCostUsd ?? DEFAULT_BATTERY_ADDON_USD).toLocaleString("en-US")}`;
          const multiUnitNote =
            (nextInput.batteryNameplateKwh ?? 13.5) > 13.5 && st.exportCreditRatio < 0.99
              ? " (models 78% self-consumption with full battery hardware cost)"
              : "";
          message = `Applied ${kwhLabel}battery (${costLabel}) from Battery Backup${multiUnitNote}.`;
        } else if (from === "ev" && nextInput.plannedLoadKwh) {
          message = `Added +${nextInput.plannedLoadKwh.toLocaleString("en-US")} kWh/yr EV charging load to your ${st.code} solar model.`;
        } else if (from === "heat-pump" && nextInput.plannedLoadKwh) {
          message = `Added +${nextInput.plannedLoadKwh.toLocaleString("en-US")} kWh/yr heat pump load to your ${st.code} solar model.`;
        } else if (from === "tilt") {
          const parts: string[] = [];
          if (params.has("kw") && nextInput.systemSizeKwOverride !== undefined) {
            parts.push(`${nextInput.systemSizeKwOverride} kW array`);
          }
          if (nextInput.roofYieldFactorPct !== undefined) {
            parts.push(`${nextInput.roofYieldFactorPct}% tilt & azimuth yield factor`);
          }
          message = `Applied ${parts.join(" · ") || "roof geometry"} from the Tilt Angle studio.`;
        }

        setProvenance({
          message,
          actionLabel: "Undo",
          tone: "emerald",
          onAction: () => {
            setInput(baseInput);
            persistSolarSnapshot(baseInput);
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
          params.has("bill") ||
          params.has("kwh") ||
          params.has("fin") ||
          params.has("kw") ||
          params.has("bat") ||
          params.has("add") ||
          params.has("yf")
        ) {
          setInput(parseSolarInputFromParams(params));
          return;
        }
      }

      if (job?.solarInput && (!job.homeProfile || job.homeProfile.stateCode === job.solarInput.stateCode)) {
        const restored = job.solarInput;
        const st = getStateBenchmark(restored.stateCode);
        setInput(restored);
        setProvenance({
          message: `Restored your saved ${st.name} (${st.code}) solar scenario.`,
          actionLabel: "Reset to defaults",
          tone: "emerald",
          onAction: () => {
            clearVpJob();
            setSavedBattery(null);
            setSavedAudit(null);
            userEditedRef.current = false;
            setInput(buildDefaultSolarInput("CA"));
            setProvenance(null);
          },
        });
      } else if (job?.homeProfile && job.homeProfile.stateCode !== "CA") {
        const st = getStateBenchmark(job.homeProfile.stateCode);
        setInput(buildDefaultSolarInput(st.code));
        setProvenance({
          message: `Using ${st.name} (${st.code}) from your saved home profile.`,
          actionLabel: "Reset to CA",
          tone: "emerald",
          onAction: () => {
            clearVpJob();
            setSavedBattery(null);
            setSavedAudit(null);
            userEditedRef.current = false;
            setInput(buildDefaultSolarInput("CA"));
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
    // A fragment without "=" is an on-page anchor (#quote-audit), not a cross-tool handoff:
    // re-reading the URL for it would overwrite inputs the visitor has already changed.
    const syncOnHashChange = () => {
      const hash = window.location.hash.replace(/^#/, "");
      if (hash && !hash.includes("=")) return;
      syncFromUrlOrJob();
    };
    window.addEventListener("popstate", syncFromUrlOrJob);
    window.addEventListener("hashchange", syncOnHashChange);
    window.addEventListener("beforeprint", stampPrintDate);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("popstate", syncFromUrlOrJob);
      window.removeEventListener("hashchange", syncOnHashChange);
      window.removeEventListener("beforeprint", stampPrintDate);
    };
  }, []);

  // Persist user-edited solar state to vp_job_v1 (never writes SSR defaults on untouched page load)
  useEffect(() => {
    if (!userEditedRef.current) return;
    const timer = window.setTimeout(() => {
      persistSolarSnapshot(input, result);
    }, 200);
    return () => window.clearTimeout(timer);
  }, [input, result]);

  // The mobile result bar repeats the KPI strip, so it steps aside while the strip is on screen.
  useEffect(() => {
    const grid = kpiGridRef.current;
    if (!grid || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => setKpisInView(entry.isIntersecting), {
      threshold: 0.4,
    });
    observer.observe(grid);
    return () => observer.disconnect();
  }, []);

  function handleStateChange(newCode: string) {
    const st = getStateBenchmark(newCode);
    updateInput((prev) => ({
      ...prev,
      stateCode: st.code,
      cashPricePerWatt: st.benchmarkCashPricePerWatt,
      utilityRateCentsKwh: st.electricityCentsKwh,
    }));
  }

  function handleApplyAudit(audit: SolarQuoteAuditResult) {
    const previousInput = input;
    const nextInput = applyAuditedQuoteToSolarInput(previousInput, audit);
    userEditedRef.current = true;
    setInput(nextInput);
    persistSolarSnapshot(nextInput);
    const updatedJob = readVpJob();
    if (updatedJob?.auditedQuote) {
      setSavedAudit(updatedJob.auditedQuote);
    }

    const parts: string[] = [];
    if (audit.extracted.systemSizeKw !== null) parts.push(`${audit.extracted.systemSizeKw} kW`);
    if (audit.extracted.pricePerWattUsd !== null) parts.push(`$${audit.extracted.pricePerWattUsd.toFixed(2)}/W`);
    if (audit.extracted.estimatedDealerFeePct !== null && audit.extracted.estimatedDealerFeePct > 0) {
      parts.push(`${audit.extracted.estimatedDealerFeePct}% dealer fee`);
    }
    setProvenance({
      message: `Loaded audited ${audit.stateCode} quote (${parts.join(" · ") || "extracted terms"}) into payback model.`,
      actionLabel: "Undo",
      tone: "amber",
      onAction: () => {
        setInput(previousInput);
        persistSolarSnapshot(previousInput);
        setProvenance(null);
      },
    });
    studioTopRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function handleAuditComplete() {
    const job = readVpJob();
    setSavedAudit(job?.auditedQuote ?? null);
  }

  async function handleCopyShareUrl() {
    const params = serializeSolarInputToParams(input);
    const url = `${window.location.origin}/?${params.toString()}`;
    trackEvent("result_action", { tool: "solar-payback", action: "share" });
    await copyScenario(url);
  }

  const eff = result.effectiveInputs;
  const stateTou = deriveStateTouRates(input.stateCode, eff.utilityRateCentsKwh);
  const wholeHomeDailyKwh = Math.max(8, Math.round(result.annualUsageKwh / 365));
  const batteryHandoffHref = handoffHref(
    "/battery-backup-calculator",
    {
      st: input.stateCode,
      skw: result.recommendedSystemKw,
      dkwh: wholeHomeDailyKwh,
      peak: stateTou.peakCents,
      off: stateTou.offPeakCents,
    },
    "solar",
  );

  const tiltHandoffHref = handoffHref(
    "/solar-panel-tilt-angle-calculator",
    {
      st: input.stateCode,
      kw: result.recommendedSystemKw,
      rate: eff.utilityRateCentsKwh,
    },
    "solar",
  );

  const batteryDisplayKwh =
    input.batteryNameplateKwh ??
    (savedBattery?.recommendedNameplateKwh ? savedBattery.recommendedNameplateKwh : 13.5);
  const isFullRetailNem = result.state.exportCreditRatio >= 0.99;

  const financingLabel =
    input.financingMode === "solar-loan"
      ? "Solar loan"
      : input.financingMode === "tpo-lease"
        ? "Lease / PPA (TPO)"
        : "Cash purchase";
  const scenarioRows: Array<{ label: string; value: string }> = [
    {
      label: "Electric usage",
      value:
        input.usageMode === "monthly-bill"
          ? `$${Math.round(eff.monthlyElectricBillUsd)}/mo bill`
          : `${eff.annualKwhOverride.toLocaleString("en-US")} kWh/yr`,
    },
    ...(input.plannedLoadKwh && input.plannedLoadKwh > 0
      ? [{ label: "Planned load adder", value: `+${input.plannedLoadKwh.toLocaleString("en-US")} kWh/yr` }]
      : []),
    ...(input.systemSizeKwOverride !== undefined
      ? [{ label: "Quoted system size", value: `${input.systemSizeKwOverride} kW DC (fixed)` }]
      : []),
    { label: "Utility rate", value: `${eff.utilityRateCentsKwh}¢/kWh` },
    { label: "Rate inflation", value: `${eff.utilityInflationPct.toFixed(1)}%/yr` },
    { label: "Cash quote", value: `$${eff.cashPricePerWatt}/W DC` },
    {
      label: "Roof factor",
      value:
        input.roofYieldFactorPct !== undefined
          ? `${eff.roofYieldFactorPct}% (tilt studio)`
          : `${eff.roofYieldFactorPct}%`,
    },
    { label: "Peak sun hours", value: `${result.state.peakSunHours} PSH` },
    { label: "Financing", value: financingLabel },
    ...(input.financingMode === "solar-loan"
      ? [
          { label: "Loan terms", value: `${eff.loanAprPct}% APR · ${eff.loanTermYears} yr` },
          {
            label: "Dealer fee",
            value: `${eff.dealerFeePct}% (+$${result.dealerFeeTrapUsd.toLocaleString("en-US")})`,
          },
        ]
      : input.financingMode === "tpo-lease"
        ? [
            { label: "Yr-1 discount", value: `${eff.tpoInitialDiscountPct}%` },
            { label: "Escalator", value: `${eff.tpoAnnualEscalatorPct}%/yr` },
          ]
        : []),
    { label: "Extra rebate", value: `$${eff.extraStateUtilityRebateUsd.toLocaleString("en-US")}` },
    {
      label: "Paired battery",
      value: input.pairedWithBatterySelfConsumption
        ? `${batteryDisplayKwh} kWh (+$${result.batteryAddOnCostUsd.toLocaleString("en-US")})`
        : "No (solar-only)",
    },
    { label: "Legacy 25D compare", value: input.includeLegacy25dCredit ? "On (2025 basis)" : "Off — expired" },
  ];

  const activeSavedBattery =
    savedBattery && savedBattery.recommendedUnitCount > 0 ? savedBattery : null;
  const backedUpLoadLabels = activeSavedBattery
    ? DEFAULT_BACKUP_LOADS.filter((l) => activeSavedBattery.selectedLoadIds.includes(l.id)).map((l) => l.label)
    : [];

  return (
    <div ref={studioTopRef} className="print-sheet">
      {manualCopy}
      {/* Print-only Architectural Audit Sheet Header */}
      <div className="hidden print-only mb-4">
        <div className="flex items-end justify-between gap-6 border-b-2 border-[#14181f] pb-2.5">
          <div>
            <div className="font-mono text-[9px] uppercase tracking-[0.16em] text-[#47505e]">
              VoltPayback · Independent Home Energy Modeling
            </div>
            <div className="mt-1 font-display text-[22px] font-bold leading-tight tracking-[-0.02em]">
              {activeSavedBattery || input.pairedWithBatterySelfConsumption
                ? "Solar + Storage Proposal Audit Sheet"
                : "Solar Proposal Audit Sheet"}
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
      <div>
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Controls Column */}
        <div className="no-print min-w-0 space-y-6 vp-card p-5 sm:p-6 lg:col-span-5 lg:self-start">
          {provenance && (
            <ProvenanceChip
              message={provenance.message}
              actionLabel={provenance.actionLabel}
              tone={provenance.tone}
              onAction={provenance.onAction}
              onDismiss={() => setProvenance(null)}
            />
          )}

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
                  onClick={() => updateInput((p) => ({ ...p, usageMode: "monthly-bill" }))}
                >
                  $/Month
                </button>
                <button
                  type="button"
                  aria-pressed={input.usageMode === "annual-kwh"}
                  onClick={() => updateInput((p) => ({ ...p, usageMode: "annual-kwh" }))}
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
                  onChange={(e) => updateInput((p) => ({ ...p, monthlyElectricBillUsd: Number(e.target.value) }))}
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
                  onChange={(e) => updateInput((p) => ({ ...p, annualKwhOverride: Number(e.target.value) }))}
                  className="vp-field px-3 font-mono-num text-sm"
                />
              </div>
            )}

            {input.plannedLoadKwh !== undefined && input.plannedLoadKwh > 0 && (
              <div className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-[#b8ddd8] bg-[#f0fdfa] px-3 py-1.5 text-xs text-[#115e59]">
                <span className="font-mono-num font-medium">
                  +{input.plannedLoadKwh.toLocaleString("en-US")} kWh/yr planned load included
                </span>
                <button
                  type="button"
                  onClick={() => updateInput((p) => ({ ...p, plannedLoadKwh: undefined }))}
                  className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold underline underline-offset-2"
                >
                  <X className="h-3 w-3" />
                  Remove
                </button>
              </div>
            )}
          </div>

          {input.systemSizeKwOverride !== undefined && (
            <div className="rounded-lg border border-[#f3d199] bg-[#fffbeb] p-3">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="fixed-system-kw" className="vp-label text-[#78350f]">
                  Quoted System Size Override (kW DC)
                </label>
                <button
                  type="button"
                  onClick={() => updateInput((p) => ({ ...p, systemSizeKwOverride: undefined }))}
                  className="font-mono text-[11px] font-semibold text-[#92400e] underline underline-offset-2"
                >
                  Auto-size from usage
                </button>
              </div>
              <input
                id="fixed-system-kw"
                type="number"
                step={0.1}
                min={2.4}
                max={28}
                value={input.systemSizeKwOverride}
                onChange={(e) =>
                  updateInput((p) => ({ ...p, systemSizeKwOverride: Number(e.target.value) }))
                }
                className="mt-1.5 vp-field bg-white px-3 font-mono-num text-sm"
              />
            </div>
          )}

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
                onChange={(e) => updateInput((p) => ({ ...p, utilityRateCentsKwh: Number(e.target.value) }))}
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
                onChange={(e) => updateInput((p) => ({ ...p, cashPricePerWatt: Number(e.target.value) }))}
                className="mt-1.5 vp-field px-3 font-mono-num text-sm"
              />
            </div>
          </div>

          <div>
            <div className="flex items-baseline justify-between gap-2">
              <label htmlFor={input.roofYieldFactorPct !== undefined ? "roof-yield" : "roof-cond"} className="vp-label">
                Roof Orientation &amp; Shading
              </label>
              <a
                href={tiltHandoffHref}
                onClick={() => persistSolarSnapshot(input, result)}
                className="shrink-0 font-mono text-[11px] font-semibold text-[#0f766e] underline underline-offset-2 hover:text-[#115e59]"
              >
                Exact tilt &amp; azimuth →
              </a>
            </div>
            {input.roofYieldFactorPct !== undefined ? (
              <div className="mt-1.5 rounded-lg border border-[#f3d199] bg-[#fffbeb] p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="vp-label text-[#78350f]">Tilt Studio Yield Factor (% of Optimal)</span>
                  <button
                    type="button"
                    onClick={() => updateInput((p) => ({ ...p, roofYieldFactorPct: undefined }))}
                    className="shrink-0 font-mono text-[11px] font-semibold text-[#92400e] underline underline-offset-2"
                  >
                    Use roof presets
                  </button>
                </div>
                <input
                  id="roof-yield"
                  type="number"
                  step={0.1}
                  min={40}
                  max={100}
                  value={input.roofYieldFactorPct}
                  onChange={(e) => updateInput((p) => ({ ...p, roofYieldFactorPct: Number(e.target.value) }))}
                  className="mt-1.5 vp-field bg-white px-3 font-mono-num text-sm"
                />
                <p className="mt-1.5 text-[11px] leading-relaxed text-[#92400e]">
                  Exact tilt and compass-direction capture from the Tilt Angle studio. Shading is not included.
                </p>
              </div>
            ) : (
              <select
                id="roof-cond"
                value={input.roofCondition}
                onChange={(e) => updateInput((p) => ({ ...p, roofCondition: e.target.value as RoofCondition }))}
                className="mt-1.5 vp-field px-3 text-sm"
              >
                {Object.entries(ROOF_FACTORS).map(([key, item]) => (
                  <option key={key} value={key}>
                    {item.label} ({Math.round(item.multiplier * 100)}%)
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Financing & Dealer Fee Section */}
          <div className="space-y-4 border-t border-[#dfd9cc] pt-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="flex items-center gap-2.5 font-display text-base font-bold tracking-[-0.01em] text-[#14181f]">
                <span className="font-mono text-[11px] font-semibold text-[#b45309]">02</span>
                Financing &amp; Dealer Fee
              </h2>
              <span className="vp-eyebrow text-[10px]">2026 Rules</span>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: "cash", label: "Cash", sub: "Best ROI" },
                  { id: "solar-loan", label: "Solar Loan", sub: "Dealer-fee check" },
                  { id: "tpo-lease", label: "Lease / PPA", sub: "48E TPO" },
                ] as Array<{ id: FinancingMode; label: string; sub: string }>
              ).map((mode) => {
                const active = input.financingMode === mode.id;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => updateInput((p) => ({ ...p, financingMode: mode.id }))}
                    className={`vp-choice rounded-lg border px-2 py-2 text-center ${
                      active
                        ? "border-[#14181f] bg-[#14181f] text-white"
                        : "border-[#dfd9cc] bg-[#f7f5f0] text-[#2c333d] hover:border-[#b9b2a2]"
                    }`}
                  >
                    <div className="text-xs font-semibold leading-tight">{mode.label}</div>
                    <div className={`mt-0.5 text-[10px] leading-tight ${active ? "text-[#f59e0b]" : "text-[#646e7d]"}`}>
                      {mode.sub}
                    </div>
                  </button>
                );
              })}
            </div>

            {input.financingMode === "solar-loan" && (
              <div className="space-y-3 rounded-lg border border-[#dfd9cc] bg-[#f7f5f0] p-3.5">
                <div className="grid grid-cols-2 items-end gap-3">
                  <div>
                    <label htmlFor="loan-apr" className="vp-label">
                      Loan APR (%)
                    </label>
                    <input
                      id="loan-apr"
                      type="number"
                      step={0.1}
                      min={0}
                      max={18}
                      value={input.loanAprPct}
                      onChange={(e) => updateInput((p) => ({ ...p, loanAprPct: Number(e.target.value) }))}
                      className="mt-1.5 vp-field bg-white px-3 font-mono-num text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="loan-term" className="vp-label">
                      Term (Years)
                    </label>
                    <select
                      id="loan-term"
                      value={input.loanTermYears}
                      onChange={(e) => updateInput((p) => ({ ...p, loanTermYears: Number(e.target.value) }))}
                      className="mt-1.5 vp-field bg-white px-3 font-mono-num text-sm"
                    >
                      {[10, 12, 15, 20, 25].map((y) => (
                        <option key={y} value={y}>
                          {y} years
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <div className="flex items-baseline justify-between gap-3 text-xs">
                    <span className="font-semibold text-[#14181f]">Hidden Origination / Dealer Fee</span>
                    <span className="font-mono-num text-sm font-bold text-[#b45309]">{input.dealerFeePct}%</span>
                  </div>
                  <input
                    aria-label="Solar Loan Dealer Fee Percent"
                    type="range"
                    min={0}
                    max={38}
                    step={1}
                    value={input.dealerFeePct}
                    onChange={(e) => updateInput((p) => ({ ...p, dealerFeePct: Number(e.target.value) }))}
                    style={rangeStyle(input.dealerFeePct, 0, 38, "#b91c1c")}
                  />
                  <div className="flex justify-between font-mono text-[10px] text-[#646e7d]">
                    <span>0% (Credit Union)</span>
                    <span>15–25% (Typical)</span>
                    <span>38% (Low-APR trap)</span>
                  </div>
                </div>
              </div>
            )}

            {input.financingMode === "tpo-lease" && (
              <div className="grid grid-cols-2 items-end gap-3 rounded-lg border border-[#dfd9cc] bg-[#f7f5f0] p-3.5">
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
                    onChange={(e) => updateInput((p) => ({ ...p, tpoInitialDiscountPct: Number(e.target.value) }))}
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
                    onChange={(e) => updateInput((p) => ({ ...p, tpoAnnualEscalatorPct: Number(e.target.value) }))}
                    className="mt-1.5 vp-field bg-white px-3 font-mono-num text-sm"
                  />
                </div>
              </div>
            )}
          </div>

          {/* 2026 Incentives & Battery Storage Pairing (All 50 States) */}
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
                onChange={(e) => updateInput((p) => ({ ...p, extraStateUtilityRebateUsd: Number(e.target.value) }))}
                className="mt-1.5 vp-field px-3 font-mono-num text-sm"
              />
            </div>

            <div className="space-y-2.5">
              <label className="flex min-h-[44px] cursor-pointer items-start gap-3 rounded-lg border border-[#dfd9cc] bg-[#f7f5f0] p-3 text-xs leading-relaxed text-[#2c333d] transition-colors hover:border-[#c7beab] has-[:checked]:border-[#14181f] has-[:checked]:bg-white">
                <input
                  type="checkbox"
                  checked={input.pairedWithBatterySelfConsumption}
                  onChange={(e) =>
                    updateInput((p) => ({ ...p, pairedWithBatterySelfConsumption: e.target.checked }))
                  }
                  className="mt-0.5 h-4 w-4 accent-[#0f766e]"
                />
                <span>
                  <strong className="text-[#14181f]">
                    {isFullRetailNem
                      ? `Include ${batteryDisplayKwh} kWh Backup Battery (+$${eff.batteryAddOnCostUsd.toLocaleString("en-US")})`
                      : `Add ${batteryDisplayKwh} kWh Battery (+$${eff.batteryAddOnCostUsd.toLocaleString("en-US")})`}
                  </strong>
                  <span className="mt-0.5 block text-[#646e7d]">
                    {isFullRetailNem
                      ? `${result.state.code} offers 1:1 net metering, so battery pairing models storm-backup hardware cost & Year-13 reserve without changing export credit.`
                      : `Includes battery hardware cost & Year-13 reserve; raises ${result.state.code} self-consumption from 42% to 78% (${result.effectiveBlendedRateCents}¢/kWh blended).`}
                  </span>
                </span>
              </label>
              {input.pairedWithBatterySelfConsumption && (
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="battery-addon-cost" className="vp-label">
                      Paired Battery Installed Cost ($)
                    </label>
                    <a
                      href={batteryHandoffHref}
                      onClick={() => persistSolarSnapshot(input, result)}
                      className="font-mono text-[11px] font-semibold text-[#0f766e] underline underline-offset-2 hover:text-[#115e59]"
                    >
                      Size exact kWh →
                    </a>
                  </div>
                  <input
                    id="battery-addon-cost"
                    type="number"
                    min={0}
                    max={45000}
                    step={500}
                    value={input.batteryAddOnCostUsd ?? DEFAULT_BATTERY_ADDON_USD}
                    onChange={(e) =>
                      updateInput((p) => ({ ...p, batteryAddOnCostUsd: Number(e.target.value) }))
                    }
                    className="mt-1.5 vp-field px-3 font-mono-num text-sm"
                  />
                </div>
              )}
            </div>

            <label className="flex min-h-[44px] cursor-pointer items-start gap-3 rounded-lg border border-[#dfd9cc] bg-[#f7f5f0] p-3 text-xs leading-relaxed text-[#2c333d] transition-colors hover:border-[#c7beab] has-[:checked]:border-[#14181f] has-[:checked]:bg-white">
              <input
                type="checkbox"
                checked={input.includeLegacy25dCredit}
                onChange={(e) => updateInput((p) => ({ ...p, includeLegacy25dCredit: e.target.checked }))}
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
        <div
          id="solar-results"
          tabIndex={-1}
          className="min-w-0 scroll-mt-24 space-y-5 outline-none lg:col-span-7 print:space-y-4"
        >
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
                  {eff.utilityRateCentsKwh}¢/kWh · {result.state.peakSunHours} peak sun hrs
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
                onClick={() => {
                  trackEvent("result_action", { tool: "solar-payback", action: "print" });
                  window.print();
                }}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#b45309] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#92400e] sm:flex-none"
              >
                <Printer className="h-3.5 w-3.5" />
                Print / PDF Audit
              </button>
            </div>
          </div>

          {/* Primary KPI Telemetry Grid */}
          <div ref={kpiGridRef} className="vp-kpi-grid grid-cols-2 lg:grid-cols-4 print:grid-cols-4">
            <div className="vp-card p-4">
              <div className="vp-kpi-label">System Size</div>
              <div className="vp-kpi-value text-[#14181f]">
                {result.recommendedSystemKw} kW
              </div>
              <div className="vp-kpi-sub">
                {formatPanelCount(result.panelCount)} × {PANEL_WATTAGE} W · {result.targetOffsetPct}% offset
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
                      ? `Solar $${result.solarOnlyCashCostUsd.toLocaleString("en-US")} + Bat $${result.batteryAddOnCostUsd.toLocaleString("en-US")}`
                      : `Gross $${result.grossCashCostUsd.toLocaleString("en-US")}`}
              </div>
            </div>

            <div className="vp-card p-4">
              <div className="vp-kpi-label">Payback Period</div>
              <div className="vp-kpi-value text-[#b45309]">
                {formatPaybackYears(result.paybackYears)}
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
                vs ${result.utilityCostWithoutSolar25YrUsd.toLocaleString("en-US")} utility
              </div>
            </div>
          </div>

          {/* Panel count readout */}
          <p
            data-testid="panel-count"
            className="no-print rounded-[10px] border border-[#dfd9cc] bg-white px-4 py-3 text-sm leading-relaxed text-[#2c333d]"
          >
            <span className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.1em] text-[#0f766e]">
              How many panels
            </span>
            <span className="mt-1 block">
              <strong className="font-mono-num font-bold text-[#14181f]">
                {formatPanelCount(result.panelCount)}
              </strong>{" "}
              at {PANEL_WATTAGE} W each for a {result.recommendedSystemKw} kW system, producing about{" "}
              {result.year1ProductionKwh.toLocaleString("en-US")} kWh in year 1 against{" "}
              {result.annualUsageKwh.toLocaleString("en-US")} kWh/yr of use. Higher-wattage panels need
              fewer modules for the same kW.
            </span>
          </p>

          {/* Dealer Fee Trap Warning Banner */}
          {result.dealerFeeWarning && (
            <div className="flex items-start gap-3 rounded-[10px] border border-[#f5c2c2] border-l-[3px] border-l-[#b91c1c] bg-[#fef2f2] p-4 text-sm text-[#7f1d1d]">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#b91c1c]" />
              <p className="leading-relaxed">{result.dealerFeeWarning}</p>
            </div>
          )}

          {/* 25-Year Cumulative Cash Flow Chart */}
          <SolarCashFlowChart
            schedule={result.schedule}
            paybackYears={result.paybackYears}
            initialOutlayUsd={input.financingMode === "cash" ? result.netCashCostUsd : 0}
          />

          {/* State Incentives & Breakdown */}
          <div className="grid gap-4 md:grid-cols-2">
            <div className="vp-card p-5">
              <div className="flex items-center gap-2 font-mono text-[10.5px] font-semibold uppercase tracking-[0.12em] text-[#0f766e]">
                <Info className="h-3.5 w-3.5" />
                {result.state.name} 2026 Incentives
              </div>
              <p className="mt-2.5 text-sm leading-relaxed text-[#2c333d]">{result.state.incentiveSummary}</p>
              <dl className="mt-4 space-y-2 border-t border-[#efece4] pt-3 text-xs">
                <div className="vp-leader">
                  <dt>State Solar Tax Credit</dt>
                  <dd className="font-mono-num font-semibold text-[#14181f]">
                    ${result.stateTaxCreditUsd.toLocaleString("en-US")}
                  </dd>
                </div>
                <div className="vp-leader">
                  <dt>Estimated Year-1 SREC Income</dt>
                  <dd className="font-mono-num font-semibold text-[#0f766e]">
                    ${(result.schedule[0]?.srecRevenueUsd ?? 0).toLocaleString("en-US")}/yr
                  </dd>
                </div>
                <div className="vp-leader">
                  <dt>Federal 25D Credit (Owned 2026)</dt>
                  <dd className="font-mono-num font-semibold text-[#646e7d]">
                    {input.includeLegacy25dCredit
                      ? `$${result.legacyFederalCreditUsd.toLocaleString("en-US")} (2025 basis)`
                      : "$0 (Expired 12/31/25)"}
                  </dd>
                </div>
              </dl>
            </div>

            <div className="vp-card p-5">
              <div className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.12em] text-[#b45309]">
                System &amp; Production Telemetry
              </div>
              <dl className="mt-3 space-y-2 text-xs">
                <div className="vp-leader">
                  <dt className="text-[#646e7d]">Estimated Annual Usage</dt>
                  <dd className="font-mono-num font-semibold text-[#14181f]">
                    {result.annualUsageKwh.toLocaleString("en-US")} kWh/yr
                  </dd>
                </div>
                <div className="vp-leader">
                  <dt className="text-[#646e7d]">Year-1 Solar Generation</dt>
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

      {/* Contextual Solar -> Battery Handoff Dock (in normal flow, server-rendered # fragment href) */}
      <div className="no-print mt-5 flex flex-col gap-3 rounded-[10px] border border-[#dfd9cc] bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#b8ddd8] bg-[#f0fdfa] text-[#0f766e]">
            <BatteryCharging className="h-4.5 w-4.5" />
          </div>
          <div className="min-w-0">
            <div className="font-display text-sm font-bold text-[#14181f]">
              Continue to Home Battery Backup &amp; TOU Sizing
            </div>
            <p className="mt-0.5 text-xs leading-relaxed text-[#47505e]">
              Carries your {result.state.code} tariff ({stateTou.peakCents}¢ peak / {stateTou.offPeakCents}¢ off-peak),{" "}
              {result.recommendedSystemKw} kW array, and {wholeHomeDailyKwh} kWh/day load into Studio 02—then returns the
              sized battery cost straight back into this 25-year model.
            </p>
            {activeSavedBattery && (
              <div className="mt-1.5 inline-flex flex-wrap items-center gap-1.5 rounded-md border border-[#b8ddd8] bg-[#f0fdfa] px-2 py-0.5 font-mono text-[11px] font-medium text-[#115e59]">
                <span>
                  Saved in audit sheet: {activeSavedBattery.recommendedNameplateKwh} kWh ({activeSavedBattery.recommendedUnitCount}×
                  13.5 kWh · ${activeSavedBattery.netInstalledCostUsd.toLocaleString("en-US")} net)
                </span>
              </div>
            )}
          </div>
        </div>
        <a
          href={batteryHandoffHref}
          onClick={() => persistSolarSnapshot(input, result)}
          className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[#14181f] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#272f3d]"
        >
          <span>Size Battery Backup for {result.recommendedSystemKw} kW Array</span>
          <ArrowRight className="h-3.5 w-3.5 text-[#f59e0b]" />
        </a>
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

        {/* Print-only Merged Sized Battery Storage Section (when saved in vp_job_v1) */}
        {activeSavedBattery && (
          <div className="hidden print-only vp-card p-4 print-break-inside-avoid">
            <div className="flex items-baseline justify-between border-b border-[#14181f] pb-1.5">
              <div className="font-mono text-[9.5px] font-semibold uppercase tracking-[0.14em] text-[#0f766e]">
                Paired Battery Backup &amp; TOU Storage Specification ({activeSavedBattery.stateCode})
              </div>
              <div className="font-mono text-[9.5px] text-[#47505e]">
                {activeSavedBattery.scope === "whole-home" ? "Whole-Home Backup" : "Critical Loads Panel"}
              </div>
            </div>
            <dl className="mt-2 grid grid-cols-3 gap-x-6 text-[10.5px]">
              <div className="flex justify-between border-b border-[#dfd9cc] py-1">
                <dt className="text-[#47505e]">Recommended Bank</dt>
                <dd className="font-mono-num font-semibold">
                  {activeSavedBattery.recommendedNameplateKwh} kWh ({activeSavedBattery.recommendedUnitCount}× 13.5)
                </dd>
              </div>
              <div className="flex justify-between border-b border-[#dfd9cc] py-1">
                <dt className="text-[#47505e]">Continuous / Surge</dt>
                <dd className="font-mono-num font-semibold">
                  {activeSavedBattery.continuousInverterKw} kW / {activeSavedBattery.peakSurgeKw} kW
                </dd>
              </div>
              <div className="flex justify-between border-b border-[#dfd9cc] py-1">
                <dt className="text-[#47505e]">Outage Autonomy</dt>
                <dd className="font-mono-num font-semibold">{activeSavedBattery.autonomyDays} days</dd>
              </div>
              <div className="flex justify-between border-b border-[#dfd9cc] py-1">
                <dt className="text-[#47505e]">Net Installed Cost</dt>
                <dd className="font-mono-num font-semibold">
                  ${activeSavedBattery.netInstalledCostUsd.toLocaleString("en-US")}
                </dd>
              </div>
              <div className="flex justify-between border-b border-[#dfd9cc] py-1">
                <dt className="text-[#47505e]">TOU Tariff Modeled</dt>
                <dd className="font-mono-num font-semibold">
                  {activeSavedBattery.touPeakCentsKwh}¢ / {activeSavedBattery.touOffPeakCentsKwh}¢
                </dd>
              </div>
              <div className="flex justify-between border-b border-[#dfd9cc] py-1">
                <dt className="text-[#47505e]">Est. TOU Arbitrage</dt>
                <dd className="font-mono-num font-semibold">
                  ${activeSavedBattery.touAnnualSavingsUsd.toLocaleString("en-US")}/yr
                </dd>
              </div>
            </dl>
            {backedUpLoadLabels.length > 0 && (
              <p className="mt-1.5 text-[9.5px] leading-snug text-[#47505e]">
                <span className="font-semibold text-[#14181f]">Backed-up circuits:</span>{" "}
                {backedUpLoadLabels.join(" · ")}
              </p>
            )}
          </div>
        )}

        {/* Print-only Merged Forensic Installer Quote Audit (when saved in vp_job_v1) */}
        {savedAudit && (
          <div className="hidden print-only vp-card p-4 print-break-inside-avoid">
            <div className="flex items-baseline justify-between border-b border-[#14181f] pb-1.5">
              <div className="font-mono text-[9.5px] font-semibold uppercase tracking-[0.14em] text-[#b45309]">
                Audited Installer Quote Findings ({savedAudit.stateCode})
              </div>
              <div className="font-mono text-[9.5px] font-semibold text-[#14181f]">
                {savedAudit.verdictHeadline}
              </div>
            </div>
            <p className="mt-1.5 text-[10px] leading-snug text-[#2c333d]">{savedAudit.summary}</p>
            {savedAudit.redFlags.length > 0 && (
              <div className="mt-2">
                <div className="font-mono text-[9px] font-semibold uppercase tracking-[0.12em] text-[#b91c1c]">
                  Flagged items ({savedAudit.redFlags.length})
                </div>
                <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[9.5px] leading-snug text-[#14181f]">
                  {savedAudit.redFlags.map((flag, i) => (
                    <li key={i}>{flag}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {/* Print-only audit sign-off block */}
        <div className="hidden print-only print-break-inside-avoid">
          <div className="grid grid-cols-2 gap-6 border-t-2 border-[#14181f] pt-2.5 text-[9.5px] leading-snug text-[#47505e]">
            <div>
              <div className="font-mono text-[9px] font-semibold uppercase tracking-[0.14em] text-[#14181f]">
                Ask the installer before signing
              </div>
              <ol className="mt-1 list-decimal space-y-0.5 pl-3.5">
                {(savedAudit?.negotiationQuestions.length
                  ? savedAudit.negotiationQuestions
                  : [
                      "Zero-dealer-fee cash price in $/W DC, in writing.",
                      "Loan principal vs cash price — the difference is the dealer fee.",
                      "Year-1 kWh production guarantee and the net-metering tariff assumed.",
                      "Which 2026 incentives are assumed; owned-system Section 25D expired 12/31/2025.",
                    ]
                ).map((q, idx) => (
                  <li key={idx}>{q}</li>
                ))}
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

      {/* Mobile sticky result bar: live payback, 25-year net and panel count while editing inputs */}
      <JumpLink
        targetId="solar-results"
        data-testid="mobile-result-bar"
        aria-label={`Jump to full results. Payback ${formatPaybackYears(result.paybackYears)}, 25-year net savings ${formatSignedUsd(result.netSavings25YrUsd)}, ${formatPanelCount(result.panelCount)}.`}
        aria-hidden={kpisInView ? true : undefined}
        tabIndex={kpisInView ? -1 : undefined}
        className={`no-print sticky bottom-3 z-30 mt-4 flex min-h-[56px] items-center gap-3 rounded-xl border border-[#374151] bg-[#14181f] px-3.5 py-2 text-white shadow-[0_12px_28px_-12px_rgba(20,24,31,0.85)] transition-opacity duration-200 lg:hidden ${
          kpisInView ? "pointer-events-none opacity-0" : "opacity-100"
        }`}
      >
        <span className="grid min-w-0 flex-1 grid-cols-[1fr_1.25fr_0.8fr] gap-x-3">
          <span className="min-w-0">
            <span className="block font-mono text-[9.5px] uppercase tracking-[0.08em] text-[#a8b0bc]">Payback</span>
            <span data-testid="bar-payback" className="block truncate font-mono-num text-[15px] font-bold text-[#f59e0b]">
              {formatPaybackYears(result.paybackYears)}
            </span>
          </span>
          <span className="min-w-0">
            <span className="block font-mono text-[9.5px] uppercase tracking-[0.08em] text-[#a8b0bc]">25-yr net</span>
            <span
              data-testid="bar-net"
              className={`block truncate font-mono-num text-[15px] font-bold ${
                result.netSavings25YrUsd >= 0 ? "text-[#34d399]" : "text-[#fca5a5]"
              }`}
            >
              {formatSignedUsd(result.netSavings25YrUsd)}
            </span>
          </span>
          <span className="min-w-0">
            <span className="block font-mono text-[9.5px] uppercase tracking-[0.08em] text-[#a8b0bc]">Panels</span>
            <span data-testid="bar-panels" className="block truncate font-mono-num text-[15px] font-bold text-white">
              {result.panelCount}
            </span>
          </span>
        </span>
        <ArrowDown className="h-4 w-4 shrink-0 text-[#f59e0b]" aria-hidden="true" />
      </JumpLink>
      </div>

      {/* Inline Forensic AI Solar Quote Audit */}
      <SolarQuoteAuditWidget
        defaultStateCode={input.stateCode}
        onApplyAudit={handleApplyAudit}
        onAuditComplete={handleAuditComplete}
      />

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
