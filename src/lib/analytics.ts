import { track } from "@vercel/analytics";

/**
 * Privacy-safe funnel telemetry.
 *
 * Every event name and every property value is checked against the fixed allowlist below before
 * anything is sent. Free-form strings and numbers (addresses, ZIP codes, bill amounts, file names,
 * quote text, model output) cannot pass: a property is either one of the listed labels or the
 * whole event is dropped.
 */
const TOOLS = ["solar-payback", "quote-audit"] as const;
const TRADES = ["solar", "ev-charger", "propane", "heat-pump"] as const;

export const AI_STATUS_BUCKETS = ["2xx", "413", "429", "4xx", "5xx", "network"] as const;
export type AiStatusBucket = (typeof AI_STATUS_BUCKETS)[number];

const EVENT_SCHEMA = {
  calc_engaged: { tool: TOOLS },
  result_action: { tool: TOOLS, action: ["print", "copy", "share"] },
  ai_submit: { tool: ["quote-audit"], mode: ["photo", "text"] },
  ai_result: {
    tool: ["quote-audit"],
    outcome: ["ok", "fallback", "empty", "error"],
    status: AI_STATUS_BUCKETS,
  },
  ai_apply: { tool: ["quote-audit"] },
  pro_search: { trade: TRADES },
} as const satisfies Record<string, Record<string, readonly string[]>>;

export type AnalyticsEventName = keyof typeof EVENT_SCHEMA;
export type AnalyticsEventProps<N extends AnalyticsEventName> = {
  [K in keyof (typeof EVENT_SCHEMA)[N]]: (typeof EVENT_SCHEMA)[N][K] extends readonly (infer V)[] ? V : never;
};

/** Collapses an HTTP status (or a failed request) into a coarse label. */
export function statusBucket(status: number | null): AiStatusBucket {
  if (status === null || !Number.isFinite(status)) return "network";
  if (status >= 200 && status < 300) return "2xx";
  if (status === 413) return "413";
  if (status === 429) return "429";
  if (status >= 500) return "5xx";
  return "4xx";
}

/**
 * Returns the exact properties that may be sent for an event, or null when the event name is
 * unknown or any property is missing, extra, or not one of the allowlisted labels.
 */
export function sanitizeEvent(name: string, props: unknown): Record<string, string> | null {
  if (!Object.hasOwn(EVENT_SCHEMA, name)) return null;
  const schema: Record<string, readonly string[]> = EVENT_SCHEMA[name as AnalyticsEventName];
  if (typeof props !== "object" || props === null) return null;
  const given = props as Record<string, unknown>;
  const allowedKeys = Object.keys(schema);
  if (Object.keys(given).some((key) => !allowedKeys.includes(key))) return null;
  const clean: Record<string, string> = {};
  for (const key of allowedKeys) {
    const value = given[key];
    if (typeof value !== "string" || !schema[key].includes(value)) return null;
    clean[key] = value;
  }
  return clean;
}

export function trackEvent<N extends AnalyticsEventName>(name: N, props: AnalyticsEventProps<N>): void {
  if (typeof window === "undefined") return;
  const clean = sanitizeEvent(name, props);
  if (!clean) return;
  try {
    track(name, clean);
  } catch {
    // Analytics must never break a tool.
  }
}

/** Query keys that describe where a visit came from, never what the visitor typed. */
const CAMPAIGN_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"];

/**
 * Removes calculator state from a page URL before it is reported. Shared scenario links carry
 * bill and system inputs in the query string, and handoffs carry them in the fragment; neither
 * belongs in analytics. Campaign tags are kept.
 */
export function stripUrlForAnalytics(rawUrl: string): string {
  try {
    const url = new URL(rawUrl);
    const kept = new URLSearchParams();
    for (const key of CAMPAIGN_KEYS) {
      const value = url.searchParams.get(key);
      if (value) kept.set(key, value.slice(0, 80));
    }
    const query = kept.toString();
    return `${url.origin}${url.pathname}${query ? `?${query}` : ""}`;
  } catch {
    return rawUrl.split(/[?#]/)[0];
  }
}
