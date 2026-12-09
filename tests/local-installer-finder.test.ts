import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LocalInstallerFinder } from "@/components/LocalInstallerFinder";
import type { LocalInstallersResponse } from "@/lib/local-installers";

function renderFinder(props: React.ComponentProps<typeof LocalInstallerFinder>): string {
  return renderToStaticMarkup(React.createElement(LocalInstallerFinder, props));
}

function getAllSvgTags(html: string): string[] {
  return html.match(/<svg\b[^>]*>/g) ?? [];
}

describe("LocalInstallerFinder accessible cards, controls, and empty state", () => {
  it("renders guarded input attributes, aria-live region, aria-hidden decorative icons, and loading status", () => {
    const idleHtml = renderFinder({ trade: "solar", defaultStateCode: "TX" });

    expect(idleHtml).toContain('maxLength="100"');
    expect(idleHtml).toContain('autoComplete="postal-code"');
    expect(idleHtml).toContain('aria-live="polite"');
    expect(idleHtml).not.toContain('role="status"');

    const idleSvgs = getAllSvgTags(idleHtml);
    expect(idleSvgs.length).toBeGreaterThanOrEqual(2);
    for (const svgTag of idleSvgs) {
      expect(svgTag).toContain('aria-hidden="true"');
    }

    const loadingHtml = renderFinder({ trade: "solar", defaultStateCode: "TX", initialLoading: true });
    expect(loadingHtml).toContain('role="status"');
    expect(loadingHtml).toContain("Searching direct local providers");
    expect(loadingHtml).toContain("Searching...");
    expect(loadingHtml).toContain("disabled");

    for (const svgTag of getAllSvgTags(loadingHtml)) {
      expect(svgTag).toContain('aria-hidden="true"');
    }
  });

  it("renders <article> cards with 44px Website & guarded tel: Call buttons, ratings, break-words address, and hours chip", () => {
    const mockData: LocalInstallersResponse = {
      trade: "solar",
      location: "Austin, TX",
      stateCode: "TX",
      projectSummary: "Request 3 itemized cash quotes from independent solar installers.",
      vettingChecklist: ["Verify active NABCEP certification."],
      disclaimer: "Independent directory-free search.",
      source: "direct-search",
      searchStatus: "ok",
      installers: [
        {
          name: "Lonestar Direct Solar",
          url: "https://lonestarsolar.example/residential",
          domain: "lonestarsolar.example",
          locationNote: "Austin, TX",
          whyRelevant: "Solar energy company",
          rating: 4.9,
          reviews: 127,
          phone: "(512) 555-0142",
          address: "123 Congress Ave, Austin, TX 78701",
          hours: "Open 8 AM–6 PM",
          placeId: "ChIJ_lonestar",
        },
        {
          name: "Hill Country Sunworks",
          url: "https://hillcountry.example",
          domain: "hillcountry.example",
          locationNote: "Austin, TX",
          whyRelevant: "Residential solar EPC",
          rating: 4.8,
          reviews: 1,
          phone: "+1 (512) 555-0199",
          address: "450 Lamar Blvd, Austin, TX",
        },
        {
          name: "Zero Reviews Direct",
          url: "https://zeroreviews.example",
          domain: "zeroreviews.example",
          locationNote: "Austin, TX",
          whyRelevant: "Local solar contractor",
          rating: 4.6,
          reviews: 0,
          phone: "---",
        },
        {
          name: "Hidden Zero Rating Co",
          url: "https://hiddenzero.example",
          domain: "hiddenzero.example",
          locationNote: "Austin, TX",
          whyRelevant: "New solar provider",
          rating: 0,
          reviews: 0,
        },
      ],
    };

    const html = renderFinder({ trade: "solar", defaultStateCode: "TX", initialData: mockData });

    expect(html).toContain('aria-live="polite"');

    const articles = html.match(/<article\b[\s\S]*?<\/article>/g) ?? [];
    expect(articles).toHaveLength(4);
    // Whole-card anchor wrappers must be gone
    expect(html).not.toMatch(/<a\b[^>]*class="[^"]*vp-card[^"]*"/);

    // Card 1: full metadata + 44px Website + guarded tel: Call button
    const card1 = articles[0];
    expect(card1).toContain('<span aria-hidden="true" class="text-[#d97706]">★</span>');
    expect(card1).toContain("4.9");
    expect(card1).toContain("127 reviews");
    expect(card1).toContain("on Google");
    expect(card1).toContain('role="img"');
    expect(card1).toContain('break-words">123 Congress Ave, Austin, TX 78701</span>');
    expect(card1).not.toContain("Direct provider site ·");
    expect(card1).toContain("Open 8 AM–6 PM");
    expect(card1).toContain('href="https://lonestarsolar.example/residential"');
    expect(card1).toContain('target="_blank"');
    expect(card1).toContain('rel="noopener noreferrer nofollow ugc"');
    expect(card1).toContain("min-h-[44px]");
    expect(card1).toContain('href="tel:5125550142"');
    expect(card1).toContain('aria-label="Call Lonestar Direct Solar at (512) 555-0142"');

    // Card 2: singular "1 review" and international +1 tel: link
    const card2 = articles[1];
    expect(card2).toContain("4.8");
    expect(card2).toContain("1 review");
    expect(card2).not.toContain("1 reviews");
    expect(card2).toContain("on Google");
    expect(card2).toContain('href="tel:+15125550199"');
    expect(card2).toContain('aria-label="Call Hill Country Sunworks at +1 (512) 555-0199"');

    // Card 3: omits 0 reviews, rejects digit-less phone "---", falls back cleanly without address
    const card3 = articles[2];
    expect(card3).toContain("4.6");
    expect(card3).toContain("on Google");
    expect(card3).not.toContain("0 review");
    expect(card3).not.toContain("tel:");
    expect(card3).toContain("Direct provider site · Austin, TX");

    // Card 4: hides 0-rating completely
    const card4 = articles[3];
    expect(card4).not.toContain("on Google");
    expect(card4).not.toContain("★");
    expect(card4).not.toContain('role="img"');
    expect(card4).not.toContain("tel:");

    for (const svgTag of getAllSvgTags(html)) {
      expect(svgTag).toContain('aria-hidden="true"');
    }
  });

  it("renders a Search on Google Maps fallback link with safe rel attributes in empty state", () => {
    const emptyData: LocalInstallersResponse = {
      trade: "heat-pump",
      location: "Burlington, VT",
      stateCode: "VT",
      projectSummary: "Request 3 Manual J quotes.",
      vettingChecklist: ["Require ACCA Manual J."],
      disclaimer: "Independent search.",
      source: "checklist-only",
      searchStatus: "ok",
      installers: [],
    };

    const html = renderFinder({ trade: "heat-pump", defaultStateCode: "VT", initialData: emptyData });

    expect(html).toContain('aria-live="polite"');
    expect(html).toContain("Search on Google Maps");
    expect(html).toMatch(
      /<a[^>]*href="https:\/\/www\.google\.com\/maps\/search\/\?api=1&amp;query=[^"]*"[^>]*target="_blank"[^>]*rel="noopener noreferrer"[^>]*>/,
    );
    for (const svgTag of getAllSvgTags(html)) {
      expect(svgTag).toContain('aria-hidden="true"');
    }
  });
});
