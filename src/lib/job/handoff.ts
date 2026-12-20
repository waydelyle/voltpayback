export type HandoffScalar = string | number | boolean;

/**
 * Builds an internal cross-tool handoff href using the URL fragment (`#...`).
 * Fragments are never sent to servers, analytics, or Googlebot crawl URLs.
 */
export function handoffHref(
  path: string,
  params: Record<string, HandoffScalar | null | undefined>,
  from?: string,
): string {
  const qs = new URLSearchParams();
  for (const [key, val] of Object.entries(params)) {
    if (val === undefined || val === null) continue;
    if (typeof val === "number" && !Number.isFinite(val)) continue;
    qs.set(key, typeof val === "boolean" ? (val ? "1" : "0") : String(val));
  }
  if (from) {
    qs.set("from", from);
  }
  const encoded = qs.toString();
  return encoded ? `${path}#${encoded}` : path;
}

export interface HandoffReadResult {
  params: URLSearchParams;
  source: "hash" | "search";
}

/**
 * Client-only reader: inspects `window.location.hash` first (cross-tool handoffs),
 * then falls back to `window.location.search` (shareable URLs).
 */
export function readHandoffParams(): HandoffReadResult | null {
  if (typeof window === "undefined") return null;

  const rawHash = window.location.hash.replace(/^#/, "").trim();
  if (rawHash && rawHash.includes("=")) {
    const hashParams = new URLSearchParams(rawHash);
    if ([...hashParams.keys()].length > 0) {
      return { params: hashParams, source: "hash" };
    }
  }

  const rawSearch = window.location.search.replace(/^\?/, "").trim();
  if (rawSearch) {
    const searchParams = new URLSearchParams(rawSearch);
    if ([...searchParams.keys()].length > 0) {
      return { params: searchParams, source: "search" };
    }
  }

  return null;
}

/**
 * Decides whether a `popstate` / `hashchange` event should re-read calculator state from the URL.
 * A handoff fragment (`#st=CA&kw=8`) always does. Otherwise only a changed query string does:
 * on-page anchors such as `#quote-audit` or `#main-content` leave the state where it is.
 */
export function shouldResyncFromUrl(hash: string, search: string, lastSyncedSearch: string | null): boolean {
  if (hash.replace(/^#/, "").includes("=")) return true;
  return search !== lastSyncedSearch;
}

/**
 * Clears the URL fragment in-place after applying a cross-tool handoff so page refreshes
 * do not re-apply the handoff over subsequent edits. Preserves pathname and query string.
 */
export function clearHandoffHash(): void {
  if (typeof window === "undefined") return;
  if (!window.location.hash) return;
  try {
    window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);
  } catch {
    // Ignore SecurityError in restricted browsing contexts
  }
}
