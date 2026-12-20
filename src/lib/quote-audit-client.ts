import type { SolarQuoteAuditResult } from "./quote-audit";

export type AuditOutcome = "ok" | "fallback" | "empty" | "error";

export type AuditResponse =
  | { ok: true; status: number; audit: SolarQuoteAuditResult; outcome: Exclude<AuditOutcome, "error"> }
  | { ok: false; status: number; message: string };

const GENERIC_ERROR = "Unable to audit the quote right now. Please try again.";

/** Fallback copy for responses that carry no usable JSON error (proxy pages, platform limits). */
export function auditErrorMessage(status: number): string {
  if (status === 413) {
    return "That photo is still too large to send. Crop to the pricing table or take a screenshot, then try again.";
  }
  if (status === 429) {
    return "Too many audits in a short time. Wait a minute and try again.";
  }
  if (status >= 500) {
    return "The quote auditor is temporarily unavailable. Try again shortly, or paste the quote details as text.";
  }
  return GENERIC_ERROR;
}

const isNullableNumber = (value: unknown) =>
  value === null || (typeof value === "number" && Number.isFinite(value));

/** `extracted` fields the UI formats as numbers whenever they are not null. */
const NULLABLE_NUMBER_FIELDS = [
  "systemSizeKw",
  "quotedTotalUsd",
  "cashPriceUsd",
  "pricePerWattUsd",
  "ppwDeltaPct",
  "estimatedAnnualKwh",
  "nrelExpectedKwh",
  "loanAprPct",
  "estimatedDealerFeePct",
  "estimatedDealerFeeUsd",
] as const;

function isAuditResult(value: unknown): value is SolarQuoteAuditResult {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  const extracted = v.extracted as Record<string, unknown> | null | undefined;
  return (
    typeof v.stateCode === "string" &&
    typeof v.stateName === "string" &&
    typeof v.verdictHeadline === "string" &&
    typeof v.summary === "string" &&
    Array.isArray(v.redFlags) &&
    v.redFlags.every((flag) => typeof flag === "string") &&
    Array.isArray(v.negotiationQuestions) &&
    v.negotiationQuestions.every((q) => typeof q === "string") &&
    typeof extracted === "object" &&
    extracted !== null &&
    typeof extracted.stateBenchmarkPpwUsd === "number" &&
    Number.isFinite(extracted.stateBenchmarkPpwUsd) &&
    typeof extracted.offsetRealismNote === "string" &&
    typeof extracted.mentionsExpiredFederal25d === "boolean" &&
    NULLABLE_NUMBER_FIELDS.every((field) => isNullableNumber(extracted[field]))
  );
}

function classifyOutcome(audit: SolarQuoteAuditResult): Exclude<AuditOutcome, "error"> {
  if (audit.source === "benchmark-fallback" || audit.temporarilyUnavailable) return "fallback";
  const { systemSizeKw, pricePerWattUsd, quotedTotalUsd } = audit.extracted;
  if (systemSizeKw === null && pricePerWattUsd === null && quotedTotalUsd === null) return "empty";
  return "ok";
}

/**
 * Reads an audit response without assuming it is JSON. Oversized payloads, rate limits and
 * gateway errors often arrive as HTML or plain text; those become a clear message instead of a
 * JSON parse failure.
 */
export async function readAuditResponse(res: Response): Promise<AuditResponse> {
  const isJson = (res.headers.get("content-type") ?? "").toLowerCase().includes("application/json");
  let body: unknown = null;
  if (isJson) {
    try {
      body = await res.json();
    } catch {
      body = null;
    }
  }

  if (!res.ok) {
    const serverError =
      typeof body === "object" && body !== null && typeof (body as { error?: unknown }).error === "string"
        ? (body as { error: string }).error.trim()
        : "";
    // The server's own 413 text predates on-device resizing, so always use ours for that status.
    const message = res.status !== 413 && serverError ? serverError : auditErrorMessage(res.status);
    return { ok: false, status: res.status, message };
  }

  if (!isAuditResult(body)) {
    return { ok: false, status: res.status, message: GENERIC_ERROR };
  }
  return { ok: true, status: res.status, audit: body, outcome: classifyOutcome(body) };
}
