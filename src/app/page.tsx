import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, BatteryCharging, Compass, Flame, Gauge, PlugZap, ThermometerSun } from "lucide-react";
import { SolarPaybackCalculator } from "@/components/calculators/SolarPaybackCalculator";
import { FaqSection } from "@/components/FaqSection";
import { JsonLd } from "@/components/JsonLd";
import { JumpLink } from "@/components/JumpLink";
import { PageMasthead } from "@/components/PageMasthead";
import { PrimarySourcesBar } from "@/components/PrimarySourcesBar";
import { FEED_METADATA } from "@/lib/energy/benchmarks";
import { NREL_PERFORMANCE_RATIO } from "@/lib/energy/solar-payback";
import { buildPanelCountExample } from "@/lib/energy/solar-result-format";
import { buildConnectedGraph, SITE_URL } from "@/lib/seo";

const PAGE_TITLE = "Solar Cost & 25-Year Payback Calculator | VoltPayback";
const PAGE_DESC =
  "Calculate 50-state solar payback, detect 15–35% loan dealer fees, and audit solar quotes using live EIA electricity rates and NREL PVWatts data.";

export const metadata: Metadata = {
  title: { absolute: PAGE_TITLE },
  description: PAGE_DESC,
  alternates: { canonical: SITE_URL },
  openGraph: {
    type: "website",
    siteName: "VoltPayback",
    title: PAGE_TITLE,
    description: PAGE_DESC,
    url: SITE_URL,
    locale: "en_US",
  },
  twitter: {
    card: "summary_large_image",
    title: PAGE_TITLE,
    description: PAGE_DESC,
  },
};

const FAQS = [
  {
    question: "Is the 30% federal residential solar tax credit (Section 25D) still available in 2026?",
    answer:
      "No for new homeowner-owned cash or loan installations completed in 2026. Under Public Law 119-21 (OBBBA) and IRS Fact Sheet FS-2025-05, Section 25D expired after December 31, 2025. Third-party-owned (TPO) solar leases and PPAs still qualify under commercial Section 48E through December 31, 2027, and state credits, SRECs, and utility rebates remain active. VoltPayback defaults 2026 cash/loan federal credit to $0 so your payback curve reflects real out-of-pocket math.",
  },
  {
    question: "What is a solar loan dealer fee and how does it distort payback?",
    answer:
      "Many solar finance companies advertise artificially low 2.99%–4.99% APRs by adding a 15%–35% origination markup ('dealer fee') directly to your loan principal. A $25,000 cash system can silently balloon into a $33,000+ loan. Always ask installers for their zero-fee cash price per watt and compare against credit-union or HELOC financing.",
  },
  {
    question: "How does net billing (such as California NEM 3.0) change solar ROI?",
    answer:
      "Under full 1:1 retail net metering, every kWh exported to the grid offsets a retail kWh later. Under net-billing tariffs like CA NEM 3.0, midday exports are credited near wholesale avoided cost (~30% of retail). Pairing solar with a home battery raises self-consumption from ~42% to ~78%, though you should weigh the ~$13,500 battery hardware cost and replacement reserve against the added bill savings—VoltPayback defaults to solar-only and includes battery cost whenever you opt in.",
  },
  {
    question: "Where do VoltPayback's state electricity rates and solar production curves come from?",
    answer:
      "Residential electricity rates are refreshed from U.S. EIA Electric Power Monthly Table 5.6.A, weekly propane prices from the U.S. EIA Heating Oil & Propane Program (SHOPP), and state peak sun hours from NREL PVWatts baseline irradiance models with a 0.86 performance ratio and 0.5%/yr degradation.",
  },
];

const HUB_CARDS = [
  {
    href: "/battery-backup-calculator",
    icon: BatteryCharging,
    tag: "LFP & TOU Arbitrage",
    title: "Home Battery Backup Sizing",
    desc: "Size whole-home kWh autonomy, AC motor surge kW & 4–9 PM TOU payback.",
  },
  {
    href: "/propane-price-calculator",
    icon: Flame,
    tag: `EIA Weekly ${FEED_METADATA.propane.usAverageUsdGal.toFixed(2)}/gal`,
    title: "Propane Prices & 80% Tank Fill",
    desc: "Live PADD regional propane trends, 100–1000 gal fills & burn rate.",
  },
  {
    href: "/ev-charger-cost-calculator",
    icon: PlugZap,
    tag: "240V NEC 625.41",
    title: "Level 2 EV Charger Cost",
    desc: "40A–60A circuit, trenching, EVEMS panel math & ¢/mile savings.",
  },
  {
    href: "/heat-pump-vs-gas-calculator",
    icon: ThermometerSun,
    tag: "COP / HSPF2 vs AFUE",
    title: "Heat Pump vs Gas & Propane",
    desc: "Delivered $/MMBtu & 15-year heating payback by live state tariffs.",
  },
  {
    href: "/solar-panel-tilt-angle-calculator",
    icon: Compass,
    tag: "Any Latitude · Both Hemispheres",
    title: "Solar Panel Tilt Angle Calculator",
    desc: "Optimal fixed & seasonal tilt dates, roof pitch kWh loss & row spacing.",
  },
  {
    href: "/battery-runtime-calculator",
    icon: Gauge,
    tag: "Peukert C20 · DC & AC Loads",
    title: "Battery Runtime & Amp-Hour Calculator",
    desc: "Exact LiFePO4, AGM, flooded & NMC discharge runtime with inverter idle draw.",
  },
];

