import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import HomePage from "@/app/page";
import { SolarPaybackCalculator } from "@/components/calculators/SolarPaybackCalculator";
import { SolarQuoteAuditWidget } from "@/components/SolarQuoteAuditWidget";
import { sanitizeEvent, statusBucket, stripUrlForAnalytics } from "@/lib/analytics";
import {
  buildDefaultSolarInput,
  calculateSolarPayback,
  PANEL_WATTAGE,
  solarOffsetTarget,
} from "@/lib/energy/solar-payback";
import {
  buildPanelCountExample,
  formatPanelCount,
  formatPaybackYears,
  formatSignedUsd,
} from "@/lib/energy/solar-result-format";
import {
  compressImageForUpload,
  computeDownscaledSize,
  describeCompression,
  formatBytes,
  ImageCompressError,
  MAX_COMPRESSED_BYTES,
  MAX_IMAGE_EDGE_PX,
  MAX_SOURCE_BYTES,
  type ImageCodec,
  type ImageSize,
} from "@/lib/image-compress";
import { shouldResyncFromUrl } from "@/lib/job";
import { buildDeterministicSolarAudit, type SolarQuoteAuditResult } from "@/lib/quote-audit";
import { auditErrorMessage, readAuditResponse } from "@/lib/quote-audit-client";
import { formatAuditForClipboard } from "@/lib/quote-audit-copy";

const blobOf = (bytes: number, type: string) => new Blob([new Uint8Array(bytes)], { type });

interface EncodeCall {
  size: ImageSize;
  quality: number;
}

function fakeCodec(opts: {
  width?: number;
  height?: number;
  encodedBytes?: (size: ImageSize, quality: number) => number;
  failDecode?: boolean;
}) {
  const calls: EncodeCall[] = [];
  let released = 0;
  const codec: ImageCodec = {
    async decode() {
      if (opts.failDecode) throw new Error("decode failed");
      return {
        width: opts.width ?? 4032,
        height: opts.height ?? 3024,
        async encodeJpeg(size, quality) {
          calls.push({ size, quality });
          return blobOf(opts.encodedBytes?.(size, quality) ?? 400_000, "image/jpeg");
        },
        release() {
          released += 1;
        },
      };
    },
    async toBase64(blob) {
      return `b64:${blob.size}:${blob.type}`;
    },
  };
  return { codec, calls, released: () => released };
}

