import "server-only";
import {
  BLOCKED_DIRECTORY_DOMAINS,
  filterDirectInstallerResults,
  type InstallerCandidate,
  type InstallerTrade,
  type RawSearchItem,
  type SearchStatus,
} from "./local-installers";

const SEARCHAPI_SEARCH_URL = "https://www.searchapi.io/api/v1/search";
const FIRECRAWL_SEARCH_URL = "https://api.firecrawl.dev/v2/search";
export const SEARCH_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
export const DAILY_SEARCH_CAP = 500;
const MAX_CACHE_ENTRIES = 500;
const MAX_SEARCH_TIMEOUT_MS = 12_000;
const DEFAULT_SEARCH_TIMEOUT_MS = 9_000;
const MAX_SEARCHAPI_SHARED_TIMEOUT_MS = 6_000;

interface CacheEntry {
  candidates: InstallerCandidate[];
  expiresAt: number;
}

interface SearchApiLocalResult {
  title?: string;
  website?: string;
  domain?: string;
  phone?: string;
  rating?: number;
  reviews?: number;
  address?: string;
  type?: string;
  hours?: string;
  open_state?: string;
  place_id?: string;
}

const searchCache = new Map<string, CacheEntry>();
let dailyCount = { day: "", count: 0 };

export function installerCacheKey(trade: InstallerTrade, location: string, stateCode: string | null): string {
  return `${trade}|${stateCode ?? "--"}|${location.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()}`;
}

function reserveDailySearch(now: number): boolean {
  const day = new Date(now).toISOString().slice(0, 10);
  if (dailyCount.day !== day) dailyCount = { day, count: 0 };
  if (dailyCount.count >= DAILY_SEARCH_CAP) return false;
  dailyCount.count += 1;
  return true;
}

