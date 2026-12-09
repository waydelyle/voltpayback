import { isSafeHttpUrl, sanitizeUntrustedText, stripPhoneNumbers } from "./request-security";

export type InstallerTrade = "solar" | "ev-charger" | "propane" | "heat-pump";
export type SearchStatus = "ok" | "cached" | "capped" | "unconfigured" | "error";

export interface RawSearchItem {
  url?: string;
  title?: string;
  description?: string;
  rating?: number;
  reviews?: number;
  phone?: string;
  address?: string;
  hours?: string;
  placeId?: string;
}

export interface InstallerCandidate {
  url: string;
  domain: string;
  title: string;
  description: string;
  rating?: number;
  reviews?: number;
  phone?: string;
  address?: string;
  hours?: string;
  placeId?: string;
}

export interface GroundedInstaller {
  name: string;
  url: string;
  domain: string;
  locationNote: string;
  whyRelevant: string;
  rating?: number;
  reviews?: number;
  phone?: string;
  address?: string;
  hours?: string;
  placeId?: string;
}

export interface LocalInstallersResponse {
  trade: InstallerTrade;
  location: string;
  stateCode: string | null;
  installers: GroundedInstaller[];
  vettingChecklist: string[];
  projectSummary: string;
  disclaimer: string;
  source: "ranked-search" | "direct-search" | "checklist-only";
  searchStatus: SearchStatus;
  temporarilyUnavailable?: boolean;
}

/**
 * Strict directory, lead-gen aggregator, social & media blocklist.
 * Zero Yelp, Angi, EnergySage, SolarReviews, HomeAdvisor, Thumbtack, BBB, etc.
 */
export const BLOCKED_DIRECTORY_DOMAINS: readonly string[] = [
  "yelp.com",
  "angi.com",
  "angieslist.com",
  "energysage.com",
  "solarreviews.com",
  "homeadvisor.com",
  "thumbtack.com",
  "bbb.org",
  "porch.com",
  "bark.com",
  "yellowpages.com",
  "superpages.com",
  "mapquest.com",
  "nextdoor.com",
  "houzz.com",
  "facebook.com",
  "instagram.com",
  "linkedin.com",
  "x.com",
  "twitter.com",
  "youtube.com",
  "tiktok.com",
  "reddit.com",
  "wikipedia.org",
  "forbes.com",
  "cnet.com",
  "thisoldhouse.com",
  "modernize.com",
  "consumeraffairs.com",
  "trustpilot.com",
  "birdeye.com",
  "chamberofcommerce.com",
  "manta.com",
  "dnb.com",
  "zoominfo.com",
  "expertise.com",
  "threebestrated.com",
  "bestprosintown.com",
  "networx.com",
  "fixr.com",
  "pickmysolar.com",
  "solar.com",
  "ecowatch.com",
  "marketwatch.com",
  "bobvila.com",
  "architecturaldigest.com",
  "usnews.com",
  "google.com",
  "g.page",
  "goo.gl",
  "bing.com",
  "amazon.com",
  "homedepot.com",
  "lowes.com",
  "costco.com",
  "homeguide.com",
  "buildzoom.com",
  "solar-estimate.org",
  "solarquotes.com",
  "solarpowerworldonline.com",
  "findenergy.com",
  "quotewizard.com",
  "hometownquotes.com",
  "nabcep.org",
];

const BLOCKED_SET = new Set(BLOCKED_DIRECTORY_DOMAINS);

export function extractDomain(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    return parsed.hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}

export function isBlockedDirectoryDomain(domain: string): boolean {
  const clean = domain.toLowerCase().replace(/^www\./, "");
  if (BLOCKED_SET.has(clean)) return true;
  if (/^(best|top)[a-z0-9-]*(installers?|contractors?|companies|quotes|reviews)/i.test(clean)) return true;
  for (const blocked of BLOCKED_DIRECTORY_DOMAINS) {
    if (clean.endsWith(`.${blocked}`)) return true;
  }
  return false;
}

const LISTICLE_TITLE_REGEX =
  /\b(?:top\s*\d+|best\s*\d+|\d+\s*best|directory|find\s+contractors|compare\s+quotes|near\s+me\s*[-–|]\s*reviews)\b/i;

export function normalizeRating(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value)) return undefined;
  const clamped = Math.min(5, Math.max(0, value));
  return clamped === 0 ? 0 : clamped;
}

export function normalizeReviews(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value)) return undefined;
  const truncated = Math.trunc(value);
  return truncated > 0 ? truncated : 0;
}

