"use client";

import { Clock, ExternalLink, Loader2, MapPin, Phone, Search, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { trackEvent } from "@/lib/analytics";
import { ALL_STATES } from "@/lib/energy/benchmarks";
import type { GroundedInstaller, InstallerTrade, LocalInstallersResponse } from "@/lib/local-installers";

const TRADE_COPY: Record<InstallerTrade, { title: string; subtitle: string; button: string }> = {
  solar: {
    title: "Find Direct Local NABCEP Solar & Battery Installers",
    subtitle:
      "Search independent regional solar installers directly—zero Yelp, Angi, or EnergySage lead-gen directories.",
    button: "Find Local Solar Installers",
  },
  "ev-charger": {
    title: "Find Direct Licensed Local EV Charger Electricians",
    subtitle:
      "Discover independent residential electricians for 240V Level 2 circuits—zero paid lead aggregators.",
    button: "Find Local Electricians",
  },
  propane: {
    title: "Find Local Bulk Propane Delivery Suppliers",
    subtitle:
      "Compare independent regional propane dealers for customer-owned tank fills—zero directory middlemen.",
    button: "Find Local Propane Suppliers",
  },
  "heat-pump": {
    title: "Find Local Cold-Climate Heat Pump HVAC Contractors",
    subtitle:
      "Search direct local NATE/Manual-J HVAC contractors—zero Yelp, Angi, or HomeAdvisor lead funnels.",
    button: "Find Local HVAC Contractors",
  },
};

const TRADE_MAPS_QUERY: Record<InstallerTrade, string> = {
  solar: "solar installer",
  "ev-charger": "EV charger electrician",
  propane: "propane supplier",
  "heat-pump": "heat pump HVAC contractor",
};

function toSafeTelHref(phone?: string): string | null {
  const digits = phone?.trim().replace(/[^+\d]/g, "");
  if (!digits || !/\d/.test(digits)) return null;
  return `tel:${digits}`;
}

function InstallerRating({ rating, reviews }: { rating?: number; reviews?: number }) {
  const hasReviews = reviews != null && Number.isFinite(reviews) && reviews > 0;
  if (rating == null || !Number.isFinite(rating) || (rating <= 0 && !hasReviews)) {
    return null;
  }
  const label = hasReviews
    ? `Rated ${rating} out of 5 from ${reviews} ${reviews === 1 ? "review" : "reviews"} on Google`
    : `Rated ${rating} out of 5 on Google`;

  return (
    <div role="img" aria-label={label} className="mt-1.5 text-xs leading-relaxed text-[#47505e]">
      <span aria-hidden="true" className="text-[#d97706]">
        ★
      </span>{" "}
      <span className="font-semibold text-[#14181f] tabular-nums">{rating}</span>
      {hasReviews && (
        <span className="tabular-nums">{` · ${reviews} ${reviews === 1 ? "review" : "reviews"}`}</span>
      )}
      <span className="text-[#646e7d]"> · on Google</span>
    </div>
  );
}

function InstallerCard({
  installer,
  fallbackLocation,
}: {
  installer: GroundedInstaller;
  fallbackLocation: string;
}) {
  const displayPhone = installer.phone?.trim() || undefined;
  const telHref = toSafeTelHref(displayPhone);

  return (
    <article className="flex flex-col justify-between vp-card p-4">
      <div className="min-w-0">
        <h3 className="font-display text-base font-bold text-[#14181f] break-words">{installer.name}</h3>
        <div className="mt-0.5 font-mono text-xs text-[#0f766e] break-words">{installer.domain}</div>
        <InstallerRating rating={installer.rating} reviews={installer.reviews} />
        {installer.whyRelevant && (
          <p className="mt-2 text-xs leading-relaxed text-[#47505e] break-words">{installer.whyRelevant}</p>
        )}
      </div>

      <div className="mt-3 space-y-2.5">
        <div className="space-y-1.5">
          {installer.address ? (
            <p className="flex items-start gap-1.5 text-xs text-[#47505e]">
              <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#646e7d]" aria-hidden="true" />
              <span className="min-w-0 break-words">{installer.address}</span>
            </p>
          ) : (
            <div className="font-mono text-[11px] text-[#646e7d] break-words">
              Direct provider site · {installer.locationNote || fallbackLocation}
            </div>
          )}

          {installer.hours && (
            <div>
              <span className="inline-flex max-w-full items-center gap-1 rounded-md border border-[#dfd9cc] bg-[#f7f5f0] px-2 py-0.5 font-mono text-[11px] text-[#47505e]">
                <Clock className="h-3 w-3 shrink-0 text-[#646e7d]" aria-hidden="true" />
                <span className="min-w-0 break-words">{installer.hours}</span>
              </span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap gap-2 pt-1">
          <a
            href={installer.url}
            target="_blank"
            rel="noopener noreferrer nofollow ugc"
            aria-label={`Visit ${installer.name} website`}
            className="min-h-[44px] inline-flex flex-1 min-w-[7.5rem] items-center justify-center gap-1.5 rounded-lg border border-[#c7beab] bg-white px-3 py-2 text-xs font-semibold text-[#14181f] hover:border-[#d97706] hover:text-[#b45309] transition-colors"
          >
            <span>Website</span>
            <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          </a>
          {telHref && displayPhone && (
            <a
              href={telHref}
              aria-label={`Call ${installer.name} at ${displayPhone}`}
              className="min-h-[44px] inline-flex flex-1 min-w-[7.5rem] items-center justify-center gap-1.5 rounded-lg border border-[#dfd9cc] bg-[#f7f5f0] px-3 py-2 text-xs font-semibold text-[#14181f] hover:border-[#0f766e] hover:text-[#0f766e] transition-colors"
            >
              <Phone className="h-3.5 w-3.5 shrink-0 text-[#0f766e]" aria-hidden="true" />
              <span className="tabular-nums">Call {displayPhone}</span>
            </a>
          )}
        </div>
      </div>
    </article>
  );
}

export function LocalInstallerFinder({
  trade,
  defaultStateCode = "CA",
  projectContext = "",
  initialData = null,
  initialLoading = false,
}: {
  trade: InstallerTrade;
  defaultStateCode?: string;
  projectContext?: string;
  initialData?: LocalInstallersResponse | null;
  initialLoading?: boolean;
}) {
  const copy = TRADE_COPY[trade];
  const [city, setCity] = useState("");
  const [stateCode, setStateCode] = useState(defaultStateCode);
  const [loading, setLoading] = useState(initialLoading);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<LocalInstallersResponse | null>(initialData);

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    if (city.trim().length < 2) {
      setError("Enter a city name or 5-digit ZIP code.");
      return;
    }
    setLoading(true);
    setError(null);
    trackEvent("pro_search", { trade });
    try {
      const res = await fetch("/api/ai/local-installers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          trade,
          location: city.trim(),
          stateCode,
          projectContext,
        }),
      });
      const isJson = (res.headers.get("content-type") ?? "").includes("application/json");
      const json = isJson ? ((await res.json()) as LocalInstallersResponse & { error?: string }) : null;
      if (!res.ok || !json) {
        setError(json?.error || "Unable to search local providers right now.");
        return;
      }
      setData(json);
    } catch {
      setError("Network error while searching local providers.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="no-print mt-12 vp-card p-5 sm:p-7">
      <div className="flex items-start gap-3">
        <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#14181f] text-[#f59e0b]">
          <MapPin className="h-5 w-5" aria-hidden="true" />
        </div>
        <div>
          <h2 className="font-display text-xl font-bold tracking-tight text-[#14181f]">{copy.title}</h2>
          <p className="mt-1 text-sm text-[#47505e]">{copy.subtitle}</p>
        </div>
      </div>

      <form onSubmit={handleSearch} className="mt-5 grid gap-3 sm:grid-cols-12" aria-busy={loading}>
        <div className="sm:col-span-5">
          <label htmlFor={`city-${trade}`} className="vp-label">
            City or ZIP Code
          </label>
          <input
            id={`city-${trade}`}
            type="text"
            value={city}
            onChange={(e) => setCity(e.target.value)}
            placeholder="e.g. Austin or 78704"
            maxLength={100}
            autoComplete="postal-code"
            className="mt-1.5 vp-field px-3 text-sm text-[#14181f] focus:border-[#d97706] focus:bg-white focus:outline-none"
          />
        </div>
        <div className="sm:col-span-4">
          <label htmlFor={`state-${trade}`} className="vp-label">
            State
          </label>
          <select
            id={`state-${trade}`}
            value={stateCode}
            onChange={(e) => setStateCode(e.target.value)}
            className="mt-1.5 vp-field px-3 text-sm text-[#14181f]"
          >
            {ALL_STATES.map((s) => (
              <option key={s.code} value={s.code}>
                {s.name} ({s.code})
              </option>
            ))}
          </select>
        </div>
        <div className="sm:col-span-3 flex items-end">
          <button
            type="submit"
            disabled={loading}
            className="min-h-[44px] w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#b45309] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#92400e] disabled:opacity-60"
          >
            <Search className="h-4 w-4" aria-hidden="true" />
            {loading ? "Searching..." : copy.button}
          </button>
        </div>
      </form>

      {loading && (
        <div role="status" className="mt-3 flex items-center gap-2 text-xs font-medium text-[#47505e]">
          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[#b45309]" aria-hidden="true" />
          <span>Searching direct local providers…</span>
        </div>
      )}

      {error && (
        <div role="alert" className="mt-4 rounded-lg border border-[#fecaca] bg-[#fef2f2] p-3 text-sm text-[#991b1b]">
          {error}
        </div>
      )}

      <div aria-live="polite" aria-busy={loading} className={data ? "mt-6 space-y-4" : undefined}>
        {data && (
          <>
            <div className="rounded-lg border border-[#dfd9cc] bg-[#f7f5f0] p-4 text-sm text-[#14181f]">
              <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#0f766e]">
                Quoting Brief — {data.location}
              </div>
              <p className="mt-1 leading-relaxed text-[#2c333d]">{data.projectSummary}</p>
            </div>

            {data.installers.length > 0 ? (
              <div className="grid gap-3 md:grid-cols-2">
                {data.installers.map((inst) => (
                  <InstallerCard key={inst.url} installer={inst} fallbackLocation={data.location} />
                ))}
              </div>
            ) : (
              <div className="rounded-lg border border-[#dfd9cc] bg-[#f7f5f0]/50 p-4 space-y-3">
                <p className="text-sm text-[#47505e]">
                  No direct local company websites matched that query without directories. Try a nearby
                  metro area or use the vetting checklist below when calling local providers.
                </p>
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${TRADE_MAPS_QUERY[data.trade]} ${data.location}`.trim())}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg border border-[#c7beab] bg-white px-4 py-2 text-sm font-semibold text-[#14181f] hover:border-[#d97706] hover:text-[#b45309] transition-colors"
                >
                  <span>Search on Google Maps</span>
                  <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
                </a>
              </div>
            )}

            <div className="rounded-lg border border-[#dfd9cc] bg-[#f7f5f0]/70 p-4">
              <div className="flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-wider text-[#14181f]">
                <ShieldCheck className="h-4 w-4 text-[#0f766e]" aria-hidden="true" />
                Homeowner Vetting Checklist
              </div>
              <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-[#3e4652]">
                {data.vettingChecklist.map((item, idx) => (
                  <li key={idx}>• {item}</li>
                ))}
              </ul>
              <p className="mt-3 text-[11px] text-[#646e7d]">{data.disclaimer}</p>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
