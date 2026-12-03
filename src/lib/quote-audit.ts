import { getStateBenchmark } from "./energy/benchmarks";
import { NREL_PERFORMANCE_RATIO } from "./energy/solar-payback";

export type QuoteVerdict = "fair-benchmark" | "negotiate-carefully" | "high-markup-trap";

export interface SolarQuoteAuditResult {
  source: "claude-vision" | "claude-text" | "deterministic-fallback";
  stateCode: string;
  stateName: string;
  verdict: QuoteVerdict;
  verdictHeadline: string;
  extracted: {
    systemSizeKw: number | null;
    quotedTotalUsd: number | null;
    cashPriceUsd: number | null;
    pricePerWattUsd: number | null;
    stateBenchmarkPpwUsd: number;
    ppwDeltaPct: number | null;
    estimatedAnnualKwh: number | null;
    nrelExpectedKwh: number | null;
    offsetRealismNote: string;
    loanAprPct: number | null;
    estimatedDealerFeePct: number | null;
    estimatedDealerFeeUsd: number | null;
    mentionsExpiredFederal25d: boolean;
  };
  redFlags: string[];
  negotiationQuestions: string[];
  summary: string;
  temporarilyUnavailable?: boolean;
}

function roundTo(val: number, decimals = 2): number {
  const f = 10 ** decimals;
  return Math.round(val * f) / f;
}

export function extractSystemSizeKw(text: string): number | null {
  const regex = /(\d{1,2}(?:\.\d{1,3})?)\s*kW(?!h)\b(?:\s*DC)?/gi;
  let bestVal: number | null = null;
  let bestScore = -1;
  for (const m of text.matchAll(regex)) {
    const val = Number(m[1]);
    if (!Number.isFinite(val) || val < 1 || val > 100) continue;
    const idx = m.index ?? 0;
    const windowText = text.slice(Math.max(0, idx - 32), Math.min(text.length, idx + m[0].length + 32));
    let score = 1;
    if (/\bDC\b/i.test(m[0]) || /\b(solar|system|array|panels?|pv)\b/i.test(windowText)) score += 3;
    if (/\b(inverter|battery|backup|storage|charger)\b/i.test(windowText) && !/\bDC\b/i.test(m[0])) score -= 1;
    if (score > bestScore) {
      bestScore = score;
      bestVal = val;
    }
  }
  return bestVal;
}

const CREDIT_25D_REGEX = /(?:30%\s*federal|federal\s*(?:solar\s*)?tax\s*credit|section\s*25D|\b25D\b|ITC\s*credit)/gi;
const NEGATED_25D_PREFIX = /(?:do\s+not|don't|does\s+not|doesn't|no\s+longer|without|excludes?|excluding|not\s+eligible\s+for|no\s+)[^.\n;]{0,40}$/i;
const NEGATED_25D_SUFFIX = /^[^.\n;]{0,36}(?:expired|ended|not\s+available|no\s+longer|excluded|not\s+included|\$0)/i;

export function detectExpired25dMention(text: string): boolean {
  for (const m of text.matchAll(CREDIT_25D_REGEX)) {
    const idx = m.index ?? 0;
    const before = text.slice(Math.max(0, idx - 48), idx);
    const after = text.slice(idx + m[0].length, Math.min(text.length, idx + m[0].length + 48));
    if (NEGATED_25D_PREFIX.test(before) || NEGATED_25D_SUFFIX.test(after)) {
      continue;
    }
    return true;
  }
  return false;
}