describe("image-compress", () => {
  it("fits the long edge inside 1568 px without enlarging small images", () => {
    expect(computeDownscaledSize(4032, 3024)).toEqual({ width: 1568, height: 1176 });
    expect(computeDownscaledSize(3024, 4032)).toEqual({ width: 1176, height: 1568 });
    expect(computeDownscaledSize(1200, 800)).toEqual({ width: 1200, height: 800 });
    expect(computeDownscaledSize(1568, 1568)).toEqual({ width: 1568, height: 1568 });
    expect(computeDownscaledSize(20000, 10)).toEqual({ width: 1568, height: 1 });
    expect(computeDownscaledSize(0, 0)).toEqual({ width: 1, height: 1 });
    expect(computeDownscaledSize(Number.NaN, 100)).toEqual({ width: 1, height: 1 });
  });

  it("formats byte sizes for display", () => {
    expect(formatBytes(0)).toBe("0 KB");
    expect(formatBytes(400)).toBe("1 KB");
    expect(formatBytes(412_300)).toBe("412 KB");
    expect(formatBytes(3_600_000)).toBe("3.6 MB");
  });

  it("downscales a 3.6 MB phone photo to a 1568 px JPEG instead of rejecting it", async () => {
    const { codec, calls, released } = fakeCodec({});
    const out = await compressImageForUpload(blobOf(3_600_000, "image/png"), codec);
    expect(out).toMatchObject({
      mediaType: "image/jpeg",
      bytes: 400_000,
      originalBytes: 3_600_000,
      width: 1568,
      height: 1176,
      recompressed: true,
      base64: "b64:400000:image/jpeg",
    });
    expect(calls).toHaveLength(1);
    expect(Math.max(out.width, out.height)).toBeLessThanOrEqual(MAX_IMAGE_EDGE_PX);
    expect(released()).toBe(1);
    expect(describeCompression(out)).toBe("Resized on your device: 3.6 MB → 400 KB (1568 × 1176 px).");
  });

  it("lowers quality, then dimensions, until the JPEG fits the endpoint cap", async () => {
    const { codec, calls } = fakeCodec({
      encodedBytes: (size, quality) =>
        size.width >= 1568 ? 3_000_000 : quality > 0.8 ? MAX_COMPRESSED_BYTES + 1 : 900_000,
    });
    const out = await compressImageForUpload(blobOf(9_000_000, "image/jpeg"), codec);
    expect(calls.map((c) => c.size.width)).toEqual([1568, 1568, 1568, 1176, 1176]);
    expect(calls[1].quality).toBeLessThan(calls[0].quality);
    expect(out.bytes).toBe(900_000);
    expect(out.width).toBe(1176);
    expect(out.bytes).toBeLessThanOrEqual(MAX_COMPRESSED_BYTES);
  });

  it("does not claim a size reduction when re-encoding made a small image larger", async () => {
    const { codec } = fakeCodec({ width: 800, height: 600, encodedBytes: () => 120_000 });
    const out = await compressImageForUpload(blobOf(90_000, "image/webp"), codec);
    expect(describeCompression(out)).toBe("Prepared on your device: 120 KB (800 × 600 px).");
  });

  it("rejects unsupported types and absurdly large files with user-facing messages", async () => {
    const { codec, calls } = fakeCodec({});
    await expect(compressImageForUpload(blobOf(1000, "application/pdf"), codec)).rejects.toMatchObject({
      code: "unsupported-type",
      message: expect.stringContaining("screenshot the pricing page"),
    });
    await expect(compressImageForUpload(blobOf(MAX_SOURCE_BYTES + 1, "image/jpeg"), codec)).rejects.toBeInstanceOf(
      ImageCompressError,
    );
    expect(calls).toHaveLength(0);
  });

  it("falls back to the untouched original only when it is small enough to send", async () => {
    const { codec } = fakeCodec({ failDecode: true });
    const small = await compressImageForUpload(blobOf(200_000, "image/png"), codec);
    expect(small).toMatchObject({ recompressed: false, mediaType: "image/png", bytes: 200_000 });
    expect(describeCompression(small)).toBe("Attached at original size (200 KB).");

    await expect(compressImageForUpload(blobOf(5_000_000, "image/png"), codec)).rejects.toMatchObject({
      code: "decode-failed",
    });
  });

  it("rejects empty or truncated files instead of attaching nothing", async () => {
    const { codec, calls } = fakeCodec({ failDecode: true });
    await expect(compressImageForUpload(blobOf(0, "image/jpeg"), codec)).rejects.toMatchObject({ code: "empty" });
    await expect(compressImageForUpload(blobOf(11, "image/png"), codec)).rejects.toMatchObject({ code: "empty" });
    expect(calls).toHaveLength(0);

    const emptyRead: ImageCodec = { ...codec, toBase64: async () => "" };
    await expect(compressImageForUpload(blobOf(5000, "image/png"), emptyRead)).rejects.toMatchObject({
      code: "decode-failed",
    });
  });

  it("gives up cleanly when no encode ever fits", async () => {
    const { codec, released } = fakeCodec({ encodedBytes: () => MAX_COMPRESSED_BYTES + 1 });
    await expect(compressImageForUpload(blobOf(8_000_000, "image/jpeg"), codec)).rejects.toMatchObject({
      code: "decode-failed",
    });
    expect(released()).toBe(1);
  });
});

const SAMPLE_QUOTE =
  "9.2 kW DC Solar Proposal (22x 415W panels + microinverters). Total financed contract price: $38,600 at 3.99% APR for 25 years. Cash option: $28,500. Estimated Year 1 production: 16,400 kWh/yr. Sales summary deducts a 30% Federal Solar Tax Credit ($11,580) to show 'net cost $27,020'.";

function sampleAudit(): SolarQuoteAuditResult {
  return buildDeterministicSolarAudit({ quoteText: SAMPLE_QUOTE, stateCode: "CA", source: "text-audit" });
}