/** Worked examples come from the calculator engine itself, at each state's default inputs. */
const PANEL_EXAMPLE = buildPanelCountExample("CA");
const PANEL_EXAMPLE_ROWS = ["CA", "TX", "FL", "NY"].map(buildPanelCountExample);

export default function HomePage() {
  const graph = buildConnectedGraph({
    path: "/",
    pageTitle: PAGE_TITLE,
    pageDescription: PAGE_DESC,
    breadcrumbs: [{ name: "Home", path: "/" }],
    appName: "VoltPayback 50-State Solar Cost & Payback Calculator",
    appCategory: "FinanceApplication",
    faqs: FAQS,
  });

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
      <JsonLd data={graph} />

      {/* Editorial Masthead */}
      <PageMasthead
        noPrint
        folio="Studio 01"
        section="Solar Payback"
        kicker={<>Live EIA {FEED_METADATA.electricity.periodLabel} · NREL PVWatts</>}
        title={<>50-State Home Solar Cost, Dealer-Fee &amp; 25-Year Payback Studio</>}
        deck={
          <>
            Model realistic residential solar sizing, 2026 state incentives and net-metering tariffs,
            expose hidden 15–35% solar-loan dealer fees, print a proposal audit sheet, or scan an
            installer quote against live U.S. EIA &amp; NREL benchmarks.
          </>
        }
        actions={
          <>
            <JumpLink
              targetId="quote-audit"
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-[#14181f] px-4 py-2 text-sm font-semibold text-white shadow-[inset_0_-2px_0_#d97706] transition-colors hover:bg-[#272f3d]"
            >
              Audit a quote I already have <span aria-hidden="true">→</span>
            </JumpLink>
            <JumpLink
              targetId="solar-results"
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#14181f] px-4 py-2 text-sm font-semibold text-[#14181f] transition-colors hover:bg-[#14181f] hover:text-white"
            >
              See payback results <span aria-hidden="true">↓</span>
            </JumpLink>
          </>
        }
        specs={[
          { label: "U.S. avg rate", value: `${FEED_METADATA.electricity.usAverageCentsKwh}¢/kWh` },
          { label: "EIA period", value: FEED_METADATA.electricity.periodLabel },
          { label: "Fed. §25D (owned)", value: "Expired 12/31/25", tone: "coral" },
          { label: "Tax basis", value: "IRS FS-2025-05", tone: "emerald" },
        ]}
      />

      <SolarPaybackCalculator />

      {/* Server-rendered panel count explanation with a worked example from the engine */}
      <section id="panel-count" className="no-print mt-14 sm:mt-16">
        <h2 className="border-b-2 border-[#14181f] pb-3 font-display text-xl font-bold tracking-[-0.02em] text-[#14181f] sm:text-2xl">
          How Many Solar Panels Do I Need?
        </h2>
        <div className="mt-5 grid gap-6 lg:grid-cols-12">
          <div className="min-w-0 space-y-3 text-[15px] leading-relaxed text-[#2c333d] lg:col-span-6">
            <p>
              The calculator above sizes the array from your electricity use, then converts it to a
              panel count at {PANEL_EXAMPLE.panelWattage} W per panel. Example: a $
              {PANEL_EXAMPLE.monthlyBillUsd}/month {PANEL_EXAMPLE.stateName} bill at{" "}
              {PANEL_EXAMPLE.rateCentsKwh}¢/kWh is about{" "}
              {PANEL_EXAMPLE.annualUsageKwh.toLocaleString("en-US")} kWh a year, which works out to a{" "}
              {PANEL_EXAMPLE.systemKw} kW system, or{" "}
              <strong className="font-semibold text-[#14181f]">{PANEL_EXAMPLE.panelCount} panels</strong>.
            </p>
            <p>
              System size is annual kWh × the offset target ÷ the yearly output of 1 kW of panels
              (peak sun hours × 365 × {NREL_PERFORMANCE_RATIO} system efficiency × your roof
              factor). The offset target is 95% where exports earn close to the retail rate and 85%
              in net-billing states. Panel count is system watts ÷ {PANEL_EXAMPLE.panelWattage},
              rounded, with a 6-panel minimum.
            </p>
            <p className="text-sm text-[#47505e]">
              This is a planning estimate. Your installer&apos;s count will differ with panel wattage,
              usable roof area, shading, and roof direction; change the roof and usage inputs above
              to see the count update.
            </p>
          </div>
          <div className="min-w-0 lg:col-span-6">
            <div className="overflow-x-auto rounded-[10px] border border-[#dfd9cc] bg-white">
              <table className="w-full min-w-[21rem] text-left text-sm">
                <caption className="border-b border-[#dfd9cc] px-4 py-2.5 text-left font-mono text-[10.5px] font-semibold uppercase tracking-[0.1em] text-[#0f766e]">
                  Same ${PANEL_EXAMPLE.monthlyBillUsd}/month bill, four states
                </caption>
                <thead className="font-mono text-[10.5px] uppercase tracking-[0.06em] text-[#646e7d]">
                  <tr>
                    <th scope="col" className="px-4 py-2 font-medium">State</th>
                    <th scope="col" className="px-3 py-2 text-right font-medium">kWh/yr</th>
                    <th scope="col" className="px-3 py-2 text-right font-medium">Sun hrs</th>
                    <th scope="col" className="px-3 py-2 text-right font-medium">System</th>
                    <th scope="col" className="px-4 py-2 text-right font-medium">Panels</th>
                  </tr>
                </thead>
                <tbody className="font-mono-num text-[13px] text-[#14181f]">
                  {PANEL_EXAMPLE_ROWS.map((row) => (
                    <tr key={row.stateCode} className="border-t border-[#efece4]">
                      <th scope="row" className="px-4 py-2 font-sans font-semibold">{row.stateName}</th>
                      <td className="px-3 py-2 text-right">{row.annualUsageKwh.toLocaleString("en-US")}</td>
                      <td className="px-3 py-2 text-right">{row.peakSunHours}</td>
                      <td className="px-3 py-2 text-right">{row.systemKw} kW</td>
                      <td className="px-4 py-2 text-right font-bold">{row.panelCount}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-[#646e7d]">
              Each row uses that state&apos;s EIA {FEED_METADATA.electricity.periodLabel} residential
              rate and NREL PVWatts peak sun hours on an unshaded south-facing roof. A cheaper rate
              means more kWh for the same bill, so more panels.
            </p>
          </div>
        </div>
      </section>

      {/* Companion Home Energy Calculators */}
      <section className="no-print mt-14 sm:mt-16">
        <div className="flex items-end justify-between gap-4 border-b-2 border-[#14181f] pb-3">
          <h2 className="font-display text-xl font-bold tracking-[-0.02em] text-[#14181f] sm:text-2xl">
            Complete Home Electrification &amp; Fuel Calculators
          </h2>
          <Link
            href="/methodology"
            prefetch={false}
            className="-mb-2 inline-flex min-h-[44px] shrink-0 items-center gap-1 font-mono text-xs font-medium text-[#b45309] underline-offset-4 hover:underline"
          >
            <span className="whitespace-nowrap">View formulas</span>
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>
        <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {HUB_CARDS.map((card, idx) => {
            const Icon = card.icon;
            return (
              <Link key={card.href} href={card.href} prefetch={false} className="vp-card group flex flex-col justify-between p-5">
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#dfd9cc] bg-[#f7f5f0] text-[#b45309] transition-colors group-hover:border-[#14181f] group-hover:bg-[#14181f] group-hover:text-[#f59e0b]">
                      <Icon className="h-5 w-5" />
                    </div>
                    <span className="font-mono text-[11px] font-medium tabular-nums text-[#646e7d]">
                      {String(idx + 2).padStart(2, "0")}
                    </span>
                  </div>
                  <div className="mt-4 font-mono text-[10px] font-medium uppercase tracking-[0.1em] text-[#0f766e]">
                    {card.tag}
                  </div>
                  <h3 className="mt-1.5 font-display text-[17px] font-bold leading-snug tracking-[-0.015em] text-[#14181f]">
                    {card.title}
                  </h3>
                  <p className="mt-2 text-[13px] leading-relaxed text-[#47505e]">{card.desc}</p>
                </div>
                <div className="mt-5 flex items-center justify-between border-t border-[#efece4] pt-3 font-mono text-xs font-semibold text-[#14181f] transition-colors group-hover:text-[#b45309]">
                  <span>Open studio</span>
                  <ArrowUpRight className="h-4 w-4 transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      <FaqSection items={FAQS} />
      <PrimarySourcesBar />
    </div>
  );
}
