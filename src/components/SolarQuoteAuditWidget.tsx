"use client";

import { AlertTriangle, ArrowUpRight, Check, CheckCircle2, FileUp, ShieldAlert, Sparkles } from "lucide-react";
import { useState, type ChangeEvent } from "react";
import { ALL_STATES } from "@/lib/energy/benchmarks";
import { saveAuditedQuoteSnapshot } from "@/lib/job";
import type { SolarQuoteAuditResult } from "@/lib/quote-audit";

const SAMPLE_QUOTE =
  "9.2 kW DC Solar Proposal (22x 415W panels + microinverters). Total financed contract price: $38,600 at 3.99% APR for 25 years. Cash option: $28,500. Estimated Year 1 production: 16,400 kWh/yr. Sales summary deducts a 30% Federal Solar Tax Credit ($11,580) to show 'net cost $27,020'.";

const MAX_UPLOAD_BYTES = 3_100_000;

const SOURCE_LABELS: Record<SolarQuoteAuditResult["source"], string> = {
  "vision-audit": "Image Audit",
  "text-audit": "Quote Audit",
  "benchmark-fallback": "Benchmark Audit",
};

export function SolarQuoteAuditWidget({
  defaultStateCode = "CA",
  onApplyAudit,
  onAuditComplete,
}: {
  defaultStateCode?: string;
  onApplyAudit?: (audit: SolarQuoteAuditResult) => void;
  onAuditComplete?: (audit: SolarQuoteAuditResult) => void;
}) {
  const [overrideStateCode, setOverrideStateCode] = useState<string | null>(null);
  const stateCode = overrideStateCode ?? defaultStateCode;
  const [quoteText, setQuoteText] = useState("");
  const [imageBase64, setImageBase64] = useState<string | null>(null);
  const [imageMediaType, setImageMediaType] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SolarQuoteAuditResult | null>(null);
  const [applied, setApplied] = useState(false);


  function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    setError(null);
    const file = e.target.files?.[0];
    if (!file) {
      setImageBase64(null);
      setImageMediaType(null);
      setFileName(null);
      return;
    }
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setImageBase64(null);
      setImageMediaType(null);
      setFileName(null);
      e.target.value = "";
      setError("Please upload a JPEG, PNG, or WebP screenshot of your solar quote or electric bill.");
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setImageBase64(null);
      setImageMediaType(null);
      setFileName(null);
      e.target.value = "";
      setError("Image is over 3.1 MB. Crop to the pricing table or compress before uploading.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === "string" ? reader.result : "";
      const commaIdx = dataUrl.indexOf(",");
      if (commaIdx === -1) return;
      setImageBase64(dataUrl.slice(commaIdx + 1));
      setImageMediaType(file.type);
      setFileName(file.name);
    };
    reader.readAsDataURL(file);
  }

  async function runAudit() {
    if (!quoteText.trim() && !imageBase64) {
      setError("Paste your installer quote details or attach a proposal screenshot first.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/ai/solar-quote-audit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          stateCode,
          quoteText,
          ...(imageBase64 && imageMediaType ? { imageBase64, imageMediaType } : {}),
        }),
      });
      const contentType = res.headers.get("content-type") ?? "";
      const isJson = contentType.includes("application/json");
      const json = isJson
        ? ((await res.json()) as SolarQuoteAuditResult & { error?: string })
        : null;
      if (!res.ok || !json) {
        if (res.status === 413) {
          setError("Image payload exceeds the 3.1 MB limit. Crop or compress your screenshot and try again.");
        } else {
          setError(json?.error || "Unable to audit quote right now. Please try again.");
        }
        return;
      }
      setResult(json);
      setApplied(false);
      saveAuditedQuoteSnapshot(json);
      onAuditComplete?.(json);
    } catch {
      setError("Network error while auditing quote. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section
      id="quote-audit"
      className="no-print mt-12 vp-card p-5 sm:p-7"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#fef3c7] px-3 py-1 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#92400e]">
            <Sparkles className="h-3.5 w-3.5" />
            AI Forensic Solar Quote Auditor
          </span>
          <h2 className="mt-2 font-display text-xl font-bold tracking-tight text-[#14181f]">
            Audit Your Solar Proposal or Utility Bill for Hidden Dealer Fees
          </h2>
          <p className="mt-1 text-sm text-[#47505e]">
            Paste an installer quote or upload a proposal screenshot. We benchmark $/W against your
            state cash rate, detect hidden 15–35% loan dealer fees, flag expired 2025 federal tax
            credit pitches, and generate 4 negotiation questions.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setQuoteText(SAMPLE_QUOTE);
            setOverrideStateCode("CA");
          }}
          className="min-h-[44px] rounded-lg border border-[#dfd9cc] bg-[#f7f5f0] px-3.5 py-2 text-xs font-semibold text-[#14181f] hover:border-[#d97706]"
        >
          Load Sample Dealer-Fee Quote
        </button>
      </div>

      <div className="mt-5 grid gap-4 md:grid-cols-3">
        <div>
          <label htmlFor="audit-state" className="vp-label">
            Install State
          </label>
          <select
            id="audit-state"
            value={stateCode}
            onChange={(e) => setOverrideStateCode(e.target.value)}
            className="mt-1.5 vp-field px-3 text-sm font-medium text-[#14181f]"
          >
            {ALL_STATES.map((s) => (
              <option key={s.code} value={s.code}>
                {s.name} ({s.code}) — ${s.benchmarkCashPricePerWatt.toFixed(2)}/W cash avg
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-2">
          <label htmlFor="audit-file" className="vp-label">
            Optional Proposal / Utility Bill Image (JPEG, PNG, WebP ≤ 3.1 MB)
          </label>
          <div className="mt-1.5 flex flex-wrap items-center gap-3">
            <label
              htmlFor="audit-file"
              className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border border-dashed border-[#c7beab] bg-[#f7f5f0] px-4 py-2 text-sm font-medium text-[#14181f] hover:border-[#d97706]"
            >
              <FileUp className="h-4 w-4 text-[#b45309]" />
              <span>{fileName ? `Attached: ${fileName}` : "Upload Quote Screenshot or Electric Bill"}</span>
              <input
                id="audit-file"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleFileChange}
                className="sr-only"
              />
            </label>
            {fileName && (
              <button
                type="button"
                onClick={() => {
                  setImageBase64(null);
                  setImageMediaType(null);
                  setFileName(null);
                }}
                className="min-h-[44px] px-2 text-xs font-semibold text-[#b91c1c] underline"
              >
                Remove image
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="mt-4">
        <label htmlFor="audit-quote-text" className="vp-label">
          Paste Solar Quote Details (kW size, cash vs loan total, APR, Year-1 kWh, incentives)
        </label>
        <textarea
          id="audit-quote-text"
          rows={4}
          value={quoteText}
          onChange={(e) => setQuoteText(e.target.value)}
          placeholder="Example: 8.8 kW system, $34,900 financed at 4.49% APR (cash price $26,800), estimated 13,500 kWh/yr..."
          className="mt-1.5 w-full rounded-lg border border-[#dfd9cc] bg-[#f7f5f0] p-3 text-sm text-[#14181f] focus:border-[#d97706] focus:bg-white focus:outline-none"
        />
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-[#646e7d]">
          Processed transiently to compute your audit; VoltPayback never stores or resells uploaded
          proposals or utility bills.
        </p>
        <button
          type="button"
          onClick={runAudit}
          disabled={loading}
          className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-[#14181f] px-5 py-2.5 text-sm font-semibold text-white shadow-[inset_0_-2px_0_#d97706] transition-colors hover:bg-[#272f3d] disabled:opacity-60 sm:w-auto"
        >
          <Sparkles className="h-4 w-4 text-[#f59e0b]" />
          {loading ? "Auditing Quote..." : "Run Forensic Quote Audit"}
        </button>
      </div>

      {error && (
        <div role="alert" className="mt-4 rounded-lg border border-[#fecaca] bg-[#fef2f2] p-3 text-sm text-[#991b1b]">
          {error}
        </div>
      )}

      {result && (
        <div className="mt-6 rounded-xl border border-[#dfd9cc] bg-[#f7f5f0] p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-2">
              {result.verdict === "high-markup-trap" ? (
                <ShieldAlert className="h-5 w-5 text-[#b91c1c]" />
              ) : result.verdict === "negotiate-carefully" ? (
                <AlertTriangle className="h-5 w-5 text-[#d97706]" />
              ) : (
                <CheckCircle2 className="h-5 w-5 text-[#0f766e]" />
              )}
              <h3 className="font-display text-lg font-bold text-[#14181f]">{result.verdictHeadline}</h3>
            </div>
            <span className="rounded-md bg-white px-2.5 py-1 font-mono text-[11px] uppercase text-[#47505e] border border-[#dfd9cc]">
              {SOURCE_LABELS[result.source] ?? "Quote Audit"}
            </span>
          </div>

          <p className="mt-2 text-sm leading-relaxed text-[#2c333d]">{result.summary}</p>

          {onApplyAudit && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#f3d199] bg-[#fffbeb] p-3.5">
              <div className="text-xs leading-relaxed text-[#78350f]">
                <strong className="font-semibold text-[#14181f]">Apply to 25-Year Payback Model:</strong>{" "}
                Loads{" "}
                {result.extracted.systemSizeKw !== null ? `${result.extracted.systemSizeKw} kW DC, ` : ""}
                {result.extracted.pricePerWattUsd !== null ? `${result.extracted.pricePerWattUsd.toFixed(2)}/W, ` : ""}
                {result.extracted.estimatedDealerFeePct !== null
                  ? `${result.extracted.estimatedDealerFeePct}% dealer fee`
                  : "extracted quote terms"}{" "}
                directly into the calculator above and attaches these red flags to your Print / PDF audit sheet.
              </div>
              <button
                type="button"
                onClick={() => {
                  onApplyAudit(result);
                  setApplied(true);
                  window.setTimeout(() => setApplied(false), 3000);
                }}
                className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[#b45309] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#92400e]"
              >
                {applied ? (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    Loaded into Payback Model
                  </>
                ) : (
                  <>
                    <ArrowUpRight className="h-3.5 w-3.5" />
                    {result.extracted.systemSizeKw !== null
                      ? `Load Audited ${result.extracted.systemSizeKw} kW Quote into Payback Model`
                      : "Load Audited Quote into Payback Model"}
                  </>
                )}
              </button>
            </div>
          )}

          <div className="mt-4 vp-kpi-grid grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-[#dfd9cc] bg-white p-3">
              <div className="vp-kpi-label">Quoted $/Watt</div>
              <div className="mt-1 font-mono-num text-lg font-bold text-[#14181f]">
                {result.extracted.pricePerWattUsd !== null
                  ? `$${result.extracted.pricePerWattUsd.toFixed(2)}/W`
                  : "N/A"}
              </div>
              <div className="text-xs text-[#646e7d]">
                {result.stateCode} cash avg: ${result.extracted.stateBenchmarkPpwUsd.toFixed(2)}/W
              </div>
            </div>

            <div className="rounded-lg border border-[#dfd9cc] bg-white p-3">
              <div className="vp-kpi-label">Est. Dealer Fee</div>
              <div
                className={`mt-1 font-mono-num text-lg font-bold ${
                  (result.extracted.estimatedDealerFeePct ?? 0) >= 14 ? "text-[#b91c1c]" : "text-[#0f766e]"
                }`}
              >
                {result.extracted.estimatedDealerFeeUsd !== null
                  ? `$${result.extracted.estimatedDealerFeeUsd.toLocaleString("en-US")} (${result.extracted.estimatedDealerFeePct}%)`
                  : "None detected"}
              </div>
              <div className="text-xs text-[#646e7d]">
                {result.extracted.loanAprPct !== null ? `Quoted APR: ${result.extracted.loanAprPct}%` : "Cash or unspecified APR"}
              </div>
            </div>

            <div className="rounded-lg border border-[#dfd9cc] bg-white p-3">
              <div className="vp-kpi-label">NREL Yield Check</div>
              <div className="mt-1 font-mono-num text-lg font-bold text-[#14181f]">
                {result.extracted.estimatedAnnualKwh !== null
                  ? `${result.extracted.estimatedAnnualKwh.toLocaleString("en-US")} kWh`
                  : "Not stated"}
              </div>
              <div className="text-xs text-[#646e7d]">
                {result.extracted.nrelExpectedKwh
                  ? `NREL baseline: ${result.extracted.nrelExpectedKwh.toLocaleString("en-US")} kWh`
                  : "Add kW DC to check"}
              </div>
            </div>

            <div className="rounded-lg border border-[#dfd9cc] bg-white p-3">
              <div className="vp-kpi-label">2026 Tax Credit Flag</div>
              <div
                className={`mt-1 font-mono-num text-sm font-bold ${
                  result.extracted.mentionsExpiredFederal25d ? "text-[#b91c1c]" : "text-[#0f766e]"
                }`}
              >
                {result.extracted.mentionsExpiredFederal25d
                  ? "Expired 25D Cited!"
                  : "No 25D Overstatement"}
              </div>
              <div className="text-xs text-[#646e7d]">IRS FS-2025-05 / P.L. 119-21</div>
            </div>
          </div>

          <p className="mt-3 text-xs text-[#47505e]">{result.extracted.offsetRealismNote}</p>

          {result.redFlags.length > 0 && (
            <div className="mt-4 rounded-lg border border-[#fecaca] bg-white p-4">
              <h4 className="font-mono text-xs font-bold uppercase tracking-wider text-[#b91c1c]">
                Audit Red Flags ({result.redFlags.length})
              </h4>
              <ul className="mt-2 space-y-1.5 text-sm text-[#14181f]">
                {result.redFlags.map((flag, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#b91c1c]" />
                    <span>{flag}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="mt-4 rounded-lg border border-[#dfd9cc] bg-white p-4">
            <h4 className="font-mono text-xs font-bold uppercase tracking-wider text-[#0f766e]">
              4 Sharp Questions to Ask Your Installer Before Signing
            </h4>
            <ol className="mt-2 space-y-2 text-sm text-[#14181f]">
              {result.negotiationQuestions.map((q, i) => (
                <li key={i} className="flex items-start gap-2.5">
                  <span className="font-mono text-xs font-bold text-[#b45309]">0{i + 1}.</span>
                  <span>{q}</span>
                </li>
              ))}
            </ol>
          </div>
        </div>
      )}
    </section>
  );
}