describe("formatAuditForClipboard", () => {
  it("includes the verdict, key numbers, every red flag and every installer question", () => {
    const audit = sampleAudit();
    const text = formatAuditForClipboard(audit);
    const lines = text.split("\n");

    expect(lines[0]).toBe("VoltPayback solar quote audit: California (CA)");
    expect(lines[1]).toBe(`Verdict: ${audit.verdictHeadline}`);
    expect(text).toContain("System size: 9.2 kW DC");
    expect(text).toContain(`Quoted price: $${audit.extracted.pricePerWattUsd?.toFixed(2)}/W`);
    expect(text).toContain("Quoted APR: 3.99%");
    expect(text).toContain("Federal credit: quote cites the expired Section 25D credit");
    expect(text).toContain(`Red flags (${audit.redFlags.length})`);
    expect(audit.redFlags.length).toBeGreaterThan(0);
    for (const flag of audit.redFlags) expect(text).toContain(`- ${flag}`);
    expect(audit.negotiationQuestions).toHaveLength(4);
    audit.negotiationQuestions.forEach((q, i) => expect(text).toContain(`${i + 1}. ${q}`));
    expect(lines.at(-1)).toContain("voltpayback.com");
    expect(text).not.toMatch(/undefined|null|NaN/);
  });

  it("handles an audit with nothing extracted and flattens multi-line model text", () => {
    const audit = sampleAudit();
    const text = formatAuditForClipboard({
      ...audit,
      verdictHeadline: "Looks  fair\nat first glance",
      redFlags: [],
      negotiationQuestions: ["What is the\n cash price?"],
      extracted: {
        ...audit.extracted,
        systemSizeKw: null,
        pricePerWattUsd: null,
        estimatedDealerFeeUsd: null,
        estimatedDealerFeePct: null,
        loanAprPct: null,
        estimatedAnnualKwh: null,
        mentionsExpiredFederal25d: false,
      },
    });
    expect(text).toContain("Verdict: Looks fair at first glance");
    expect(text).toContain("Quoted price: not found");
    expect(text).toContain("Red flags (0)\n- None flagged");
    expect(text).toContain("1. What is the cash price?");
    expect(text).not.toMatch(/System size|dealer fee|APR/);
  });
});

describe("readAuditResponse", () => {
  const html = (status: number) =>
    new Response("<html><body>Request Entity Too Large</body></html>", {
      status,
      headers: { "content-type": "text/html" },
    });
  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8" } });

  it("turns non-JSON 413, 429 and 5xx bodies into clear messages", async () => {
    await expect(readAuditResponse(html(413))).resolves.toEqual({
      ok: false,
      status: 413,
      message: auditErrorMessage(413),
    });
    expect(auditErrorMessage(413)).toContain("too large");
    expect((await readAuditResponse(html(429)) as { message: string }).message).toContain("Too many audits");
    expect((await readAuditResponse(html(502)) as { message: string }).message).toContain("temporarily unavailable");
    expect((await readAuditResponse(html(404)) as { message: string }).message).toContain("Unable to audit");
  });

  it("prefers the server's JSON error, except the outdated 413 wording", async () => {
    const limited = await readAuditResponse(json(429, { error: "Rate limit reached. Try again in 40 seconds." }));
    expect(limited).toEqual({ ok: false, status: 429, message: "Rate limit reached. Try again in 40 seconds." });
    const tooBig = await readAuditResponse(json(413, { error: "Image exceeds 3.1 MB limit. Crop or compress the proposal image." }));
    expect(tooBig).toMatchObject({ ok: false, message: auditErrorMessage(413) });
  });

  it("never throws on a JSON content type with a broken or wrong-shaped body", async () => {
    const broken = new Response("{not json", { status: 200, headers: { "content-type": "application/json" } });
    await expect(readAuditResponse(broken)).resolves.toMatchObject({ ok: false, status: 200 });
    await expect(readAuditResponse(json(200, { verdictHeadline: "x" }))).resolves.toMatchObject({ ok: false });
    await expect(readAuditResponse(html(200))).resolves.toMatchObject({ ok: false });
  });

  it("rejects a 200 whose numeric fields are missing or mistyped, which would crash formatting", async () => {
    const audit = sampleAudit();
    const { pricePerWattUsd: _omitted, ...withoutPrice } = audit.extracted;
    void _omitted;
    await expect(readAuditResponse(json(200, { ...audit, extracted: withoutPrice }))).resolves.toMatchObject({
      ok: false,
    });
    await expect(
      readAuditResponse(json(200, { ...audit, extracted: { ...audit.extracted, estimatedDealerFeeUsd: "10100" } })),
    ).resolves.toMatchObject({ ok: false });
    await expect(
      readAuditResponse(json(200, { ...audit, extracted: { ...audit.extracted, mentionsExpiredFederal25d: "yes" } })),
    ).resolves.toMatchObject({ ok: false });
  });

  it("classifies successful audits as ok, fallback or empty", async () => {
    const audit = sampleAudit();
    await expect(readAuditResponse(json(200, audit))).resolves.toMatchObject({ ok: true, outcome: "ok" });
    await expect(
      readAuditResponse(json(200, { ...audit, source: "benchmark-fallback" })),
    ).resolves.toMatchObject({ ok: true, outcome: "fallback" });
    await expect(
      readAuditResponse(
        json(200, {
          ...audit,
          extracted: { ...audit.extracted, systemSizeKw: null, pricePerWattUsd: null, quotedTotalUsd: null },
        }),
      ),
    ).resolves.toMatchObject({ ok: true, outcome: "empty" });
  });
});

