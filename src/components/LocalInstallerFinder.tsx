"use client";

import { ExternalLink, MapPin, Search, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { ALL_STATES } from "@/lib/energy/benchmarks";
import type { InstallerTrade, LocalInstallersResponse } from "@/lib/local-installers";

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

export function LocalInstallerFinder({
  trade,
  defaultStateCode = "CA",
  projectContext = "",
}: {
  trade: InstallerTrade;
  defaultStateCode?: string;
  projectContext?: string;
}) {
  const copy = TRADE_COPY[trade];
  const [city, setCity] = useState("");
  const [stateCode, setStateCode] = useState(defaultStateCode);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<LocalInstallersResponse | null>(null);

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    if (city.trim().length < 2) {
      setError("Enter a city name or 5-digit ZIP code.");
      return;
    }
    setLoading(true);
    setError(null);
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
      const json = (await res.json()) as LocalInstallersResponse & { error?: string };
      if (!res.ok) {
        setError(json.error || "Unable to search local providers right now.");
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
    <section className="no-print mt-12 rounded-xl border border-[#dfd9cc] bg-white p-5 sm:p-7">
      <div className="flex items-start gap-3">
        <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#14181f] text-[#f59e0b]">
          <MapPin className="h-5 w-5" />
        </div>
        <div>
          <h2 className="font-display text-xl font-bold tracking-tight text-[#14181f]">{copy.title}</h2>
          <p className="mt-1 text-sm text-[#47505e]">{copy.subtitle}</p>
        </div>
      </div>

      <form onSubmit={handleSearch} className="mt-5 grid gap-3 sm:grid-cols-12">
        <div className="sm:col-span-5">
          <label htmlFor={`city-${trade}`} className="block text-xs font-semibold uppercase tracking-wider text-[#47505e]">
            City or ZIP Code
          </label>
          <input
            id={`city-${trade}`}
            type="text"
            value={city}
            onChange={(e) => setCity(e.target.value)}
            placeholder="e.g. Austin or 78704"
            className="mt-1.5 min-h-[44px] w-full rounded-lg border border-[#dfd9cc] bg-[#f7f5f0] px-3 text-sm text-[#14181f] focus:border-[#d97706] focus:bg-white focus:outline-none"
          />
        </div>
        <div className="sm:col-span-4">
          <label htmlFor={`state-${trade}`} className="block text-xs font-semibold uppercase tracking-wider text-[#47505e]">
            State
          </label>
          <select
            id={`state-${trade}`}
            value={stateCode}
            onChange={(e) => setStateCode(e.target.value)}
            className="mt-1.5 min-h-[44px] w-full rounded-lg border border-[#dfd9cc] bg-[#f7f5f0] px-3 text-sm text-[#14181f]"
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
            className="min-h-[44px] w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#d97706] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#b45309] disabled:opacity-60"
          >
            <Search className="h-4 w-4" />
            {loading ? "Searching..." : copy.button}
          </button>
        </div>
      </form>

      {error && (
        <div role="alert" className="mt-4 rounded-lg border border-[#fecaca] bg-[#fef2f2] p-3 text-sm text-[#991b1b]">
          {error}
        </div>
      )}

      {data && (
        <div className="mt-6 space-y-4">
          <div className="rounded-lg border border-[#dfd9cc] bg-[#f7f5f0] p-4 text-sm text-[#14181f]">
            <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#0f766e]">
              Quoting Brief — {data.location}
            </div>
            <p className="mt-1 leading-relaxed text-[#2c333d]">{data.projectSummary}</p>
          </div>

          {data.installers.length > 0 ? (
            <div className="grid gap-3 md:grid-cols-2">
              {data.installers.map((inst) => (
                <a
                  key={inst.url}
                  href={inst.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group flex flex-col justify-between rounded-xl border border-[#dfd9cc] bg-white p-4 hover:border-[#d97706] transition-colors"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-display text-base font-bold text-[#14181f] group-hover:text-[#b45309]">
                        {inst.name}
                      </h3>
                      <ExternalLink className="h-4 w-4 shrink-0 text-[#646e7d] group-hover:text-[#b45309]" />
                    </div>
                    <div className="mt-0.5 font-mono text-xs text-[#0f766e]">{inst.domain}</div>
                    <p className="mt-2 text-xs leading-relaxed text-[#47505e]">{inst.whyRelevant}</p>
                  </div>
                  <div className="mt-3 font-mono text-[11px] text-[#646e7d]">
                    Direct provider site · {inst.locationNote || data.location}
                  </div>
                </a>
              ))}
            </div>
          ) : (
            <p className="text-sm text-[#47505e]">
              No direct local company websites matched that query without directories. Try a nearby
              metro area or use the vetting checklist below when calling local providers.
            </p>
          )}

          <div className="rounded-lg border border-[#dfd9cc] bg-[#f7f5f0]/70 p-4">
            <div className="flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-wider text-[#14181f]">
              <ShieldCheck className="h-4 w-4 text-[#0f766e]" />
              Homeowner Vetting Checklist
            </div>
            <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-[#3e4652]">
              {data.vettingChecklist.map((item, idx) => (
                <li key={idx}>• {item}</li>
              ))}
            </ul>
            <p className="mt-3 text-[11px] text-[#646e7d]">{data.disclaimer}</p>
          </div>
        </div>
      )}
    </section>
  );
}