export function formatRatingLabel(rating?: number, reviews?: number): string | null {
  const safeRating = normalizeRating(rating);
  if (safeRating == null) return null;
  const safeReviews = normalizeReviews(reviews);
  if (safeReviews != null && safeReviews > 0) {
    return `${safeRating}★ (${safeReviews} ${safeReviews === 1 ? "review" : "reviews"})`;
  }
  return `${safeRating}★`;
}

const DEFAULT_FALLBACK_DESCRIPTION = "Direct local company website discovered via web search.";
const STRUCTURED_RATING_TOKEN_REGEX = /^\d+(?:\.\d+)?★(?:\s*\(\d+\s+reviews?\))?$/;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function removeExactMetadataSegment(text: string, value?: string): string {
  const clean = value?.trim();
  if (!clean || !text) return text;
  return text.replace(
    new RegExp(`(?:^|\\s*·\\s*)${escapeRegExp(clean)}(?=\\s*·\\s*|$)`, "g"),
    " · ",
  );
}

/** Strips duplicate structured metadata and phone tokens from fallback card copy. */
export function cleanFallbackDescription(candidate: InstallerCandidate): string {
  let text = sanitizeUntrustedText(candidate.description || "", 280);
  if (!text) return DEFAULT_FALLBACK_DESCRIPTION;

  const wasTruncated = text.length >= 275;
  text = removeExactMetadataSegment(text, candidate.hours);
  text = removeExactMetadataSegment(text, candidate.address);
  text = removeExactMetadataSegment(text, candidate.phone);

  const ratingLabel = formatRatingLabel(candidate.rating, candidate.reviews);
  if (ratingLabel) {
    text = removeExactMetadataSegment(text, ratingLabel);
  }

  const remainingSegments = text
    .split("·")
    .map((seg) => seg.trim())
    .filter((seg, idx, arr) => {
      if (!seg) return false;
      if (STRUCTURED_RATING_TOKEN_REGEX.test(seg)) return false;
      if (stripPhoneNumbers(seg) === "[phone omitted]") return false;
      if (
        wasTruncated &&
        idx === arr.length - 1 &&
        seg.length >= 4 &&
        ((candidate.hours && candidate.hours.startsWith(seg)) ||
          (candidate.address && candidate.address.startsWith(seg)) ||
          (candidate.phone && candidate.phone.startsWith(seg)))
      ) {
        return false;
      }
      return true;
    });

  const cleaned = stripPhoneNumbers(remainingSegments.join(" · "))
    .replace(/\s*·\s*\[phone omitted\]/g, "")
    .replace(/\[phone omitted\]\s*·\s*/g, "")
    .trim();

  return cleaned || DEFAULT_FALLBACK_DESCRIPTION;
}

function pickSanitizedMetadata(item: {
  rating?: number;
  reviews?: number;
  phone?: string;
  address?: string;
  hours?: string;
  placeId?: string;
}): Partial<Pick<InstallerCandidate, "rating" | "reviews" | "phone" | "address" | "hours" | "placeId">> {
  const rating = normalizeRating(item.rating);
  const reviews = normalizeReviews(item.reviews);
  const phone = typeof item.phone === "string" ? sanitizeUntrustedText(item.phone, 40) || undefined : undefined;
  const address = typeof item.address === "string" ? sanitizeUntrustedText(item.address, 200) || undefined : undefined;
  const hours = typeof item.hours === "string" ? sanitizeUntrustedText(item.hours, 120) || undefined : undefined;
  const placeId = typeof item.placeId === "string" ? sanitizeUntrustedText(item.placeId, 160) || undefined : undefined;

  return {
    ...(rating != null ? { rating } : {}),
    ...(reviews != null ? { reviews } : {}),
    ...(phone ? { phone } : {}),
    ...(address ? { address } : {}),
    ...(hours ? { hours } : {}),
    ...(placeId ? { placeId } : {}),
  };
}

export function filterDirectInstallerResults(
  items: RawSearchItem[],
  maxResults = 10,
): InstallerCandidate[] {
  const seenDomains = new Set<string>();
  const out: InstallerCandidate[] = [];

  for (const item of items) {
    const rawUrl = typeof item.url === "string" ? item.url.trim() : "";
    if (!isSafeHttpUrl(rawUrl)) continue;
    const domain = extractDomain(rawUrl);
    if (!domain || isBlockedDirectoryDomain(domain) || seenDomains.has(domain)) continue;
    if (domain.endsWith(".gov") || domain.endsWith(".edu")) continue;

    const title = sanitizeUntrustedText(item.title ?? domain, 140);
    const description = sanitizeUntrustedText(item.description ?? "", 280);
    if (LISTICLE_TITLE_REGEX.test(title)) continue;

    seenDomains.add(domain);
    out.push({ url: rawUrl, domain, title, description, ...pickSanitizedMetadata(item) });
    if (out.length >= maxResults) break;
  }
  return out;
}

