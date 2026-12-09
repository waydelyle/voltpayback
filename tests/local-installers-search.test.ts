import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as localInstallersPost } from "@/app/api/ai/local-installers/route";
import {
  BLOCKED_DIRECTORY_DOMAINS,
  buildTradeQuery,
  cleanFallbackDescription,
  enforceGroundedInstallers,
  filterDirectInstallerResults,
  formatRatingLabel,
  mapCandidatesToFallback,
} from "@/lib/local-installers";
import {
  buildMapsSearchQuery,
  DAILY_SEARCH_CAP,
  resetInstallerSearchStateForTests,
  searchLocalInstallers,
} from "@/lib/local-installers-search";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("Local installer SearchApi google_maps + Firecrawl fallback", () => {
  beforeEach(() => {
    resetInstallerSearchStateForTests();
  });

  afterEach(() => {
    resetInstallerSearchStateForTests();
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("isolates SEARCHAPI_API_KEY in Vitest and returns unconfigured when both keys are unset", async () => {
    expect(process.env.SEARCHAPI_API_KEY ?? "").toBe("");
    expect(process.env.FIRECRAWL_API_KEY ?? "").toBe("");

    const fetchMock = vi.fn();
    const res = await searchLocalInstallers(
      {
        trade: "solar",
        query: buildTradeQuery("solar", "Austin", "Texas"),
        location: "Austin",
        stateCode: "TX",
        stateName: "Texas",
      },
      { fetchImpl: fetchMock as unknown as typeof fetch, env: {} },
    );

    expect(res).toEqual({ candidates: [], status: "unconfigured" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("cleans search operators in buildMapsSearchQuery and uses case-sensitive state-code detection", () => {
    expect(
      buildMapsSearchQuery({
        query: 'solar installer -site:yelp.com site:energysage.com "Austin"',
        location: "Austin",
        stateCode: "TX",
        stateName: "Texas",
      }),
    ).toBe("solar installer Austin TX");

    // Lowercase "in" must NOT false-match state code "IN" (Indiana)
    expect(
      buildMapsSearchQuery({
        query: "solar installers in Indianapolis",
        location: "Indianapolis",
        stateCode: "IN",
        stateName: "Indiana",
      }),
    ).toBe("solar installers in Indianapolis IN");

    // Lowercase "or" must NOT false-match state code "OR" (Oregon)
    expect(
      buildMapsSearchQuery({
        query: "solar installers or electricians",
        location: "Portland",
        stateCode: "OR",
        stateName: "Oregon",
      }),
    ).toBe("solar installers or electricians Portland OR");

    // Explicit uppercase "IN" is recognized and not duplicated
    expect(
      buildMapsSearchQuery({
        query: "solar installers Indianapolis, IN",
        location: "Indianapolis",
        stateCode: "IN",
        stateName: "Indiana",
      }),
    ).toBe("solar installers Indianapolis, IN");

    // Preserves apostrophes and avoids duplicating location/state from buildTradeQuery
    expect(
      buildMapsSearchQuery({
        query: buildTradeQuery("solar", "O'Fallon", "Missouri"),
        location: "O'Fallon",
        stateCode: "MO",
        stateName: "Missouri",
      }),
    ).toBe("NABCEP certified local residential solar installer battery storage O'Fallon Missouri");
  });

  it("queries SearchApi google_maps with Bearer header, strips operators, rejects directories/SSRF/missing-website, and propagates metadata", async () => {
    const secret = "searchapi-test-secret-xyz";
    const calls: Array<{ url: string; init?: RequestInit }> = [];

    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      calls.push({ url, init });
      return jsonResponse({
        local_results: [
          {
            title: "No Website Solar Co",
            domain: "nowebsitesolar.example",
            place_id: "ChIJ_no_website",
            rating: 5.0,
            reviews: 12,
          },
          {
            title: "Google Business Shortlink Solar",
            website: "https://g.page/r/Cabc12345",
            place_id: "ChIJ_gpage",
          },
          {
            title: "Goo.gl Maps Link",
            website: "https://maps.app.goo.gl/xyz123",
          },
          {
            title: "Yelp Listing",
            website: "https://www.yelp.com/biz/austin-solar",
          },
          {
            title: "Internal SSRF Host",
            website: "http://127.0.0.1:8080/internal",
          },
          {
            title: "Top 10 Solar Installers in Austin",
            website: "https://solarrankings.example/list",
          },
          {
            title: "Lonestar Direct Solar",
            website: "  https://lonestarsolar.example/residential  ",
            domain: "lonestarsolar.example",
            type: "Solar energy company",
            rating: 4.9,
            reviews: 128,
            address: "123 Congress Ave, Austin, TX 78701",
            phone: "(512) 555-0142",
            hours: "Open 8 AM–6 PM",
            place_id: "ChIJ_lonestar_1",
          },
          {
            title: "Lonestar Duplicate Domain",
            website: "https://www.lonestarsolar.example/contact",
            place_id: "ChIJ_lonestar_dup",
          },
          {
            title: "Hill Country Sunworks",
            website: "https://hillcountrysun.example",
            type: "Solar energy contractor",
            rating: 4.7,
            address: "450 Lamar Blvd, Austin, TX",
            open_state: "Closes soon · 5 PM",
            place_id: "ChIJ_hillcountry_2",
          },
        ],
      });
    });

    const params = {
      trade: "solar" as const,
      query: 'solar installer -site:yelp.com site:angi.com "Austin"',
      location: "Austin",
      stateCode: "TX",
      stateName: "Texas",
    };

    const now = Date.parse("2026-12-09T12:00:00Z");
    const first = await searchLocalInstallers(params, {
      fetchImpl: fetchMock as unknown as typeof fetch,
      env: { SEARCHAPI_API_KEY: secret, FIRECRAWL_API_KEY: "fc-unused-key" },
      now,
    });

    expect(first.status).toBe("ok");
    expect(calls).toHaveLength(1);

    const parsedUrl = new URL(calls[0].url);
    expect(parsedUrl.origin + parsedUrl.pathname).toBe("https://www.searchapi.io/api/v1/search");
    expect(parsedUrl.searchParams.get("engine")).toBe("google_maps");
    expect(parsedUrl.searchParams.get("hl")).toBe("en");
    expect(parsedUrl.searchParams.get("gl")).toBe("us");
    expect(parsedUrl.searchParams.get("q")).toBe("solar installer Austin TX");
    expect(calls[0].url).not.toContain(secret);
    expect(parsedUrl.searchParams.has("api_key")).toBe(false);

    expect(calls[0].init?.method).toBe("GET");
    const headers = calls[0].init?.headers as Record<string, string>;
    expect(headers.Authorization).toBe(`Bearer ${secret}`);

    expect(first.candidates).toHaveLength(2);
    expect(first.candidates[0]).toEqual({
      url: "https://lonestarsolar.example/residential",
      domain: "lonestarsolar.example",
      title: "Lonestar Direct Solar",
      description:
        "Solar energy company · 4.9★ (128 reviews) · 123 Congress Ave, Austin, TX 78701 · (512) 555-0142 · Open 8 AM–6 PM",
      rating: 4.9,
      reviews: 128,
      phone: "(512) 555-0142",
      address: "123 Congress Ave, Austin, TX 78701",
      hours: "Open 8 AM–6 PM",
      placeId: "ChIJ_lonestar_1",
    });

    expect(first.candidates[1]).toEqual({
      url: "https://hillcountrysun.example",
      domain: "hillcountrysun.example",
      title: "Hill Country Sunworks",
      description: "Solar energy contractor · 4.7★ · 450 Lamar Blvd, Austin, TX · Closes soon · 5 PM",
      rating: 4.7,
      address: "450 Lamar Blvd, Austin, TX",
      hours: "Closes soon · 5 PM",
      placeId: "ChIJ_hillcountry_2",
    });

    // Metadata propagates cleanly to both grounded and fallback outputs
    const grounded = enforceGroundedInstallers(
      [
        {
          name: "Lonestar Direct Solar",
          url: "https://lonestarsolar.example/residential",
          locationNote: "Austin, TX",
          whyRelevant: "Local solar installer",
        },
      ],
      first.candidates,
    );
    expect(grounded[0]).toMatchObject({
      name: "Lonestar Direct Solar",
      url: "https://lonestarsolar.example/residential",
      rating: 4.9,
      reviews: 128,
      phone: "(512) 555-0142",
      address: "123 Congress Ave, Austin, TX 78701",
      hours: "Open 8 AM–6 PM",
      placeId: "ChIJ_lonestar_1",
    });

    const fallbackMapped = mapCandidatesToFallback(first.candidates, "Austin, TX");
    expect(fallbackMapped[0]).toMatchObject({
      url: "https://lonestarsolar.example/residential",
      rating: 4.9,
      reviews: 128,
      phone: "(512) 555-0142",
      address: "123 Congress Ave, Austin, TX 78701",
      hours: "Open 8 AM–6 PM",
      placeId: "ChIJ_lonestar_1",
    });

    // Second call hits 6h LRU cache without invoking fetch
    const second = await searchLocalInstallers(params, {
      fetchImpl: fetchMock as unknown as typeof fetch,
      env: { SEARCHAPI_API_KEY: secret, FIRECRAWL_API_KEY: "fc-unused-key" },
      now: now + 60_000,
    });
    expect(second.status).toBe("cached");
    expect(second.candidates).toEqual(first.candidates);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("falls back fail-open to Firecrawl on SearchApi HTTP 5xx without double-charging budget or leaking keys", async () => {
    const searchSecret = "searchapi-secret-must-not-log";
    const firecrawlSecret = "firecrawl-secret-must-not-log";
    const errorLogs: string[] = [];
    vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
      errorLogs.push(args.map(String).join(" "));
    });

    const now = Date.parse("2026-12-09T12:00:00Z");

    // Consume 499 of 500 daily searches via SearchApi success
    const quickFetch = vi.fn(async () =>
      jsonResponse({
        local_results: [{ title: "Quick Solar", website: "https://quicksolar.example" }],
      }),
    );
    for (let i = 0; i < DAILY_SEARCH_CAP - 1; i++) {
      const r = await searchLocalInstallers(
        {
          trade: "solar",
          query: `solar Austin ${i}`,
          location: `Austin ${i}`,
          stateCode: "TX",
          stateName: "Texas",
        },
        { fetchImpl: quickFetch as unknown as typeof fetch, env: { SEARCHAPI_API_KEY: searchSecret }, now },
      );
      expect(r.status).toBe("ok");
    }

    // 500th search: SearchApi 503 -> Firecrawl 200 succeeds, preserves raw params.query, consumes ONLY 1 unit
    const rawQuery = 'solar installer -site:yelp.com "Dallas Texas"';
    const fallbackCalls: Array<{ url: string; body?: string }> = [];
    const fallbackFetch = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      fallbackCalls.push({ url, body: typeof init?.body === "string" ? init.body : undefined });
      if (url.startsWith("https://www.searchapi.io/")) {
        return jsonResponse({ error: "Upstream unavailable" }, 503);
      }
      return jsonResponse({
        success: true,
        data: {
          web: [
            {
              url: "https://dallasdirectsolar.example",
              title: "Dallas Direct Solar",
              description: "Independent local solar EPC",
            },
          ],
        },
      });
    });

    const fallbackRes = await searchLocalInstallers(
      {
        trade: "solar",
        query: rawQuery,
        location: "Dallas",
        stateCode: "TX",
        stateName: "Texas",
      },
      {
        fetchImpl: fallbackFetch as unknown as typeof fetch,
        env: { SEARCHAPI_API_KEY: searchSecret, FIRECRAWL_API_KEY: firecrawlSecret },
        now,
      },
    );

    expect(fallbackRes.status).toBe("ok");
    expect(fallbackRes.candidates).toEqual([
      {
        url: "https://dallasdirectsolar.example",
        domain: "dallasdirectsolar.example",
        title: "Dallas Direct Solar",
        description: "Independent local solar EPC",
      },
    ]);
    expect("rating" in fallbackRes.candidates[0]).toBe(false);
    expect(fallbackCalls).toHaveLength(2);
    expect(fallbackCalls[1].url).toBe("https://api.firecrawl.dev/v2/search");
    expect(JSON.parse(fallbackCalls[1].body!).query).toBe(rawQuery);

    // 501st search MUST be capped — proves fallback did NOT double-charge daily budget
    const cappedFetch = vi.fn();
    const cappedRes = await searchLocalInstallers(
      {
        trade: "solar",
        query: "solar Houston",
        location: "Houston",
        stateCode: "TX",
        stateName: "Texas",
      },
      {
        fetchImpl: cappedFetch as unknown as typeof fetch,
        env: { SEARCHAPI_API_KEY: searchSecret, FIRECRAWL_API_KEY: firecrawlSecret },
        now,
      },
    );
    expect(cappedRes).toEqual({ candidates: [], status: "capped" });
    expect(cappedFetch).not.toHaveBeenCalled();

    const combinedLogs = errorLogs.join("\n");
    expect(combinedLogs).not.toContain(searchSecret);
    expect(combinedLogs).not.toContain(firecrawlSecret);
  });

  it("shares a single clamped <=12s deadline across SearchApi timeout and Firecrawl fallback", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-09T12:00:00.000Z"));

    const callTimestamps: number[] = [];
    let firecrawlBodyTimeout = 0;

    const fetchMock = vi.fn((input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      callTimestamps.push(Date.now());
      if (url.startsWith("https://www.searchapi.io/")) {
        return new Promise<Response>((_, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(new DOMException("Aborted", "AbortError"));
          });
        });
      }
      const parsedBody = JSON.parse(String(init?.body)) as { timeout: number };
      firecrawlBodyTimeout = parsedBody.timeout;
      return Promise.resolve(
        jsonResponse({
          success: true,
          data: {
            web: [{ url: "https://austintimeoutfallback.example", title: "Austin Fallback Solar" }],
          },
        }),
      );
    });

    // Pass oversized timeoutMs (30_000) -> clamped to 12_000; SearchApi gets <= 6_000 ms
    const pending = searchLocalInstallers(
      {
        trade: "ev-charger",
        query: "EV charger electrician Austin TX",
        location: "Austin",
        stateCode: "TX",
        stateName: "Texas",
        timeoutMs: 30_000,
      },
      {
        fetchImpl: fetchMock as unknown as typeof fetch,
        env: { SEARCHAPI_API_KEY: "sa-key", FIRECRAWL_API_KEY: "fc-key" },
      },
    );

    await vi.advanceTimersByTimeAsync(6_000);
    const res = await pending;

    expect(res.status).toBe("ok");
    expect(res.candidates[0]?.domain).toBe("austintimeoutfallback.example");
    expect(callTimestamps).toHaveLength(2);
    // SearchApi ran at t=0, aborted at t=6000, Firecrawl started at t=6000 with <=6000ms remaining
    expect(callTimestamps[1] - callTimestamps[0]).toBe(6_000);
    expect(firecrawlBodyTimeout).toBeLessThanOrEqual(6_000);

    // Default timeoutMs (9_000): SearchApi gets <= 6_000 ms (5_400 ms), Firecrawl uses remaining time
    resetInstallerSearchStateForTests();
    vi.setSystemTime(new Date("2026-12-09T12:10:00.000Z"));
    const defaultCallTimes: number[] = [];
    const defaultTimeoutFetch = vi.fn((input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      defaultCallTimes.push(Date.now());
      if (url.startsWith("https://www.searchapi.io/")) {
        return new Promise<Response>((_, reject) => {
          init?.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
        });
      }
      return new Promise<Response>((_, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
      });
    });

    const bothTimeoutPromise = searchLocalInstallers(
      {
        trade: "solar",
        query: "solar Austin TX",
        location: "Austin",
        stateCode: "TX",
        stateName: "Texas",
      },
      {
        fetchImpl: defaultTimeoutFetch as unknown as typeof fetch,
        env: { SEARCHAPI_API_KEY: "sa-key", FIRECRAWL_API_KEY: "fc-key" },
      },
    );

    await vi.advanceTimersByTimeAsync(5_400);
    await vi.advanceTimersByTimeAsync(3_600);
    const bothTimeoutRes = await bothTimeoutPromise;

    expect(bothTimeoutRes).toEqual({ candidates: [], status: "error" });
    expect(defaultCallTimes).toHaveLength(2);
    expect(defaultCallTimes[1] - defaultCallTimes[0]).toBe(5_400);
    expect(Date.now() - defaultCallTimes[0]).toBe(9_000);
  });

  it("falls back to Firecrawl when SearchApi returns 0 usable websites and never caches transient errors", async () => {
    // 1) SearchApi 200 with 0 usable direct websites -> Firecrawl 200 succeeds
    const fetchZeroUsable = vi.fn(async (input: string | URL | Request) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url.startsWith("https://www.searchapi.io/")) {
        return jsonResponse({
          local_results: [
            { title: "No Site", domain: "nosite.example" },
            { title: "Google Page", website: "https://g.page/r/12345" },
            { title: "Yelp", website: "https://www.yelp.com/biz/test" },
          ],
        });
      }
      return jsonResponse({
        success: true,
        data: [{ url: "https://directpropane.example", title: "Direct Propane Co" }],
      });
    });

    const params = {
      trade: "propane" as const,
      query: "propane supplier Boise ID",
      location: "Boise",
      stateCode: "ID",
      stateName: "Idaho",
    };

    const fallbackOk = await searchLocalInstallers(params, {
      fetchImpl: fetchZeroUsable as unknown as typeof fetch,
      env: { SEARCHAPI_API_KEY: "sa-key", FIRECRAWL_API_KEY: "fc-key" },
    });
    expect(fallbackOk.status).toBe("ok");
    expect(fallbackOk.candidates).toHaveLength(1);
    expect(fallbackOk.candidates[0].domain).toBe("directpropane.example");

    // 2) SearchApi 0 usable websites + Firecrawl 500 -> error AND NOT cached
    resetInstallerSearchStateForTests();
    let attempt = 0;
    const fetchFallbackErrorThenRecover = vi.fn(async (input: string | URL | Request) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url.startsWith("https://www.searchapi.io/")) {
        return jsonResponse({ local_results: [{ title: "No Site Only" }] });
      }
      attempt += 1;
      if (attempt === 1) {
        return jsonResponse({ error: "Firecrawl down" }, 500);
      }
      return jsonResponse({
        success: true,
        data: [{ url: "https://recoveredpropane.example", title: "Recovered Propane" }],
      });
    });

    const errRes = await searchLocalInstallers(params, {
      fetchImpl: fetchFallbackErrorThenRecover as unknown as typeof fetch,
      env: { SEARCHAPI_API_KEY: "sa-key", FIRECRAWL_API_KEY: "fc-key" },
    });
    expect(errRes).toEqual({ candidates: [], status: "error" });

    const recoveredRes = await searchLocalInstallers(params, {
      fetchImpl: fetchFallbackErrorThenRecover as unknown as typeof fetch,
      env: { SEARCHAPI_API_KEY: "sa-key", FIRECRAWL_API_KEY: "fc-key" },
    });
    expect(recoveredRes.status).toBe("ok");
    expect(recoveredRes.candidates[0]?.domain).toBe("recoveredpropane.example");

    // 3) SearchApi-only HTTP 500 -> error AND NOT cached
    resetInstallerSearchStateForTests();
    let saCalls = 0;
    const fetchSaErrorThenOk = vi.fn(async () => {
      saCalls += 1;
      if (saCalls === 1) return jsonResponse({ error: "Rate limited" }, 429);
      return jsonResponse({
        local_results: [{ title: "Boise Propane", website: "https://boisepropane.example" }],
      });
    });

    const saErr = await searchLocalInstallers(params, {
      fetchImpl: fetchSaErrorThenOk as unknown as typeof fetch,
      env: { SEARCHAPI_API_KEY: "sa-key" },
    });
    expect(saErr).toEqual({ candidates: [], status: "error" });

    const saOk = await searchLocalInstallers(params, {
      fetchImpl: fetchSaErrorThenOk as unknown as typeof fetch,
      env: { SEARCHAPI_API_KEY: "sa-key" },
    });
    expect(saOk.status).toBe("ok");
    expect(saOk.candidates[0]?.domain).toBe("boisepropane.example");

    // 4) SearchApi-only HTTP 200 with 0 usable websites -> ok (empty) without error
    resetInstallerSearchStateForTests();
    const fetchSaZeroOnly = vi.fn(async () =>
      jsonResponse({ local_results: [{ title: "No Site", domain: "nosite.example" }] }),
    );
    const saZero = await searchLocalInstallers(params, {
      fetchImpl: fetchSaZeroOnly as unknown as typeof fetch,
      env: { SEARCHAPI_API_KEY: "sa-key" },
    });
    expect(saZero).toEqual({ candidates: [], status: "ok" });

    // 5) SearchApi HTTP 200 payload { error: ... } triggers Firecrawl fallback
    resetInstallerSearchStateForTests();
    const fetchPayloadError = vi.fn(async (input: string | URL | Request) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url.startsWith("https://www.searchapi.io/")) {
        return jsonResponse({ error: "Invalid request" }, 200);
      }
      return jsonResponse({
        success: true,
        data: [{ url: "https://payloadfallback.example", title: "Payload Fallback Co" }],
      });
    });
    const payloadFallbackRes = await searchLocalInstallers(params, {
      fetchImpl: fetchPayloadError as unknown as typeof fetch,
      env: { SEARCHAPI_API_KEY: "sa-key", FIRECRAWL_API_KEY: "fc-key" },
    });
    expect(payloadFallbackRes.status).toBe("ok");
    expect(payloadFallbackRes.candidates[0]?.domain).toBe("payloadfallback.example");
  });

  it("uses Firecrawl directly when SEARCHAPI_API_KEY is unset", async () => {
    const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      calls.push({ url, body: JSON.parse(String(init?.body)) as Record<string, unknown> });
      return jsonResponse({
        success: true,
        data: {
          web: [
            {
              url: "https://maineheatpumps.example",
              title: "Maine Heat Pumps LLC",
              description: "Cold-climate HVAC specialist",
            },
          ],
        },
      });
    });

    const rawQuery = 'cold climate heat pump -site:yelp.com "Portland Maine"';
    const res = await searchLocalInstallers(
      {
        trade: "heat-pump",
        query: rawQuery,
        location: "Portland",
        stateCode: "ME",
        stateName: "Maine",
      },
      {
        fetchImpl: fetchMock as unknown as typeof fetch,
        env: { FIRECRAWL_API_KEY: "fc-only-key" },
      },
    );

    expect(res.status).toBe("ok");
    expect(res.candidates[0]?.domain).toBe("maineheatpumps.example");
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe("https://api.firecrawl.dev/v2/search");
    expect(calls[0].body.query).toBe(rawQuery);
    expect(calls[0].body.excludeDomains).toEqual(BLOCKED_DIRECTORY_DOMAINS);
    expect(BLOCKED_DIRECTORY_DOMAINS).toContain("g.page");
    expect(BLOCKED_DIRECTORY_DOMAINS).toContain("goo.gl");
  });

  it("serves /api/ai/local-installers when ONLY SEARCHAPI_API_KEY is set", async () => {
    const searchSecret = "sa-route-only-key";
    vi.stubEnv("SEARCHAPI_API_KEY", searchSecret);
    vi.stubEnv("FIRECRAWL_API_KEY", "");
    vi.stubEnv("CREDITS_ROUTER_API_KEY", "");

    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      expect(url).toContain("https://www.searchapi.io/api/v1/search");
      expect(url).not.toContain(searchSecret);
      expect((init?.headers as Record<string, string>)?.Authorization).toBe(`Bearer ${searchSecret}`);

      return jsonResponse({
        local_results: [
          {
            title: "Google Shortlink",
            website: "https://g.page/r/invalid-direct",
          },
          {
            title: "Missing Website Co",
            domain: "missing.example",
          },
          {
            title: "Texas SunCraft Solar",
            website: "https://texassuncraft.example/solar",
            type: "Solar energy company",
            rating: 4.8,
            reviews: 94,
            address: "800 Barton Springs Rd, Austin, TX 78704",
            phone: "(512) 555-0199",
            hours: "Open 9 AM–5 PM",
            place_id: "ChIJ_tx_suncraft",
          },
        ],
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const req = new Request("https://voltpayback.com/api/ai/local-installers", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "https://voltpayback.com",
        host: "voltpayback.com",
        "sec-fetch-site": "same-origin",
        "x-forwarded-for": "198.51.100.42",
      },
      body: JSON.stringify({
        trade: "solar",
        location: "Austin",
        stateCode: "TX",
        projectContext: "8.4 kW rooftop solar + battery",
      }),
    });

    const res = await localInstallersPost(req);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      source: string;
      searchStatus: string;
      location: string;
      installers: Array<{
        name: string;
        url: string;
        domain: string;
        rating?: number;
        reviews?: number;
        phone?: string;
        address?: string;
        hours?: string;
        placeId?: string;
      }>;
    };

    expect(body.searchStatus).toBe("ok");
    expect(body.source).toBe("direct-search");
    expect(body.location).toBe("Austin, TX");
    expect(body.installers).toHaveLength(1);
    expect(body.installers[0]).toMatchObject({
      name: "Texas SunCraft Solar",
      url: "https://texassuncraft.example/solar",
      domain: "texassuncraft.example",
      rating: 4.8,
      reviews: 94,
      phone: "(512) 555-0199",
      address: "800 Barton Springs Rd, Austin, TX 78704",
      hours: "Open 9 AM–5 PM",
      placeId: "ChIJ_tx_suncraft",
    });
  });

  it("clamps rating (0..5), truncates reviews (>=0), and formats 0/1/127 without (0 reviews)", async () => {
    expect(formatRatingLabel(4.9, 127)).toBe("4.9★ (127 reviews)");
    expect(formatRatingLabel(4.8, 1)).toBe("4.8★ (1 review)");
    expect(formatRatingLabel(4.6, 0)).toBe("4.6★");
    expect(formatRatingLabel(4.6, undefined)).toBe("4.6★");
    expect(formatRatingLabel(7.2, -5)).toBe("5★");
    expect(formatRatingLabel(-1.4, 3.9)).toBe("0★ (3 reviews)");
    expect(formatRatingLabel(Number.NaN, 12)).toBeNull();

    const filtered = filterDirectInstallerResults([
      {
        url: "https://clamp-high.example",
        title: "Clamp High Solar",
        rating: 8.5,
        reviews: 127.9,
      },
      {
        url: "https://clamp-zero.example",
        title: "Clamp Zero Solar",
        rating: -2,
        reviews: -4.8,
      },
      {
        url: "https://clamp-one.example",
        title: "Clamp One Solar",
        rating: 4.9,
        reviews: 1.7,
      },
      {
        url: "https://clamp-bad.example",
        title: "Clamp Bad Numerics",
        rating: Number.POSITIVE_INFINITY,
        reviews: Number.NaN,
      },
    ]);

    expect(filtered[0]).toMatchObject({ rating: 5, reviews: 127 });
    expect(filtered[1]).toMatchObject({ rating: 0, reviews: 0 });
    expect(filtered[2]).toMatchObject({ rating: 4.9, reviews: 1 });
    expect("rating" in filtered[3]).toBe(false);
    expect("reviews" in filtered[3]).toBe(false);

    const fetchMock = vi.fn(async () =>
      jsonResponse({
        local_results: [
          {
            title: "Zero Reviews Solar",
            website: "https://zeroreviews.example",
            type: "Solar energy company",
            rating: 4.6,
            reviews: 0,
            address: "100 Oak St, Austin, TX",
          },
          {
            title: "One Review Solar",
            website: "https://onereview.example",
            type: "Solar energy company",
            rating: 5,
            reviews: 1,
          },
          {
            title: "Many Reviews Solar",
            website: "https://manyreviews.example",
            type: "Solar energy company",
            rating: 6.8,
            reviews: 127.4,
          },
          {
            title: "Negative Rating Solar",
            website: "https://negrating.example",
            type: "Solar energy company",
            rating: -3,
            reviews: -10,
          },
        ],
      }),
    );

    const res = await searchLocalInstallers(
      {
        trade: "solar",
        query: "solar Austin TX",
        location: "Austin",
        stateCode: "TX",
        stateName: "Texas",
      },
      {
        fetchImpl: fetchMock as unknown as typeof fetch,
        env: { SEARCHAPI_API_KEY: "sa-key" },
      },
    );

    expect(res.status).toBe("ok");
    expect(res.candidates).toHaveLength(4);

    expect(res.candidates[0]).toMatchObject({ rating: 4.6, reviews: 0 });
    expect(res.candidates[0].description).toBe("Solar energy company · 4.6★ · 100 Oak St, Austin, TX");
    expect(res.candidates[0].description).not.toContain("0 review");

    expect(res.candidates[1]).toMatchObject({ rating: 5, reviews: 1 });
    expect(res.candidates[1].description).toBe("Solar energy company · 5★ (1 review)");

    expect(res.candidates[2]).toMatchObject({ rating: 5, reviews: 127 });
    expect(res.candidates[2].description).toBe("Solar energy company · 5★ (127 reviews)");

    expect(res.candidates[3]).toMatchObject({ rating: 0, reviews: 0 });
    expect(res.candidates[3].description).toBe("Solar energy company · 0★");
    expect(res.candidates[3].description).not.toContain("0 review");
  });

  it("keeps fallback card descriptions free of duplicate structured meta and phone numbers", () => {
    const fallback = mapCandidatesToFallback(
      [
        {
          url: "https://lonestar.example",
          domain: "lonestar.example",
          title: "Lonestar Direct Solar - Austin",
          description:
            "Solar energy company · 4.9★ (128 reviews) · 123 Congress Ave, Austin, TX 78701 · (512) 555-0142 · Open 8 AM–6 PM",
          rating: 4.9,
          reviews: 128,
          phone: "(512) 555-0142",
          address: "123 Congress Ave, Austin, TX 78701",
          hours: "Open 8 AM–6 PM",
          placeId: "ChIJ_lonestar",
        },
        {
          url: "https://hillcountry.example",
          domain: "hillcountry.example",
          title: "Hill Country Sunworks",
          description: "Solar energy contractor · 4.7★ · 450 Lamar Blvd, Austin, TX · Closes soon · 5 PM",
          rating: 4.7,
          address: "450 Lamar Blvd, Austin, TX",
          hours: "Closes soon · 5 PM",
        },
        {
          url: "https://nometaonly.example",
          domain: "nometaonly.example",
          title: "Meta Only Solar",
          description: "4.8★ (1 review) · 900 Pine St, Austin, TX · (512) 555-0100 · Open 24 hours",
          rating: 4.8,
          reviews: 1,
          phone: "(512) 555-0100",
          address: "900 Pine St, Austin, TX",
          hours: "Open 24 hours",
        },
        {
          url: "https://firecrawlweb.example",
          domain: "firecrawlweb.example",
          title: "Firecrawl Direct Solar",
          description: "Independent local solar EPC · (512) 555-0177",
        },
      ],
      "Austin, TX",
    );

    expect(fallback[0].whyRelevant).toBe("Solar energy company");
    expect(fallback[0].whyRelevant).not.toContain("4.9★");
    expect(fallback[0].whyRelevant).not.toContain("128 reviews");
    expect(fallback[0].whyRelevant).not.toContain("123 Congress Ave");
    expect(fallback[0].whyRelevant).not.toContain("555-0142");
    expect(fallback[0].whyRelevant).not.toContain("[phone omitted]");
    expect(fallback[0].whyRelevant).not.toContain("Open 8 AM–6 PM");
    expect(fallback[0]).toMatchObject({
      rating: 4.9,
      reviews: 128,
      phone: "(512) 555-0142",
      address: "123 Congress Ave, Austin, TX 78701",
      hours: "Open 8 AM–6 PM",
    });

    expect(fallback[1].whyRelevant).toBe("Solar energy contractor");
    expect(fallback[1].whyRelevant).not.toContain("Closes soon");
    expect(fallback[1].whyRelevant).not.toContain("450 Lamar Blvd");

    expect(fallback[2].whyRelevant).toBe("Direct local company website discovered via web search.");
    expect(fallback[2].whyRelevant).not.toContain("900 Pine St");
    expect(fallback[2].whyRelevant).not.toContain("[phone omitted]");

    expect(fallback[3].whyRelevant).toBe("Independent local solar EPC");
    expect(fallback[3].whyRelevant).not.toContain("555-0177");
    expect(fallback[3].whyRelevant).not.toContain("[phone omitted]");

    expect(
      cleanFallbackDescription({
        url: "https://grounded.example",
        domain: "grounded.example",
        title: "Grounded Solar",
        description: "Solar installer · 5★ (10 reviews) · 10 Main St · (512) 555-0188 · Open 9–5",
        rating: 5,
        reviews: 10,
        address: "10 Main St",
        phone: "(512) 555-0188",
        hours: "Open 9–5",
      }),
    ).toBe("Solar installer");

    const groundedWithEmptyWhy = enforceGroundedInstallers(
      [{ name: "Lonestar", url: "https://lonestar.example", locationNote: "Austin, TX", whyRelevant: "" }],
      [
        {
          url: "https://lonestar.example",
          domain: "lonestar.example",
          title: "Lonestar",
          description: "Solar energy company · 4.9★ (128 reviews) · 123 Congress Ave · (512) 555-0142",
          rating: 4.9,
          reviews: 128,
          address: "123 Congress Ave",
          phone: "(512) 555-0142",
        },
      ],
    );
    expect(groundedWithEmptyWhy[0].whyRelevant).toBe("Solar energy company");
  });

  it("skips Firecrawl fallback when remaining deadline < 1_000 ms, keeps body.timeout < timeoutMs, and enforces body-read timeout", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-09T12:00:00.000Z"));

    // 1) Remaining deadline < 1_000 ms (timeoutMs=2_000 -> SearchApi gets 1_200 ms -> remaining 800 ms < 1_000 ms)
    const calledUrls: string[] = [];
    const skipFallbackFetch = vi.fn((input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      calledUrls.push(url);
      return new Promise<Response>((_, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
      });
    });

    const skipPromise = searchLocalInstallers(
      {
        trade: "solar",
        query: "solar Austin TX",
        location: "Austin",
        stateCode: "TX",
        stateName: "Texas",
        timeoutMs: 2_000,
      },
      {
        fetchImpl: skipFallbackFetch as unknown as typeof fetch,
        env: { SEARCHAPI_API_KEY: "sa-key", FIRECRAWL_API_KEY: "fc-key" },
      },
    );

    await vi.advanceTimersByTimeAsync(1_200);
    const skipRes = await skipPromise;
    expect(skipRes).toEqual({ candidates: [], status: "error" });
    expect(calledUrls).toHaveLength(1);
    expect(calledUrls[0]).toContain("searchapi.io");

    // 2) body.timeout < timeoutMs across fallback (remaining 1_200 ms) and direct Firecrawl (1_000 ms & 1_200 ms)
    resetInstallerSearchStateForTests();
    const observedTimeouts: Array<{ totalRemainingMs: number; bodyTimeout: number }> = [];
    const bodyTimeoutFetch = vi.fn((input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url.startsWith("https://www.searchapi.io/")) {
        return new Promise<Response>((_, reject) => {
          init?.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
        });
      }
      const parsedBody = JSON.parse(String(init?.body)) as { timeout: number };
      observedTimeouts.push({ totalRemainingMs: 1_200, bodyTimeout: parsedBody.timeout });
      return Promise.resolve(
        jsonResponse({
          success: true,
          data: [{ url: "https://budgetok.example", title: "Budget OK Solar" }],
        }),
      );
    });

    const fallbackWith1200Promise = searchLocalInstallers(
      {
        trade: "solar",
        query: "solar Austin TX",
        location: "Austin",
        stateCode: "TX",
        stateName: "Texas",
        timeoutMs: 3_000,
      },
      {
        fetchImpl: bodyTimeoutFetch as unknown as typeof fetch,
        env: { SEARCHAPI_API_KEY: "sa-key", FIRECRAWL_API_KEY: "fc-key" },
      },
    );
    await vi.advanceTimersByTimeAsync(1_800);
    const fallbackWith1200Res = await fallbackWith1200Promise;
    expect(fallbackWith1200Res.status).toBe("ok");
    expect(observedTimeouts[0].bodyTimeout).toBeLessThan(1_200);
    expect(observedTimeouts[0].bodyTimeout).toBeGreaterThan(0);

    for (const directTimeout of [1_000, 1_200, 9_000]) {
      resetInstallerSearchStateForTests();
      let seenBodyTimeout = 0;
      const directFetch = vi.fn(async (_input: string | URL | Request, init?: RequestInit) => {
        seenBodyTimeout = (JSON.parse(String(init?.body)) as { timeout: number }).timeout;
        return jsonResponse({
          success: true,
          data: [{ url: `https://direct-${directTimeout}.example`, title: "Direct Solar" }],
        });
      });
      await searchLocalInstallers(
        {
          trade: "solar",
          query: "solar Austin TX",
          location: "Austin",
          stateCode: "TX",
          stateName: "Texas",
          timeoutMs: directTimeout,
        },
        {
          fetchImpl: directFetch as unknown as typeof fetch,
          env: { FIRECRAWL_API_KEY: "fc-key" },
        },
      );
      expect(seenBodyTimeout).toBeGreaterThan(0);
      expect(seenBodyTimeout).toBeLessThan(directTimeout);
    }

    // 3) Body-read timeout: fetch resolves immediately, res.json() stalls -> timeout still fires and aborts signal
    resetInstallerSearchStateForTests();
    let searchApiSignal: AbortSignal | undefined;
    const stalledSearchApiBodyFetch = vi.fn((input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url.startsWith("https://www.searchapi.io/")) {
        searchApiSignal = init?.signal ?? undefined;
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () => new Promise<unknown>(() => {}),
        } as unknown as Response);
      }
      return Promise.resolve(
        jsonResponse({
          success: true,
          data: [{ url: "https://bodyreadfallback.example", title: "Body Read Fallback Solar" }],
        }),
      );
    });

    const saBodyStallPromise = searchLocalInstallers(
      {
        trade: "solar",
        query: "solar Austin TX",
        location: "Austin",
        stateCode: "TX",
        stateName: "Texas",
        timeoutMs: 5_000,
      },
      {
        fetchImpl: stalledSearchApiBodyFetch as unknown as typeof fetch,
        env: { SEARCHAPI_API_KEY: "sa-key", FIRECRAWL_API_KEY: "fc-key" },
      },
    );

    await vi.advanceTimersByTimeAsync(2_999);
    expect(searchApiSignal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    const saBodyStallRes = await saBodyStallPromise;
    expect(searchApiSignal?.aborted).toBe(true);
    expect(saBodyStallRes.status).toBe("ok");
    expect(saBodyStallRes.candidates[0]?.domain).toBe("bodyreadfallback.example");

    // 4) Firecrawl body-read stall + clearTimeout stays in outer finally AFTER await res.json()
    resetInstallerSearchStateForTests();
    const clearTimeoutSpy = vi.spyOn(globalThis, "clearTimeout");
    let firecrawlSignal: AbortSignal | undefined;
    const stalledFirecrawlBodyFetch = vi.fn((input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url.startsWith("https://www.searchapi.io/")) {
        return Promise.resolve(jsonResponse({ error: "SearchApi down" }, 503));
      }
      firecrawlSignal = init?.signal ?? undefined;
      return Promise.resolve({
        ok: true,
        status: 200,
        json: () => new Promise<unknown>(() => {}),
      } as unknown as Response);
    });

    const fcBodyStallPromise = searchLocalInstallers(
      {
        trade: "solar",
        query: "solar Austin TX",
        location: "Austin",
        stateCode: "TX",
        stateName: "Texas",
        timeoutMs: 4_000,
      },
      {
        fetchImpl: stalledFirecrawlBodyFetch as unknown as typeof fetch,
        env: { SEARCHAPI_API_KEY: "sa-key", FIRECRAWL_API_KEY: "fc-key" },
      },
    );

    await vi.advanceTimersByTimeAsync(3_999);
    expect(firecrawlSignal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    const fcBodyStallRes = await fcBodyStallPromise;
    expect(firecrawlSignal?.aborted).toBe(true);
    expect(fcBodyStallRes).toEqual({ candidates: [], status: "error" });

    // Confirm clearTimeout is NOT called when headers arrive before res.json() resolves
    resetInstallerSearchStateForTests();
    clearTimeoutSpy.mockClear();
    let resolveJson!: (val: unknown) => void;
    const delayedJsonFetch = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: () =>
        new Promise<unknown>((resolve) => {
          resolveJson = resolve;
        }),
    }) as unknown as Response);

    const delayedPromise = searchLocalInstallers(
      {
        trade: "solar",
        query: "solar Austin TX",
        location: "Austin",
        stateCode: "TX",
        stateName: "Texas",
        timeoutMs: 4_000,
      },
      {
        fetchImpl: delayedJsonFetch as unknown as typeof fetch,
        env: { FIRECRAWL_API_KEY: "fc-key" },
      },
    );

    await vi.advanceTimersByTimeAsync(200);
    expect(clearTimeoutSpy).not.toHaveBeenCalled();
    resolveJson({
      success: true,
      data: [{ url: "https://delayedjson.example", title: "Delayed JSON Solar" }],
    });
    const delayedRes = await delayedPromise;
    expect(delayedRes.status).toBe("ok");
    expect(clearTimeoutSpy).toHaveBeenCalledTimes(1);
  });
});
