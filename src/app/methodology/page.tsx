import { ExternalLink } from "lucide-react";
import { JsonLd } from "@/components/JsonLd";
import { FEED_METADATA } from "@/lib/energy/benchmarks";
import { buildConnectedGraph, buildPageMetadata } from "@/lib/seo";

const TITLE = "Energy Modeling Methodology & Federal Data";
const DESC =
  "Inspect VoltPayback's solar PVWatts formulas, 2026 IRS Section 25D tax rules, NFPA 58 propane 80% fill math, and live U.S. EIA energy benchmarks.";

export const metadata = buildPageMetadata({
  title: TITLE,
  description: DESC,
  path: "/methodology",
});

const AUTHORITATIVE_LINKS = [
  {
    org: "U.S. Energy Information Administration (EIA)",
    title: "Electric Power Monthly — Table 5.6.A: Residential Electricity Prices by State",
    href: "https://www.eia.gov/electricity/monthly/epm_table_grapher.php?t=epmt_5_6_a",
    note: `Current dataset period: ${FEED_METADATA.electricity.periodLabel} (U.S. average ${FEED_METADATA.electricity.usAverageCentsKwh}¢/kWh).`,
  },
  {
    org: "U.S. Energy Information Administration (EIA)",
    title: "Weekly Heating Oil and Propane Program (SHOPP) — Retail Propane Prices",
    href: "https://www.eia.gov/dnav/pet/pet_pri_wfr_a_EPLLPA_PRS_dpgal_w.htm",
    note: `Latest weekly report: ${FEED_METADATA.propane.reportDateLabel} (U.S. average $${FEED_METADATA.propane.usAverageUsdGal.toFixed(3)}/gal).`,
  },
  {
    org: "U.S. Energy Information Administration (EIA)",
    title: "Residential Natural Gas Prices by State ($/Mcf)",
    href: "https://www.eia.gov/dnav/ng/ng_pri_sum_a_EPG0_PRS_DMcf_m.htm",
    note: `Current period: ${FEED_METADATA.natGas.periodLabel}, converted at 10.38 therms/Mcf ($${FEED_METADATA.natGas.usAverageUsdTherm.toFixed(2)}/therm U.S.).`,
  },
  {
    org: "National Renewable Energy Laboratory (NREL)",
    title: "PVWatts® Solar Resource & Performance Calculator",
    href: "https://pvwatts.nrel.gov/",
    note: "Source for state daily Peak Sun Hours (kWh/m²/day), 14% aggregate system losses (0.86 performance ratio), and 0.5%/yr module degradation.",
  },
  {
    org: "Internal Revenue Service (IRS)",
    title: "Residential Clean Energy Credit Guidance (Section 25D / FS-2025-05)",
    href: "https://www.irs.gov/credits-deductions/residential-clean-energy-credit",
    note: "Confirms expiration of homeowner-owned Section 25D after Dec 31, 2025 under P.L. 119-21 while third-party Section 48E leases/PPAs continue.",
  },
  {
    org: "U.S. Department of Energy (DOE)",
    title: "Energy Saver — Heat Pump Systems & Home EV Charging Standards",
    href: "https://www.energy.gov/energysaver/heat-pump-systems",
    note: "Reference guidance for HSPF2/COP seasonal heating conversions, AFUE furnace ratings, and Level 2 EVSE continuous-load safety.",
  },
];