/**
 * Verbatim URL allow-list enforcement: Claude may ONLY select URLs verbatim from verified search candidates.
 */
export function enforceGroundedInstallers(
  aiItems: Array<{ name: string; url: string; locationNote: string; whyRelevant: string }>,
  candidates: InstallerCandidate[],
  maxResults = 5,
): GroundedInstaller[] {
  const byUrl = new Map(candidates.map((c) => [c.url, c]));
  const seen = new Set<string>();
  const grounded: GroundedInstaller[] = [];

  for (const item of aiItems) {
    const candidate = byUrl.get(item.url.trim());
    if (!candidate || seen.has(candidate.domain)) continue;
    seen.add(candidate.domain);
    grounded.push({
      name: stripPhoneNumbers(sanitizeUntrustedText(item.name || candidate.title, 90)),
      url: candidate.url,
      domain: candidate.domain,
      locationNote: stripPhoneNumbers(sanitizeUntrustedText(item.locationNote || "", 80)),
      whyRelevant: stripPhoneNumbers(
        sanitizeUntrustedText(item.whyRelevant || cleanFallbackDescription(candidate), 200),
      ),
      ...pickSanitizedMetadata(candidate),
    });
    if (grounded.length >= maxResults) break;
  }
  return grounded;
}

export function mapCandidatesToFallback(
  candidates: InstallerCandidate[],
  locationLabel: string,
  maxResults = 5,
): GroundedInstaller[] {
  return candidates.slice(0, maxResults).map((c) => ({
    name: stripPhoneNumbers(c.title.split(/[|–—-]/)[0]?.trim() || c.domain),
    url: c.url,
    domain: c.domain,
    locationNote: locationLabel,
    whyRelevant: cleanFallbackDescription(c),
    ...pickSanitizedMetadata(c),
  }));
}

export function buildTradeQuery(trade: InstallerTrade, location: string, stateName: string | null): string {
  const geo = stateName ? `${location} ${stateName}` : location;
  switch (trade) {
    case "solar":
      return `NABCEP certified local residential solar installer battery storage "${geo}"`;
    case "ev-charger":
      return `licensed residential electrician Level 2 EV charger installation "${geo}"`;
    case "propane":
      return `local residential propane delivery bulk tank refill supplier "${geo}"`;
    case "heat-pump":
      return `local HVAC contractor cold climate heat pump installation "${geo}"`;
  }
}

export function getVettingChecklist(trade: InstallerTrade): string[] {
  switch (trade) {
    case "solar":
      return [
        "Verify active NABCEP PV Installation Professional certification and state electrical/solar contractor license.",
        "Request an itemized cash price ($/W DC) separate from any financed price to uncover hidden 15–35% loan dealer fees.",
        "Confirm who holds the 25-year roof penetration & workmanship warranty and whether work is in-house or subcontracted.",
        "Ask for a utility-specific interconnection & net-metering tariff projection before signing.",
      ];
    case "ev-charger":
      return [
        "Verify state master electrician license, general liability insurance, and local municipal electrical permit pulling.",
        "Confirm NEC 625.41 80% continuous-load sizing (60A breaker for 48A hardwired EVSE; EV-rated receptacle if NEMA 14-50).",
        "Ask for an NEC Article 220 load calculation before paying for a 200A panel upgrade—an EVEMS load manager may save $2,000+.",
        "Confirm copper conductor gauge (6 AWG or 8 AWG) and whether torque-verified connections are included.",
      ];
    case "propane":
      return [
        "Ask whether the tank is customer-owned or leased—customer-owned tanks let you shop any local supplier for per-gallon rates.",
        "Request the all-in delivered price per gallon including hazmat, fuel surcharge, and regulatory compliance fees.",
        "Ask about summer-fill pre-buy lock-in rates vs automatic keep-full winter delivery plans.",
        "Verify NFPA 58 leak-check policy and minimum delivery gallon thresholds (typically 100–150 gal).",
      ];
    case "heat-pump":
      return [
        "Require a room-by-room ACCA Manual J heat-loss calculation—never size solely by square footage or old furnace tonnage.",
        "Check NEEP Cold Climate Air Source Heat Pump (ccASHP) listing and heating capacity at 5°F / -5°F.",
        "Confirm existing ductwork static pressure and whether a backup heat strip or dual-fuel gas furnace is needed.",
        "Ask which state HOMES/HEAR or local electric utility rebates the contractor registers on your behalf.",
      ];
  }
}

export const INSTALLER_DISCLAIMER =
  "VoltPayback is independent and earns zero referral fees or commissions. Search results link directly to local company websites—verify active licensing, insurance, NABCEP/NATE credentials, and written quotes directly with each provider.";
