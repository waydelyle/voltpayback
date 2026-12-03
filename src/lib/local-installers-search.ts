import "server-only";
import {
  BLOCKED_DIRECTORY_DOMAINS,
  filterDirectInstallerResults,
  type InstallerCandidate,
  type InstallerTrade,
  type RawSearchItem,
  type SearchStatus,
} from "./local-installers";

const FIRECRAWL_SEARCH_URL = "https://api.firecrawl.dev/v2/search";
export const SEARCH_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
export const DAILY_SEARCH_CAP = 500;
const MAX_CACHE_ENTRIES = 500;

interface CacheEntry {
  candidates: InstallerCandidate[];
  expiresAt: number;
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

function extractWebItems(payload: unknown): RawSearchItem[] {
  if (!payload || typeof payload !== "object") return [];
  const data = (payload as { data?: unknown }).data;
  if (Array.isArray(data)) return data as RawSearchItem[];
  if (data && typeof data === "object" && Array.isArray((data as { web?: unknown }).web)) {
    return (data as { web: RawSearchItem[] }).web;
  }
  return [];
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
  opts: { fetchImpl?: typeof fetch; env?: NodeJS.ProcessEnv; now?: number } = {},
): Promise<{ candidates: InstallerCandidate[]; status: SearchStatus }> {
  const env = opts.env ?? process.env;
  const now = opts.now ?? Date.now();
  const apiKey = env.FIRECRAWL_API_KEY?.trim();
  if (!apiKey) return { candidates: [], status: "unconfigured" };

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

  const timeoutMs = params.timeoutMs ?? 9_000;
  const fetchImpl = opts.fetchImpl ?? fetch;
  const locationHint = [params.location, params.stateName, "United States"].filter(Boolean).join(",");

  const execute = (withExclude: boolean) =>
    fetchImpl(FIRECRAWL_SEARCH_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        query: params.query,
        limit: 15,
        sources: ["web"],
        country: "US",
        location: locationHint,
        ignoreInvalidURLs: true,
        timeout: Math.max(4_000, timeoutMs - 1_000),
        ...(withExclude ? { excludeDomains: BLOCKED_DIRECTORY_DOMAINS } : {}),
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });

  try {
    let res = await execute(true);
    if (res.status === 400 || res.status === 422) {
      res = await execute(false);
    }
    if (!res.ok) {
      console.error("[voltpayback local-installers] Firecrawl HTTP", res.status);
      return { candidates: [], status: "error" };
    }
    const json: unknown = await res.json();
    if ((json as { success?: unknown })?.success === false) {
      return { candidates: [], status: "error" };
    }

    const candidates = filterDirectInstallerResults(extractWebItems(json), 12);

    if (searchCache.size >= MAX_CACHE_ENTRIES) {
      for (const [k, v] of searchCache) {
        if (v.expiresAt <= now || searchCache.size >= MAX_CACHE_ENTRIES) searchCache.delete(k);
        if (searchCache.size < MAX_CACHE_ENTRIES * 0.9) break;
      }
    }
    searchCache.set(key, { candidates, expiresAt: now + SEARCH_CACHE_TTL_MS });
    return { candidates, status: "ok" };
  } catch (err) {
    console.error(
      "[voltpayback local-installers] Firecrawl error:",
      err instanceof Error ? err.name : "unknown",
    );
    return { candidates: [], status: "error" };
  }
}