describe("analytics allowlist", () => {
  it("passes only the enumerated labels for each event", () => {
    expect(sanitizeEvent("calc_engaged", { tool: "solar-payback" })).toEqual({ tool: "solar-payback" });
    expect(sanitizeEvent("result_action", { tool: "quote-audit", action: "copy" })).toEqual({
      tool: "quote-audit",
      action: "copy",
    });
    expect(sanitizeEvent("ai_submit", { tool: "quote-audit", mode: "photo" })).not.toBeNull();
    expect(sanitizeEvent("ai_result", { tool: "quote-audit", outcome: "error", status: "413" })).not.toBeNull();
    expect(sanitizeEvent("ai_apply", { tool: "quote-audit" })).not.toBeNull();
    expect(sanitizeEvent("pro_search", { trade: "solar" })).toEqual({ trade: "solar" });
  });

  it("drops unknown events and any free-form, numeric, missing or extra property", () => {
    expect(sanitizeEvent("quote_text", { tool: "quote-audit" })).toBeNull();
    expect(sanitizeEvent("__proto__", {})).toBeNull();
    expect(sanitizeEvent("pro_search", { trade: "solar", location: "94110" })).toBeNull();
    expect(sanitizeEvent("pro_search", { trade: "123 Main St, Austin TX" })).toBeNull();
    expect(sanitizeEvent("ai_submit", { tool: "quote-audit", mode: "9.2 kW quote for $38,600" })).toBeNull();
    expect(sanitizeEvent("ai_result", { tool: "quote-audit", outcome: "ok", status: 200 })).toBeNull();
    expect(sanitizeEvent("ai_result", { tool: "quote-audit", outcome: "ok" })).toBeNull();
    expect(sanitizeEvent("calc_engaged", { tool: "solar-payback", bill: 210 })).toBeNull();
    expect(sanitizeEvent("calc_engaged", null)).toBeNull();
  });

  it("buckets HTTP statuses", () => {
    expect([200, 204, 413, 429, 400, 422, 503, 500].map(statusBucket)).toEqual([
      "2xx", "2xx", "413", "429", "4xx", "4xx", "5xx", "5xx",
    ]);
    expect(statusBucket(null)).toBe("network");
  });

  it("strips calculator inputs from reported URLs but keeps campaign tags", () => {
    expect(stripUrlForAnalytics("https://voltpayback.com/?st=TX&bill=310&kwh=14000#quote-audit")).toBe(
      "https://voltpayback.com/",
    );
    expect(
      stripUrlForAnalytics("https://voltpayback.com/battery-backup-calculator?utm_source=news&bill=310#st=CA&dkwh=30"),
    ).toBe("https://voltpayback.com/battery-backup-calculator?utm_source=news");
    expect(stripUrlForAnalytics("/relative?bill=310#x")).toBe("/relative");
  });
});

describe("shouldResyncFromUrl", () => {
  it("re-reads the URL for handoff fragments and changed query strings only", () => {
    expect(shouldResyncFromUrl("#st=CA&kw=8&from=tilt", "", "")).toBe(true);
    expect(shouldResyncFromUrl("", "?st=NY&bill=300", "?st=TX&bill=310")).toBe(true);
    expect(shouldResyncFromUrl("", "", "?st=TX&bill=310")).toBe(true);
  });

  it("leaves edited inputs alone for on-page anchors and Back to the same scenario", () => {
    expect(shouldResyncFromUrl("#quote-audit", "?st=TX&bill=310", "?st=TX&bill=310")).toBe(false);
    expect(shouldResyncFromUrl("#main-content", "", "")).toBe(false);
    expect(shouldResyncFromUrl("", "?st=TX&bill=310", "?st=TX&bill=310")).toBe(false);
    expect(shouldResyncFromUrl("#solar-results", "", "")).toBe(false);
  });
});

