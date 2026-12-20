import type { SolarQuoteAuditResult } from "./quote-audit";

const usd = (value: number) => `$${value.toLocaleString("en-US")}`;

/** Collapses whitespace so model text cannot break the plain-text layout. */
const oneLine = (value: string) => value.replace(/\s+/g, " ").trim();

/**
 * Plain-text version of an audit for the clipboard: verdict, key numbers, red flags and the
 * installer questions. Built on the device from the result already on screen.
 */
export function formatAuditForClipboard(audit: SolarQuoteAuditResult): string {
  const { extracted } = audit;
  const lines: string[] = [
    `VoltPayback solar quote audit: ${oneLine(audit.stateName)} (${audit.stateCode})`,
    `Verdict: ${oneLine(audit.verdictHeadline)}`,
  ];
  const summary = oneLine(audit.summary);
  if (summary) lines.push(summary);

  const numbers: string[] = [];
  if (extracted.systemSizeKw !== null) numbers.push(`System size: ${extracted.systemSizeKw} kW DC`);
  numbers.push(
    extracted.pricePerWattUsd !== null
      ? `Quoted price: $${extracted.pricePerWattUsd.toFixed(2)}/W (${audit.stateCode} cash average $${extracted.stateBenchmarkPpwUsd.toFixed(2)}/W)`
      : `Quoted price: not found (${audit.stateCode} cash average $${extracted.stateBenchmarkPpwUsd.toFixed(2)}/W)`,
  );
  if (extracted.estimatedDealerFeeUsd !== null) {
    const pct = extracted.estimatedDealerFeePct !== null ? ` (${extracted.estimatedDealerFeePct}%)` : "";
    numbers.push(`Estimated dealer fee: ${usd(extracted.estimatedDealerFeeUsd)}${pct}`);
  }
  if (extracted.loanAprPct !== null) numbers.push(`Quoted APR: ${extracted.loanAprPct}%`);
  if (extracted.estimatedAnnualKwh !== null) {
    const baseline = extracted.nrelExpectedKwh
      ? ` (NREL baseline ${extracted.nrelExpectedKwh.toLocaleString("en-US")} kWh)`
      : "";
    numbers.push(`Quoted year-1 production: ${extracted.estimatedAnnualKwh.toLocaleString("en-US")} kWh${baseline}`);
  }
  if (extracted.mentionsExpiredFederal25d) {
    numbers.push("Federal credit: quote cites the expired Section 25D credit");
  }
  lines.push("", "Key numbers", ...numbers.map((n) => `- ${n}`));

  const flags = audit.redFlags.map(oneLine).filter(Boolean);
  lines.push("", `Red flags (${flags.length})`);
  if (flags.length > 0) lines.push(...flags.map((flag) => `- ${flag}`));
  else lines.push("- None flagged");

  const questions = audit.negotiationQuestions.map(oneLine).filter(Boolean);
  if (questions.length > 0) {
    lines.push("", "Questions to ask the installer", ...questions.map((q, i) => `${i + 1}. ${q}`));
  }

  lines.push("", "Informational estimate, not tax, legal, or financial advice. voltpayback.com");
  return lines.join("\n");
}
