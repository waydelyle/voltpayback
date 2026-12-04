import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { JsonLd } from "@/components/JsonLd";
import { PageMasthead } from "@/components/PageMasthead";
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
    note: "Confirms expiration of homeowner-owned Section 25D after Dec 31, 2025 under P.L. 119-21 (IRS FS-2025-05); commercial Section 48E solar leases/PPAs require placed-in-service by Dec 31, 2027 and FEOC compliance (batteries through 2033).",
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
      <PageMasthead
        compact
        folio="Reference"
        section="Methodology"
        accent="emerald"
        kicker={<>Open Formulas · Live Weekly EIA Verification</>}
        title={<>Methodology &amp; Authoritative Primary Sources</>}
        deck={
          <>
            Every VoltPayback calculator uses transparent engineering equations grounded in public
            federal energy tables—never opaque lead-gen assumptions.
          </>
        }
        specs={[
          { label: "Electricity", value: FEED_METADATA.electricity.periodLabel },
          { label: "Propane week", value: FEED_METADATA.propane.reportDateLabel },
          { label: "Natural gas", value: FEED_METADATA.natGas.periodLabel },
          { label: "Tax basis", value: "IRS FS-2025-05", tone: "emerald" },
        ]}
      />

      <div className="space-y-6">
        <section className="vp-card p-5 sm:p-7">
          <h2 className="flex items-baseline gap-3 border-b border-[#14181f] pb-3 font-display text-xl font-bold tracking-[-0.02em] text-[#14181f]">
            <span className="font-mono text-xs font-semibold text-[#b45309]">01</span>
            <span>Solar Production, Net Billing &amp; Dealer-Fee Math</span>
          </h2>
          <ul className="mt-4 space-y-3.5 text-sm leading-relaxed text-[#3e4652] sm:text-[15px] [&_strong]:font-semibold [&_strong]:text-[#14181f]">
            <li>
              <strong>Year-1 AC Production:</strong>{" "}
              <code className="rounded border border-[#dfd9cc] bg-[#f7f5f0] box-decoration-clone px-1.5 py-0.5 font-mono text-[12.5px] text-[#14181f] [overflow-wrap:anywhere]">
                kWh_yr1 = kW_DC × PeakSunHours × 365 × 0.86 × RoofMultiplier
              </code>{" "}
              (NREL PVWatts 14% default system losses), followed by 0.5%/yr compound module
              degradation across 25 years plus a Year-13 $1,800 string-inverter reserve ($3,200 when
              paired with a battery) on owned systems. Any annual generation above household usage is
              credited at the state export ratio.
            </li>
            <li>
              <strong>Net-Billing Blended Rate:</strong> In non-1:1 states (e.g., California NEM
              3.0), effective offset value blends daytime self-consumption at 100% retail (42%
              solar-only by default, 78% when battery hardware cost is opted in) with exported kWh
              credited at the state&apos;s export ratio.
            </li>
            <li>
              <strong>Solar Loan Dealer-Fee Detector:</strong> Dealer fees embedded into low-APR
              solar loans inflate principal via{" "}
              <code className="rounded border border-[#dfd9cc] bg-[#f7f5f0] box-decoration-clone px-1.5 py-0.5 font-mono text-[12.5px] text-[#14181f] [overflow-wrap:anywhere]">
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
              third-party-owned Section 48E leases/PPAs (subject to Dec 31, 2027 solar
              placed-in-service deadlines and Foreign Entity of Concern restrictions).
            </li>
          </ul>
        </section>

        <section className="vp-card p-5 sm:p-7">
          <h2 className="flex items-baseline gap-3 border-b border-[#14181f] pb-3 font-display text-xl font-bold tracking-[-0.02em] text-[#14181f]">
            <span className="font-mono text-xs font-semibold text-[#b45309]">02</span>
            <span>Battery Storage, Propane 80% Fill &amp; Thermal Conversions</span>
          </h2>
          <ul className="mt-4 space-y-3.5 text-sm leading-relaxed text-[#3e4652] sm:text-[15px] [&_strong]:font-semibold [&_strong]:text-[#14181f]">
            <li>
              <strong>Home Battery Autonomy &amp; TOU Arbitrage:</strong> Usable capacity divides
              multi-day outage drain by discharge efficiency (√0.90) and 90% LFP depth-of-discharge.
              Daily TOU arbitrage discharge is capped by both usable battery capacity (85% cycle
              budget) and actual household load during the 4–9 PM peak window (35% of whole-home
              daily kWh), while spread explicitly accounts for round-trip losses:{" "}
              <code className="rounded border border-[#dfd9cc] bg-[#f7f5f0] box-decoration-clone px-1.5 py-0.5 font-mono text-[12.5px] text-[#14181f] [overflow-wrap:anywhere]">
                Spread = PeakRate - (OffPeakRate / 0.90)
              </code>
              .
            </li>
            <li>
              <strong>DC &amp; AC Battery Runtime (Peukert&apos;s Law):</strong> For 12V–48V and
              custom banks, total DC draw includes inverter efficiency and no-load standby power:{" "}
              <code className="rounded border border-[#dfd9cc] bg-[#f7f5f0] box-decoration-clone px-1.5 py-0.5 font-mono text-[12.5px] text-[#14181f] [overflow-wrap:anywhere]">
                P_dc = P_dc_direct + (P_ac ÷ η_inv) + P_idle
              </code>
              . Above the C20 reference current{" "}
              <code className="rounded border border-[#dfd9cc] bg-[#f7f5f0] box-decoration-clone px-1.5 py-0.5 font-mono text-[12.5px] text-[#14181f] [overflow-wrap:anywhere]">
                I_ref = C_nom ÷ 20
              </code>
              , effective capacity derates via{" "}
              <code className="rounded border border-[#dfd9cc] bg-[#f7f5f0] box-decoration-clone px-1.5 py-0.5 font-mono text-[12.5px] text-[#14181f] [overflow-wrap:anywhere]">
                C_eff = C_nom × (I_ref ÷ I_dc)^(k − 1)
              </code>{" "}
              (k = 1.03 LiFePO4, 1.05 NMC, 1.15 AGM, 1.20 Flooded) before applying chemistry DoD. See
              the{" "}
              <Link
                href="/battery-runtime-calculator"
                className="font-semibold text-[#b45309] underline underline-offset-2 hover:text-[#92400e]"
              >
                Battery Runtime &amp; Amp-Hour Calculator
              </Link>
              .
            </li>
            <li>
              <strong>Propane 80% Safe-Fill &amp; BTU:</strong> Tank fill gallons cap at{" "}
              <code className="rounded border border-[#dfd9cc] bg-[#f7f5f0] box-decoration-clone px-1.5 py-0.5 font-mono text-[12.5px] text-[#14181f] [overflow-wrap:anywhere]">
                0.80 × TankCapacity
              </code>{" "}
              per NFPA 58. Propane Higher Heating Value is exact at 91,500 BTU/gal; natural gas at
              100,000 BTU/therm (10.38 therms/Mcf); electricity at 3,412 BTU/kWh.
            </li>
            <li>
              <strong>Heat Pump COP vs Furnace AFUE:</strong> Seasonal COP converts HSPF2 via{" "}
              <code className="rounded border border-[#dfd9cc] bg-[#f7f5f0] box-decoration-clone px-1.5 py-0.5 font-mono text-[12.5px] text-[#14181f] [overflow-wrap:anywhere]">
                COP = (HSPF2 / 3.412) × ClimateFactor
              </code>
              , enabling apples-to-apples delivered $/MMBtu comparisons across electricity, gas, and
              propane.
            </li>
          </ul>
        </section>

        <section className="vp-card p-5 sm:p-7">
          <h2 className="flex items-baseline gap-3 border-b border-[#14181f] pb-3 font-display text-xl font-bold tracking-[-0.02em] text-[#14181f]">
            <span className="font-mono text-xs font-semibold text-[#b45309]">03</span>
            <span>Solar Panel Tilt, Azimuth &amp; Row Spacing Geometry</span>
          </h2>
          <ul className="mt-4 space-y-3.5 text-sm leading-relaxed text-[#3e4652] sm:text-[15px] [&_strong]:font-semibold [&_strong]:text-[#14181f]">
            <li>
              <strong>Declination &amp; Noon Sun:</strong>{" "}
              <code className="rounded border border-[#dfd9cc] bg-[#f7f5f0] box-decoration-clone px-1.5 py-0.5 font-mono text-[12.5px] text-[#14181f] [overflow-wrap:anywhere]">
                δ = 23.45° × sin(360/365 × (284 + n))
              </code>{" "}
              and{" "}
              <code className="rounded border border-[#dfd9cc] bg-[#f7f5f0] box-decoration-clone px-1.5 py-0.5 font-mono text-[12.5px] text-[#14181f] [overflow-wrap:anywhere]">
                NoonElevation = 90° − |Latitude − δ|
              </code>
              , evaluated for all 365 days in either hemisphere.
            </li>
            <li>
              <strong>Year-Round Fixed Tilt:</strong>{" "}
              <code className="rounded border border-[#dfd9cc] bg-[#f7f5f0] box-decoration-clone px-1.5 py-0.5 font-mono text-[12.5px] text-[#14181f] [overflow-wrap:anywhere]">
                Tilt = 0.76 × |Latitude| + 3.1°
              </code>{" "}
              between 25° and 50°, 0.87 × |Latitude| below 25°, and 0.40 × |Latitude| + 21.1° above
              50°, facing true south in the Northern Hemisphere and true north in the Southern.
            </li>
            <li>
              <strong>Capture, Seasonal Schedules &amp; Spacing:</strong> Roof-pitch and azimuth
              percentages, 2- and 4-season angles, and switch dates come from a clear-sky model
              (air-mass-attenuated beam, 20% isotropic diffuse, 20% ground reflectance) integrated
              every 15 minutes of the year. Ground-mount row gaps use the winter-solstice sun. The{" "}
              <Link
                href="/solar-panel-tilt-angle-calculator"
                className="font-semibold text-[#b45309] underline underline-offset-2 hover:text-[#92400e]"
              >
                Solar Panel Tilt Angle Calculator
              </Link>{" "}
              lists every constant and limit.
            </li>
          </ul>
        </section>

        <section className="vp-card p-5 sm:p-7">
          <h2 className="flex items-baseline gap-3 border-b border-[#14181f] pb-3 font-display text-xl font-bold tracking-[-0.02em] text-[#14181f]">
            <span className="font-mono text-xs font-semibold text-[#b45309]">04</span>
            <span>Authoritative Primary Federal &amp; Standards Sources</span>
          </h2>
          <div className="mt-4 space-y-3">
            {AUTHORITATIVE_LINKS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                target="_blank"
                rel="noopener noreferrer"
                className="group block rounded-lg border border-[#dfd9cc] bg-[#f7f5f0] p-4 transition-colors hover:border-[#d97706] hover:bg-white"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-mono text-[11px] uppercase tracking-wider text-[#0f766e]">
                      {item.org}
                    </div>
                    <div className="mt-1 font-semibold leading-snug text-[#14181f] group-hover:text-[#b45309]">{item.title}</div>
                  </div>
                  <ExternalLink className="h-4 w-4 shrink-0 text-[#b45309]" />
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-[#47505e]">{item.note}</p>
              </a>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
