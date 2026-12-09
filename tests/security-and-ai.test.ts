import { afterEach, describe, expect, it, vi } from "vitest";
import {
  enforceGroundedInstallers,
  filterDirectInstallerResults,
  isBlockedDirectoryDomain,
} from "@/lib/local-installers";
import { buildDeterministicSolarAudit } from "@/lib/quote-audit";
import { DailyCap } from "@/lib/rate-limit";
import {
  detectImageMagicMime,
  isAllowedOrigin,
  isExactJsonContentType,
  isSafeHttpUrl,
} from "@/lib/request-security";

describe("Hardened HTTP security guards", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("blocks cross-site Sec-Fetch-Site and blocks localhost Origin in production", () => {
    vi.stubEnv("NODE_ENV", "production");

    const crossSiteReq = new Request("https://voltpayback.com/api/ai/solar-quote-audit", {
      method: "POST",
      headers: { "sec-fetch-site": "cross-site" },
    });
    expect(isAllowedOrigin(crossSiteReq)).toBe(false);

    const localhostProdReq = new Request("https://voltpayback.com/api/ai/solar-quote-audit", {
      method: "POST",
      headers: { origin: "http://localhost:3000", host: "voltpayback.com" },
    });
    expect(isAllowedOrigin(localhostProdReq)).toBe(false);

    const evilOriginReq = new Request("https://voltpayback.com/api/ai/solar-quote-audit", {
      method: "POST",
      headers: { origin: "https://evil-drainer.example", host: "voltpayback.com" },
    });
    expect(isAllowedOrigin(evilOriginReq)).toBe(false);

    const legitReq = new Request("https://voltpayback.com/api/ai/solar-quote-audit", {
      method: "POST",
      headers: { origin: "https://voltpayback.com", host: "voltpayback.com", "sec-fetch-site": "same-origin" },
    });
    expect(isAllowedOrigin(legitReq)).toBe(true);
  });

  it("enforces exact application/json Content-Type (415 guard)", () => {
    expect(
      isExactJsonContentType(
        new Request("https://voltpayback.com/api/test", {
          headers: { "content-type": "application/json; charset=utf-8" },
        }),
      ),
    ).toBe(true);
    expect(
      isExactJsonContentType(
        new Request("https://voltpayback.com/api/test", {
          headers: { "content-type": "text/plain; x=application/json" },
        }),
      ),
    ).toBe(false);
    expect(
      isExactJsonContentType(
        new Request("https://voltpayback.com/api/test", {
          headers: { "content-type": "multipart/form-data; boundary=abc" },
        }),
      ),
    ).toBe(false);
  });

  it("validates public http(s) URLs and magic-byte image headers", () => {
    expect(isSafeHttpUrl("https://suncoastsolar.example/residential")).toBe(true);
    expect(isSafeHttpUrl("http://127.0.0.1/admin")).toBe(false);
    expect(isSafeHttpUrl("http://169.254.169.254/latest/meta-data")).toBe(false);
    expect(isSafeHttpUrl("javascript:alert(1)")).toBe(false);

    const pngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 1]);
    expect(detectImageMagicMime(pngHeader)).toBe("image/png");
    const fakeText = Buffer.from("not actually an image file");
    expect(detectImageMagicMime(fakeText)).toBeNull();
  });

  it("enforces UTC DailyCap accurately", () => {
    let now = Date.parse("2026-12-03T12:00:00Z");
    const cap = new DailyCap(2, () => now);
    expect(cap.tryConsume()).toBe(true);
    expect(cap.tryConsume()).toBe(true);
    expect(cap.tryConsume()).toBe(false);
    now = Date.parse("2026-12-04T00:01:00Z");
    expect(cap.tryConsume()).toBe(true);
  });
});

describe("Directory blocklist, verbatim URL grounding & deterministic quote audit", () => {
  it("strips Yelp, Angi, EnergySage, SolarReviews and enforces verbatim URL allow-list", () => {
    expect(isBlockedDirectoryDomain("www.yelp.com")).toBe(true);
    expect(isBlockedDirectoryDomain("angi.com")).toBe(true);
    expect(isBlockedDirectoryDomain("energysage.com")).toBe(true);
    expect(isBlockedDirectoryDomain("solarreviews.com")).toBe(true);
    expect(isBlockedDirectoryDomain("homeguide.com")).toBe(true);
    expect(isBlockedDirectoryDomain("solarquotes.com")).toBe(true);
    expect(isBlockedDirectoryDomain("nabcep.org")).toBe(true);
    expect(isBlockedDirectoryDomain("g.page")).toBe(true);
    expect(isBlockedDirectoryDomain("goo.gl")).toBe(true);
    expect(isBlockedDirectoryDomain("maps.app.goo.gl")).toBe(true);
    expect(isBlockedDirectoryDomain("austinsolarpros.com")).toBe(false);

    const filtered = filterDirectInstallerResults([
      { url: "https://www.yelp.com/biz/fake", title: "Yelp Solar" },
      { url: "https://www.energysage.com/local-data/", title: "EnergySage" },
      { url: "https://www.angi.com/companylist/solar.htm", title: "Angi Solar" },
      { url: "https://lonestarsolar.example/home", title: "Lone Star Solar Co", description: "NABCEP Austin installer" },
    ]);
    expect(filtered).toHaveLength(1);
    expect(filtered[0].domain).toBe("lonestarsolar.example");

    const grounded = enforceGroundedInstallers(
      [
        { name: "Hallucinated Co", url: "https://invented.example", locationNote: "Austin", whyRelevant: "Fake" },
        { name: "Lone Star Solar", url: "https://lonestarsolar.example/home", locationNote: "Austin, TX", whyRelevant: "Local NABCEP" },
      ],
      filtered,
    );
    expect(grounded).toHaveLength(1);
    expect(grounded[0].url).toBe("https://lonestarsolar.example/home");
  });

  it("flags high markup, hidden dealer fee, and expired 25D federal credit pitches", () => {
    const audit = buildDeterministicSolarAudit({
      stateCode: "CA",
      quoteText:
        "9.2 kW solar system. Financed total $39,500 at 3.99% APR. Cash price $28,000. Includes 30% Federal Tax Credit savings.",
    });
    expect(audit.verdict).toBe("high-markup-trap");
    expect(audit.extracted.mentionsExpiredFederal25d).toBe(true);
    expect(audit.extracted.estimatedDealerFeeUsd).toBe(11_500);
    expect(audit.negotiationQuestions).toHaveLength(4);
  });

  it("never misreads battery/annual kWh as solar kW DC and ignores negated 25D disclaimers", () => {
    const withBatteryText = buildDeterministicSolarAudit({
      stateCode: "CA",
      quoteText: "Battery: 13.5 kWh LFP storage + 8.2 kW DC solar array. Total contract price $32,800.",
    });
    expect(withBatteryText.extracted.systemSizeKw).toBe(8.2);

    const annualFirst = buildDeterministicSolarAudit({
      stateCode: "TX",
      quoteText: "Estimated output 11,500 kWh/yr from an 8 kW system. Cash price $21,600. Quotes do not include the expired 30% federal tax credit.",
    });
    expect(annualFirst.extracted.systemSizeKw).toBe(8);
    expect(annualFirst.extracted.estimatedAnnualKwh).toBe(11_500);
    expect(annualFirst.extracted.mentionsExpiredFederal25d).toBe(false);
  });
});
