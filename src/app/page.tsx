import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, BatteryCharging, Flame, PlugZap, Sun, ThermometerSun } from "lucide-react";
import { SolarPaybackCalculator } from "@/components/calculators/SolarPaybackCalculator";
import { FaqSection } from "@/components/FaqSection";
import { JsonLd } from "@/components/JsonLd";
import { PrimarySourcesBar } from "@/components/PrimarySourcesBar";
import { FEED_METADATA } from "@/lib/energy/benchmarks";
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
      "Under full 1:1 retail net metering, every kWh exported to the grid offsets a retail kWh later. Under net-billing tariffs like CA NEM 3.0, midday exports are credited near wholesale avoided cost (~30% of retail). Pairing solar with a home battery raises self-consumption from ~42% to ~78%, dramatically shortening payback.",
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
    desc: "Size kWh autonomy, AC motor surge kW & peak-shaving payback.",
  },
  {
    href: "/propane-price-calculator",
    icon: Flame,
    tag: `EIA Weekly $${FEED_METADATA.propane.usAverageUsdGal.toFixed(2)}/gal`,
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
];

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

      {/* Editorial Hero */}
      <section className="no-print mb-8 border-b border-[#dfd9cc] pb-7">
        <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] uppercase tracking-[0.14em] text-[#646e7d]">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#14181f] px-3 py-1 text-[#f59e0b]">
            <Sun className="h-3.5 w-3.5" />
            Live EIA {FEED_METADATA.electricity.periodLabel} · U.S. Avg {FEED_METADATA.electricity.usAverageCentsKwh}¢/kWh
          </span>
          <span className="rounded-full border border-[#dfd9cc] bg-white px-3 py-1 text-[#0f766e]">
            2026 IRS FS-2025-05 Accurate
          </span>
        </div>

        <h1 className="mt-4 font-display text-3xl font-bold tracking-tight text-[#14181f] sm:text-4xl lg:text-[2.65rem] lg:leading-[1.08]">
          50-State Home Solar Cost, Dealer-Fee &amp; 25-Year Payback Studio
        </h1>
        <p className="mt-3 max-w-3xl text-base leading-relaxed text-[#47505e]">
          Model realistic residential solar sizing, 2026 state incentives and net-metering tariffs,
          expose hidden 15–35% solar-loan dealer fees, print a proposal audit sheet, or scan an
          installer quote against live U.S. EIA &amp; NREL benchmarks.
        </p>
      </section>

      <SolarPaybackCalculator />

      {/* Companion Home Energy Calculators */}
      <section className="no-print mt-12">
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="font-display text-xl font-bold tracking-tight text-[#14181f]">
            Complete Home Electrification &amp; Fuel Calculators
          </h2>
          <Link href="/methodology" className="text-xs font-mono text-[#b45309] hover:underline">
            View formulas →
          </Link>
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {HUB_CARDS.map((card) => {
            const Icon = card.icon;
            return (
              <Link
                key={card.href}
                href={card.href}
                className="group flex flex-col justify-between rounded-xl border border-[#dfd9cc] bg-white p-5 hover:border-[#d97706] transition-colors"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#f7f5f0] text-[#b45309] group-hover:bg-[#14181f] group-hover:text-[#f59e0b]">
                      <Icon className="h-5 w-5" />
                    </div>
                    <span className="font-mono text-[10px] uppercase tracking-wider text-[#0f766e]">
                      {card.tag}
                    </span>
                  </div>
                  <h3 className="mt-3 font-display text-base font-bold text-[#14181f] group-hover:text-[#b45309]">
                    {card.title}
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#47505e]">{card.desc}</p>
                </div>
                <div className="mt-4 inline-flex items-center gap-1 font-mono text-xs font-semibold text-[#14181f] group-hover:text-[#b45309]">
                  <span>Open studio</span>
                  <ArrowRight className="h-3.5 w-3.5" />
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