describe("panel count surfacing", () => {
  it("derives the offset target from the export credit ratio", () => {
    expect(solarOffsetTarget(1)).toBe(0.95);
    expect(solarOffsetTarget(0.85)).toBe(0.95);
    expect(solarOffsetTarget(0.3)).toBe(0.85);
  });

  it("publishes worked examples that match the calculator engine exactly", () => {
    for (const code of ["CA", "TX", "FL", "NY"]) {
      const example = buildPanelCountExample(code);
      const result = calculateSolarPayback(buildDefaultSolarInput(code));
      expect(example.panelCount).toBe(result.panelCount);
      expect(example.systemKw).toBe(result.recommendedSystemKw);
      expect(example.annualUsageKwh).toBe(result.annualUsageKwh);
      expect(example.panelCount).toBeGreaterThanOrEqual(6);
      // Panel count × wattage is the system size the tool reports.
      expect((example.panelCount * PANEL_WATTAGE) / 1000).toBeCloseTo(example.systemKw, 2);
      // The published formula reproduces the count to within one panel of rounding.
      const formulaKw = (example.annualUsageKwh * (example.offsetTargetPct / 100)) / example.yieldPerKwYear1;
      expect(Math.abs((formulaKw * 1000) / PANEL_WATTAGE - example.panelCount)).toBeLessThanOrEqual(1);
    }
  });

  it("formats the sticky bar readouts", () => {
    expect(formatPaybackYears(null)).toBe("> 25 yrs");
    expect(formatPaybackYears(0)).toBe("Month 1");
    expect(formatPaybackYears(7.42)).toBe("7.4 yrs");
    expect(formatSignedUsd(48213)).toBe("+$48,213");
    expect(formatSignedUsd(-1200.4)).toBe("-$1,200");
    expect(formatSignedUsd(0)).toBe("+$0");
    expect(formatPanelCount(1)).toBe("1 panel");
    expect(formatPanelCount(18)).toBe("18 panels");
  });
});

describe("server-rendered markup", () => {
  it("renders the auditor with PDF guidance, the privacy notice and no 3.1 MB limit", () => {
    const html = renderToStaticMarkup(React.createElement(SolarQuoteAuditWidget, {}));
    expect(html).toContain('id="quote-audit"');
    expect(html).toContain("Have a PDF solar proposal? Screenshot the pricing page and upload it here.");
    expect(html.replace(/\s+/g, " ")).toContain(
      "Photos are sent once to our AI provider to audit your quote and are not stored by VoltPayback.",
    );
    expect(html).toMatch(/<a[^>]*href="\/privacy"/);
    expect(html).toContain('accept="image/jpeg,image/png,image/webp"');
    expect(html).not.toContain("3.1 MB");
  });

  it("renders the results anchor, the mobile-only result bar and the panel count", () => {
    const html = renderToStaticMarkup(React.createElement(SolarPaybackCalculator));
    const ca = calculateSolarPayback(buildDefaultSolarInput("CA"));
    expect(html).toContain('id="solar-results"');
    const bar = html.match(/<a[^>]*data-testid="mobile-result-bar"[^>]*>/)?.[0] ?? "";
    expect(bar).toContain('href="#solar-results"');
    expect(bar).toContain("lg:hidden");
    // The bar sits inside the inputs column (which is not printed) and before the results, so it
    // can only stay pinned while the inputs are on screen.
    expect(html.indexOf('data-testid="mobile-result-bar"')).toBeLessThan(html.indexOf('id="solar-results"'));
    expect(html.indexOf('data-testid="mobile-result-bar"')).toBeGreaterThan(html.indexOf('id="solar-state"'));
    expect(bar).not.toContain("aria-hidden");
    expect(html).toMatch(new RegExp(`data-testid="bar-panels"[^>]*>${ca.panelCount}<`));
    expect(html).toContain(formatPaybackYears(ca.paybackYears));
    expect(html).toContain(formatSignedUsd(ca.netSavings25YrUsd));
    expect(html).toMatch(/data-testid="panel-count"/);
    expect(html).toContain(`${ca.panelCount} panels`);
  });

  it("renders masthead jump links and the panel-count explanation on the homepage", () => {
    const html = renderToStaticMarkup(React.createElement(HomePage));
    expect(html).toMatch(/<a href="#quote-audit"[^>]*>Audit a quote I already have/);
    expect(html).toContain('href="#solar-results"');
    expect(html.indexOf('href="#quote-audit"')).toBeLessThan(html.indexOf('id="solar-state"'));
    expect(html).toContain("How Many Solar Panels Do I Need?");
    const ca = buildPanelCountExample("CA");
    expect(html).toContain(`${ca.panelCount} panels`);
    expect(html.match(/<h1\b/g)).toHaveLength(1);
    // The new sections link nowhere off-site: no embed, cross-promo or competitor links.
    const panelSection = html.slice(html.indexOf('<section id="panel-count"'));
    expect(panelSection).toContain("How Many Solar Panels Do I Need?");
    expect(panelSection.slice(0, panelSection.indexOf("</section>"))).not.toMatch(/<a\b/);
    const masthead = html.slice(html.indexOf("<h1"), html.indexOf('id="solar-state"'));
    expect(masthead.match(/<a\b[^>]*href="([^"]*)"/g)).toEqual([
      expect.stringContaining('href="#quote-audit"'),
      expect.stringContaining('href="#solar-results"'),
    ]);
  });
});