export default function MethodologyPage() {
  const graph = buildConnectedGraph({
    path: "/methodology",
    pageTitle: TITLE,
    pageDescription: DESC,
    breadcrumbs: [
      { name: "Home", path: "/" },
      { name: "Methodology", path: "/methodology" },
    ],
  });

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <JsonLd data={graph} />
      <div className="font-mono text-xs uppercase tracking-[0.14em] text-[#0f766e]">
        Open Formulas · Live Weekly EIA Verification
      </div>
      <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-[#14181f] sm:text-4xl">
        Methodology &amp; Authoritative Primary Sources
      </h1>
      <p className="mt-3 text-base leading-relaxed text-[#47505e]">
        Every VoltPayback calculator uses transparent engineering equations grounded in public
        federal energy tables—never opaque lead-gen assumptions.
      </p>

      <div className="mt-8 space-y-6">
        <section className="rounded-xl border border-[#dfd9cc] bg-white p-6">
          <h2 className="font-display text-xl font-bold text-[#14181f]">
            1. Solar Production, Net Billing &amp; Dealer-Fee Math
          </h2>
          <ul className="mt-3 space-y-2 text-sm leading-relaxed text-[#3e4652]">
            <li>
              <strong>Year-1 AC Production:</strong>{" "}
              <code className="rounded bg-[#f7f5f0] px-1.5 py-0.5 font-mono text-xs">
                kWh_yr1 = kW_DC × PeakSunHours × 365 × 0.86 × RoofMultiplier
              </code>{" "}
              (NREL PVWatts 14% default system losses), followed by 0.5%/yr linear-compound module
              degradation across 25 years plus a Year-13 $1,800 string-inverter reserve on owned
              systems.
            </li>
            <li>
              <strong>Net-Billing Blended Rate:</strong> In non-1:1 states (e.g., California NEM
              3.0), effective offset value blends daytime self-consumption at 100% retail (42%
              solar-only, 78% with battery) with exported kWh credited at the state&apos;s export ratio.
            </li>
            <li>
              <strong>Solar Loan Dealer-Fee Detector:</strong> Dealer fees embedded into low-APR
              solar loans inflate principal via{" "}
              <code className="rounded bg-[#f7f5f0] px-1.5 py-0.5 font-mono text-xs">
                FinancedPrincipal = CashPrice / (1 - DealerFeePct)
              </code>
              . VoltPayback isolates the exact dollar markup so homeowners can compare against cash
              or credit-union loans.
            </li>
            <li>
              <strong>2026 Federal &amp; State Tax Accuracy:</strong> Per P.L. 119-21 and IRS
              FS-2025-05, homeowner-owned Section 25D (solar/battery) and Section 25C (heat pump)
              expired December 31, 2025. VoltPayback defaults 2026 cash/loan federal tax credits to
              $0 while modeling active state solar credits, SREC revenue, utility rebates, and
              third-party-owned Section 48E leases/PPAs.
            </li>
          </ul>
        </section>

        <section className="rounded-xl border border-[#dfd9cc] bg-white p-6">
          <h2 className="font-display text-xl font-bold text-[#14181f]">
            2. Battery Storage, Propane 80% Fill &amp; Thermal Conversions
          </h2>
          <ul className="mt-3 space-y-2 text-sm leading-relaxed text-[#3e4652]">
            <li>
              <strong>Home Battery Autonomy &amp; TOU Arbitrage:</strong> Usable capacity divides
              multi-day outage drain by discharge efficiency (√0.90) and 90% LFP depth-of-discharge.
              TOU peak-shaving spread explicitly accounts for round-trip losses:{" "}
              <code className="rounded bg-[#f7f5f0] px-1.5 py-0.5 font-mono text-xs">
                Spread = PeakRate - (OffPeakRate / 0.90)
              </code>
              .
            </li>
            <li>
              <strong>Propane 80% Safe-Fill &amp; BTU:</strong> Tank fill gallons cap at{" "}
              <code className="rounded bg-[#f7f5f0] px-1.5 py-0.5 font-mono text-xs">
                0.80 × TankCapacity
              </code>{" "}
              per NFPA 58. Propane Higher Heating Value is exact at 91,500 BTU/gal; natural gas at
              100,000 BTU/therm (10.38 therms/Mcf); electricity at 3,412 BTU/kWh.
            </li>
            <li>
              <strong>Heat Pump COP vs Furnace AFUE:</strong> Seasonal COP converts HSPF2 via{" "}
              <code className="rounded bg-[#f7f5f0] px-1.5 py-0.5 font-mono text-xs">
                COP = (HSPF2 / 3.412) × ClimateFactor
              </code>
              , enabling apples-to-apples delivered $/MMBtu comparisons across electricity, gas, and
              propane.
            </li>
          </ul>
        </section>

        <section className="rounded-xl border border-[#dfd9cc] bg-white p-6">
          <h2 className="font-display text-xl font-bold text-[#14181f]">
            3. Authoritative Primary Federal &amp; Standards Sources
          </h2>
          <div className="mt-4 space-y-3">
            {AUTHORITATIVE_LINKS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                target="_blank"
                rel="noopener noreferrer"
                className="block rounded-lg border border-[#efece4] bg-[#f7f5f0] p-4 hover:border-[#d97706] transition-colors"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-mono text-[11px] uppercase tracking-wider text-[#0f766e]">
                      {item.org}
                    </div>
                    <div className="mt-0.5 font-semibold text-[#14181f]">{item.title}</div>
                  </div>
                  <ExternalLink className="h-4 w-4 shrink-0 text-[#b45309]" />
                </div>
                <p className="mt-1.5 text-xs text-[#47505e]">{item.note}</p>
              </a>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