export function extractNumberMatch(text: string, regex: RegExp): number | null {
  const m = text.match(regex);
  if (!m) return null;
  const raw = (m[1] ?? "").replace(/,/g, "");
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function buildDeterministicSolarAudit(params: {
  quoteText: string;
  stateCode: string;
  systemSizeKw?: number | null;
  quotedTotalUsd?: number | null;
  cashPriceUsd?: number | null;
  estimatedAnnualKwh?: number | null;
  loanAprPct?: number | null;
  mentionsExpiredFederal25d?: boolean;
  aiRedFlags?: string[];
  aiQuestions?: string[];
  aiSummary?: string;
  source?: SolarQuoteAuditResult["source"];
  temporarilyUnavailable?: boolean;
}): SolarQuoteAuditResult {
  const state = getStateBenchmark(params.stateCode);
  const text = params.quoteText || "";

  const kw = params.systemSizeKw ?? extractSystemSizeKw(text);

  const quotedTotal =
    params.quotedTotalUsd ??
    extractNumberMatch(text, /(?:total|contract|financed|loan|gross|system\s*price|quote)[^$\n]{0,24}\$\s*([\d,]{4,7})/i) ??
    extractNumberMatch(text, /\$\s*([\d,]{5,7})/);

  const cashPrice =
    params.cashPriceUsd ??
    extractNumberMatch(text, /cash\s*(?:price|cost|discount)?[^$\n]{0,20}\$\s*([\d,]{4,7})/i);

  const annualKwh =
    params.estimatedAnnualKwh ??
    extractNumberMatch(text, /([\d,]{4,6})\s*kWh(?:\s*(?:\/|\s*per\s*)?(?:yr|year|annually))?/i);

  const apr =
    params.loanAprPct ??
    extractNumberMatch(text, /(\d{1,2}(?:\.\d{1,2})?)\s*%\s*(?:APR|interest|loan)/i);

  const mentions25d = Boolean(params.mentionsExpiredFederal25d) || detectExpired25dMention(text);

  const ppw =
    kw && quotedTotal ? roundTo(quotedTotal / (kw * 1000), 2) : null;

  const ppwDeltaPct =
    ppw !== null ? roundTo(((ppw - state.benchmarkCashPricePerWatt) / state.benchmarkCashPricePerWatt) * 100, 1) : null;

  // Estimate dealer fee either from explicit cash vs financed gap or from suspiciously low APR (<5.5%) + inflated $/W
  let dealerFeeUsd: number | null = null;
  let dealerFeePct: number | null = null;
  if (quotedTotal && cashPrice && quotedTotal > cashPrice * 1.04) {
    dealerFeeUsd = Math.round(quotedTotal - cashPrice);
    dealerFeePct = roundTo((dealerFeeUsd / quotedTotal) * 100, 1);
  } else if (kw && quotedTotal && apr !== null && apr <= 5.5 && ppw !== null && ppw > state.benchmarkCashPricePerWatt * 1.15) {
    const benchmarkCash = kw * 1000 * state.benchmarkCashPricePerWatt;
    dealerFeeUsd = Math.max(0, Math.round(quotedTotal - benchmarkCash));
    dealerFeePct = roundTo((dealerFeeUsd / quotedTotal) * 100, 1);
  }

  const nrelExpectedKwh = kw ? Math.round(kw * state.peakSunHours * 365 * NREL_PERFORMANCE_RATIO) : null;
  let offsetRealismNote = "Provide system size (kW DC) and Year-1 kWh estimate to benchmark against NREL PVWatts.";
  if (annualKwh && nrelExpectedKwh) {
    const ratio = annualKwh / nrelExpectedKwh;
    if (ratio > 1.18) {
      offsetRealismNote = `Quoted ${annualKwh.toLocaleString("en-US")} kWh/yr is ${Math.round((ratio - 1) * 100)}% above NREL's unshaded ${state.name} baseline (${nrelExpectedKwh.toLocaleString("en-US")} kWh/yr). Request a shade-adjusted PVWatts report.`;
    } else if (ratio < 0.72) {
      offsetRealismNote = `Quoted ${annualKwh.toLocaleString("en-US")} kWh/yr is ${Math.round((1 - ratio) * 100)}% below NREL's south-facing baseline (${nrelExpectedKwh.toLocaleString("en-US")} kWh/yr), suggesting roof shading or east/west orientation.`;
    } else {
      offsetRealismNote = `Quoted ${annualKwh.toLocaleString("en-US")} kWh/yr aligns realistically with NREL's ${state.name} baseline (${nrelExpectedKwh.toLocaleString("en-US")} kWh/yr).`;
    }
  }

  const redFlags: string[] = [];
  if (ppwDeltaPct !== null && ppwDeltaPct > 18) {
    redFlags.push(
      `Quoted $${ppw?.toFixed(2)}/W is ${ppwDeltaPct}% above ${state.name}'s $${state.benchmarkCashPricePerWatt.toFixed(2)}/W cash benchmark.`,
    );
  }
  if (dealerFeePct !== null && dealerFeePct >= 14) {
    redFlags.push(
      `Likely ${dealerFeePct}% solar-loan dealer fee (~$${dealerFeeUsd?.toLocaleString("en-US")}) embedded into principal to advertise a lower APR.`,
    );
  }
  if (mentions25d) {
    redFlags.push(
      "Quote references a 30% federal residential solar tax credit (Section 25D), which expired Dec 31, 2025 for homeowner-owned purchases under P.L. 119-21 (IRS FS-2025-05). Verify whether this is a third-party lease (48E) or outdated sales material.",
    );
  }
  if (annualKwh && nrelExpectedKwh && annualKwh > nrelExpectedKwh * 1.18) {
    redFlags.push(
      `Production estimate (${annualKwh.toLocaleString("en-US")} kWh/yr) appears optimistic compared to NREL PVWatts (${nrelExpectedKwh.toLocaleString("en-US")} kWh/yr).`,
    );
  }
  for (const flag of params.aiRedFlags ?? []) {
    if (flag && redFlags.length < 5 && !redFlags.some((r) => r.toLowerCase().includes(flag.slice(0, 24).toLowerCase()))) {
      redFlags.push(flag);
    }
  }

  let verdict: QuoteVerdict = "fair-benchmark";
  let verdictHeadline = `Near ${state.name} Cash Benchmark ($${state.benchmarkCashPricePerWatt.toFixed(2)}/W)`;
  if (
    (ppwDeltaPct !== null && ppwDeltaPct >= 22) ||
    (dealerFeePct !== null && dealerFeePct >= 18) ||
    (mentions25d && (ppwDeltaPct ?? 0) >= 12)
  ) {
    verdict = "high-markup-trap";
    verdictHeadline = "High Markup or Hidden Dealer-Fee Trap Detected";
  } else if (
    (ppwDeltaPct !== null && ppwDeltaPct >= 10) ||
    (dealerFeePct !== null && dealerFeePct >= 10) ||
    mentions25d ||
    redFlags.length >= 2
  ) {
    verdict = "negotiate-carefully";
    verdictHeadline = "Negotiate Pricing & Verify Assumptions Before Signing";
  }

  const defaultQuestions = [
    `What is your zero-fee cash price per watt compared to ${state.name}'s ~$${state.benchmarkCashPricePerWatt.toFixed(2)}/W benchmark, and what exact dealer fee is baked into the loan principal?`,
    "Can you share the raw shade-adjusted NREL PVWatts or Aurora hourly production simulation showing exact panel tilt, azimuth, and utility export tariff?",
    "Are you applying any expired federal Section 25D tax credit to this 2026 purchase quote, or showing my true out-of-pocket net cost after verified state/utility incentives only?",
    "Which NABCEP-certified master installer is pulling the electrical permit, and does the quote cover main service panel upgrades, critter guard, and 25-year workmanship warranty?",
  ];

  const mergedQuestions = (params.aiQuestions ?? [])
    .filter((q) => typeof q === "string" && q.trim().length >= 16)
    .slice(0, 4);
  while (mergedQuestions.length < 4) {
    mergedQuestions.push(defaultQuestions[mergedQuestions.length]);
  }

  const fallbackSummary =
    ppw !== null
      ? `This ${kw} kW quote works out to $${ppw.toFixed(2)}/W vs ${state.name}'s $${state.benchmarkCashPricePerWatt.toFixed(2)}/W cash benchmark (${ppwDeltaPct !== null && ppwDeltaPct > 0 ? `+${ppwDeltaPct}%` : `${ppwDeltaPct}%`}). ${redFlags.length > 0 ? `Review the ${redFlags.length} flagged item(s) below before signing.` : "Pricing and production assumptions look reasonable—still gather 2–3 competing cash quotes."}`
      : `Audited against ${state.name}'s $${state.benchmarkCashPricePerWatt.toFixed(2)}/W cash benchmark and ${state.electricityCentsKwh}¢/kWh EIA electricity rate. Include exact system kW DC and cash vs financed totals for a sharper $/W breakdown.`;

  return {
    source: params.source ?? "deterministic-fallback",
    stateCode: state.code,
    stateName: state.name,
    verdict,
    verdictHeadline,
    extracted: {
      systemSizeKw: kw,
      quotedTotalUsd: quotedTotal ? Math.round(quotedTotal) : null,
      cashPriceUsd: cashPrice ? Math.round(cashPrice) : null,
      pricePerWattUsd: ppw,
      stateBenchmarkPpwUsd: state.benchmarkCashPricePerWatt,
      ppwDeltaPct,
      estimatedAnnualKwh: annualKwh ? Math.round(annualKwh) : null,
      nrelExpectedKwh,
      offsetRealismNote,
      loanAprPct: apr,
      estimatedDealerFeePct: dealerFeePct,
      estimatedDealerFeeUsd: dealerFeeUsd,
      mentionsExpiredFederal25d: mentions25d,
    },
    redFlags,
    negotiationQuestions: mergedQuestions,
    summary: params.aiSummary?.trim() || fallbackSummary,
    ...(params.temporarilyUnavailable ? { temporarilyUnavailable: true } : {}),
  };
}