export function resetInstallerSearchStateForTests(): void {
  searchCache.clear();
  dailyCount = { day: "", count: 0 };
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function containsTokenInsensitive(haystack: string, needle: string): boolean {
  const cleanNeedle = needle.trim();
  if (!cleanNeedle) return true;
  const normHaystack = haystack.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const normNeedle = cleanNeedle.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  if (!normNeedle) return true;
  return new RegExp(`(?:^|\\s)${escapeRegExp(normNeedle)}(?:$|\\s)`).test(normHaystack);
}

function containsStateCodeExact(haystack: string, stateCode: string | null): boolean {
  const code = stateCode?.trim().toUpperCase();
  if (!code) return false;
  return new RegExp(`(?:^|[^A-Za-z])${escapeRegExp(code)}(?:$|[^A-Za-z])`).test(haystack);
}

/**
 * Strips web-search operators (`site:`, `-site:`, quotes) for Google Maps queries and
 * appends location/state using case-sensitive state-code detection so `"in"` never false-matches `"IN"`.
 */
export function buildMapsSearchQuery(params: {
  query: string;
  location: string;
  stateCode: string | null;
  stateName: string | null;
}): string {
  const clean = params.query
    .replace(/(?:^|\s)-?(?:site|inurl|intitle|filetype):(?:"[^"]*"|\S+)/gi, " ")
    .replace(/["“”]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  const parts: string[] = clean ? [clean] : [];
  const location = params.location.trim();
  if (location && !containsTokenInsensitive(clean, location)) {
    parts.push(location);
  }

  const combined = parts.join(" ");
  const upperStateCode = params.stateCode?.trim().toUpperCase() || null;
  const stateName = params.stateName?.trim() || null;
  const hasState =
    containsStateCodeExact(combined, upperStateCode) ||
    (stateName ? containsTokenInsensitive(combined, stateName) : false);

  if (!hasState) {
    const stateLabel = upperStateCode || stateName;
    if (stateLabel) parts.push(stateLabel);
  }

  return parts.join(" ").replace(/\s+/g, " ").trim();
}

function extractWebItems(payload: unknown): RawSearchItem[] {
  if (!payload || typeof payload !== "object") return [];
  const data = (payload as { data?: unknown }).data;
  if (Array.isArray(data)) return data as RawSearchItem[];
  if (data && typeof data === "object" && Array.isArray((data as { web?: unknown }).web)) {
    return (data as { web: RawSearchItem[] }).web;
  }
  return [];
}

function mapSearchApiItemToRaw(item: SearchApiLocalResult): RawSearchItem {
  const type = typeof item.type === "string" ? item.type.trim() : "";
  const rating = typeof item.rating === "number" && Number.isFinite(item.rating) ? item.rating : undefined;
  const reviews = typeof item.reviews === "number" && Number.isFinite(item.reviews) ? item.reviews : undefined;
  const address = typeof item.address === "string" ? item.address.trim() : "";
  const phone = typeof item.phone === "string" ? item.phone.trim() : "";
  const hours =
    (typeof item.hours === "string" ? item.hours.trim() : "") ||
    (typeof item.open_state === "string" ? item.open_state.trim() : "");
  const placeId = typeof item.place_id === "string" ? item.place_id.trim() : "";

  const ratingLabel =
    rating != null
      ? reviews != null
        ? `${rating}★ (${reviews} ${reviews === 1 ? "review" : "reviews"})`
        : `${rating}★`
      : null;
  const description = [
    type || null,
    ratingLabel,
    address || null,
    phone || null,
    hours || null,
  ]
    .filter(Boolean)
    .join(" · ");

  return {
    url: typeof item.website === "string" ? item.website.trim() : "",
    title: typeof item.title === "string" ? item.title : undefined,
    description,
    ...(rating != null ? { rating } : {}),
    ...(reviews != null ? { reviews } : {}),
    ...(phone ? { phone } : {}),
    ...(address ? { address } : {}),
    ...(hours ? { hours } : {}),
    ...(placeId ? { placeId } : {}),
  };
}

async function withAbortTimeout<T>(ms: number, fn: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let onAbort: (() => void) | undefined;
  try {
    const timeoutPromise = new Promise<never>((_, reject) => {
      onAbort = () => reject(new DOMException("The operation timed out.", "TimeoutError"));
      controller.signal.addEventListener("abort", onAbort, { once: true });
      timer = setTimeout(
        () => controller.abort(new DOMException("The operation timed out.", "TimeoutError")),
        Math.max(1, ms),
      );
    });
    const work = fn(controller.signal);
    work.catch(() => {});
    return await Promise.race([work, timeoutPromise]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    if (onAbort) controller.signal.removeEventListener("abort", onAbort);
  }
}

function storeCachedCandidates(key: string, candidates: InstallerCandidate[], now: number): void {
  if (searchCache.size >= MAX_CACHE_ENTRIES) {
    for (const [k, v] of searchCache) {
      if (v.expiresAt <= now || searchCache.size >= MAX_CACHE_ENTRIES) searchCache.delete(k);
      if (searchCache.size < MAX_CACHE_ENTRIES * 0.9) break;
    }
  }
  searchCache.set(key, { candidates, expiresAt: now + SEARCH_CACHE_TTL_MS });
}

type ProviderResult = { ok: true; candidates: InstallerCandidate[] } | { ok: false };

async function searchViaSearchApi(input: {
  params: {
    query: string;
    location: string;
    stateCode: string | null;
    stateName: string | null;
  };
  apiKey: string;
  timeoutMs: number;
  fetchImpl: typeof fetch;
}): Promise<ProviderResult> {
  const cleanQuery = buildMapsSearchQuery(input.params);
  const url = new URL(SEARCHAPI_SEARCH_URL);
  url.searchParams.set("engine", "google_maps");
  url.searchParams.set("q", cleanQuery);
  url.searchParams.set("hl", "en");
  url.searchParams.set("gl", "us");

  try {
    return await withAbortTimeout(input.timeoutMs, async (signal) => {
      const res = await input.fetchImpl(url.toString(), {
        method: "GET",
        headers: {
          Authorization: `Bearer ${input.apiKey}`,
          Accept: "application/json",
        },
        signal,
      });
      if (!res.ok) {
        console.error("[voltpayback local-installers] SearchApi HTTP", res.status);
        return { ok: false };
      }

      const json: unknown = await res.json();
      if (!json || typeof json !== "object") {
        return { ok: false };
      }

      const apiError = (json as { error?: unknown }).error;
      if (apiError !== undefined && apiError !== null && apiError !== false && apiError !== "") {
        console.error("[voltpayback local-installers] SearchApi payload error");
        return { ok: false };
      }

      const rawLocalResults = Array.isArray((json as { local_results?: unknown }).local_results)
        ? (json as { local_results: unknown[] }).local_results
        : [];
      const rawItems: RawSearchItem[] = [];
      for (const entry of rawLocalResults) {
        if (!entry || typeof entry !== "object") continue;
        rawItems.push(mapSearchApiItemToRaw(entry as SearchApiLocalResult));
      }

      return {
        ok: true,
        candidates: filterDirectInstallerResults(rawItems, 12),
      };
    });
  } catch (err) {
    console.error(
      "[voltpayback local-installers] SearchApi error:",
      err instanceof Error ? err.name : "unknown",
    );
    return { ok: false };
  }
}

async function searchViaFirecrawl(input: {
  params: {
    query: string;
    location: string;
    stateName: string | null;
  };
  apiKey: string;
  timeoutMs: number;
  fetchImpl: typeof fetch;
}): Promise<ProviderResult> {
  const locationHint = [input.params.location, input.params.stateName, "United States"].filter(Boolean).join(",");
  const firecrawlBodyTimeoutMs = Math.max(
    500,
    Math.min(input.timeoutMs, input.timeoutMs > 1_500 ? input.timeoutMs - 500 : input.timeoutMs),
  );

  try {
    return await withAbortTimeout(input.timeoutMs, async (signal) => {
      const execute = (withExclude: boolean) =>
        input.fetchImpl(FIRECRAWL_SEARCH_URL, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${input.apiKey}`,
          },
          body: JSON.stringify({
            query: input.params.query,
            limit: 15,
            sources: ["web"],
            country: "US",
            location: locationHint,
            ignoreInvalidURLs: true,
            timeout: firecrawlBodyTimeoutMs,
            ...(withExclude ? { excludeDomains: BLOCKED_DIRECTORY_DOMAINS } : {}),
          }),
          signal,
        });

      let res = await execute(true);
      if (res.status === 400 || res.status === 422) {
        res = await execute(false);
      }
      if (!res.ok) {
        console.error("[voltpayback local-installers] Firecrawl HTTP", res.status);
        return { ok: false };
      }

      const json: unknown = await res.json();
      if ((json as { success?: unknown })?.success === false) {
        return { ok: false };
      }

      return {
        ok: true,
        candidates: filterDirectInstallerResults(extractWebItems(json), 12),
      };
    });
  } catch (err) {
    console.error(
      "[voltpayback local-installers] Firecrawl error:",
      err instanceof Error ? err.name : "unknown",
    );
    return { ok: false };
  }
}

export async function searchLocalInstallers(
  params: {
    trade: InstallerTrade;
    query: string;
    location: string;
    stateCode: string | null;
    stateName: string | null;
    timeoutMs?: number;
  },
  opts: { fetchImpl?: typeof fetch; env?: Record<string, string | undefined>; now?: number } = {},
): Promise<{ candidates: InstallerCandidate[]; status: SearchStatus }> {
  const env = opts.env ?? process.env;
  const now = opts.now ?? Date.now();
  const searchApiKey = env.SEARCHAPI_API_KEY?.trim() || "";
  const firecrawlApiKey = env.FIRECRAWL_API_KEY?.trim() || "";
  if (!searchApiKey && !firecrawlApiKey) {
    return { candidates: [], status: "unconfigured" };
  }

  const key = installerCacheKey(params.trade, params.location, params.stateCode);
  const cached = searchCache.get(key);
  if (cached && cached.expiresAt > now) {
    // Refresh LRU order
    searchCache.delete(key);
    searchCache.set(key, cached);
    return { candidates: cached.candidates, status: "cached" };
  }
  if (cached) searchCache.delete(key);

  if (!reserveDailySearch(now)) return { candidates: [], status: "capped" };

  const rawTimeout = params.timeoutMs;
  const totalTimeoutMs =
    typeof rawTimeout === "number" && Number.isFinite(rawTimeout) && rawTimeout > 0
      ? Math.min(MAX_SEARCH_TIMEOUT_MS, Math.max(1, Math.round(rawTimeout)))
      : DEFAULT_SEARCH_TIMEOUT_MS;
  const deadline = Date.now() + totalTimeoutMs;
  const fetchImpl = opts.fetchImpl ?? fetch;

  let searchApiErrored = false;

  if (searchApiKey) {
    const searchApiTimeoutMs = firecrawlApiKey
      ? Math.max(1, Math.min(MAX_SEARCHAPI_SHARED_TIMEOUT_MS, Math.round(totalTimeoutMs * 0.6)))
      : totalTimeoutMs;

    const searchApiResult = await searchViaSearchApi({
      params,
      apiKey: searchApiKey,
      timeoutMs: searchApiTimeoutMs,
      fetchImpl,
    });

    if (searchApiResult.ok) {
      if (searchApiResult.candidates.length > 0 || !firecrawlApiKey) {
        storeCachedCandidates(key, searchApiResult.candidates, now);
        return { candidates: searchApiResult.candidates, status: "ok" };
      }
    } else {
      searchApiErrored = true;
      if (!firecrawlApiKey) {
        return { candidates: [], status: "error" };
      }
    }
  }

  if (firecrawlApiKey) {
    const remainingMs = deadline - Date.now();
    if (remainingMs <= 0) {
      return { candidates: [], status: "error" };
    }

    const firecrawlResult = await searchViaFirecrawl({
      params,
      apiKey: firecrawlApiKey,
      timeoutMs: remainingMs,
      fetchImpl,
    });

    if (firecrawlResult.ok) {
      if (firecrawlResult.candidates.length > 0 || !searchApiErrored) {
        storeCachedCandidates(key, firecrawlResult.candidates, now);
      }
      return { candidates: firecrawlResult.candidates, status: "ok" };
    }

    return { candidates: [], status: "error" };
  }

  return { candidates: [], status: searchApiErrored ? "error" : "ok" };
}
