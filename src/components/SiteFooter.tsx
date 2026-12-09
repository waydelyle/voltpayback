import Link from "next/link";
import { FEED_METADATA } from "@/lib/energy/benchmarks";
import { BrandMark } from "./SiteHeader";

const CALC_LINKS = [
  { href: "/", label: "50-State Solar Payback Calculator" },
  { href: "/solar-panel-tilt-angle-calculator", label: "Solar Panel Tilt Angle Calculator" },
  { href: "/battery-backup-calculator", label: "Home Battery Backup Sizing" },
  { href: "/battery-runtime-calculator", label: "DC & AC Battery Runtime & Ah" },
  { href: "/propane-price-calculator", label: "Weekly EIA Propane Price & Fill" },
  { href: "/ev-charger-cost-calculator", label: "Level 2 EV Charger Install Cost" },
  { href: "/heat-pump-vs-gas-calculator", label: "Heat Pump vs Gas & Propane" },
];

const TRUST_LINKS = [
  { href: "/methodology", label: "Methodology & Primary Sources" },
  { href: "/about", label: "About VoltPayback" },
  { href: "/privacy", label: "Privacy & AI Disclosure" },
  { href: "/terms", label: "Terms & Energy Modeling Disclaimer" },
  { href: "/contact", label: "Contact" },
];

const FEEDS = [
  {
    label: "Electricity",
    period: FEED_METADATA.electricity.periodLabel,
    value: `${FEED_METADATA.electricity.usAverageCentsKwh}¢/kWh`,
  },
  {
    label: "Weekly propane",
    period: FEED_METADATA.propane.reportDateLabel,
    value: `$${FEED_METADATA.propane.usAverageUsdGal.toFixed(3)}/gal`,
  },
  {
    label: "Natural gas",
    period: FEED_METADATA.natGas.periodLabel,
    value: `$${FEED_METADATA.natGas.usAverageUsdTherm.toFixed(2)}/therm`,
  },
];

function FooterLinks({ title, links }: { title: string; links: Array<{ href: string; label: string }> }) {
  return (
    <div>
      <h2 className="vp-eyebrow border-b border-[#2a313d] pb-2.5 text-[#f59e0b]">{title}</h2>
      <ul className="mt-1.5 text-sm">
        {links.map((link) => (
          <li key={link.href}>
            <Link
              href={link.href}
              prefetch={false}
              className="group flex min-h-[44px] items-center gap-2 text-[#d2d7df] transition-colors hover:text-white"
            >
              <span
                aria-hidden="true"
                className="h-px w-3 shrink-0 bg-[#47505e] transition-[width,background-color] duration-200 group-hover:w-5 group-hover:bg-[#f59e0b]"
              />
              {link.label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function SiteFooter() {
  return (
    <footer className="no-print mt-20 border-t-2 border-[#d97706] bg-[#14181f] text-[#e5e1d8]">
      <div className="mx-auto max-w-6xl px-4 pb-8 pt-12 sm:px-6 sm:pt-14">
        <div className="grid gap-10 md:grid-cols-12 md:gap-8">
          <div className="md:col-span-5">
            <div className="flex items-center gap-2.5">
              <BrandMark className="h-8 w-8" />
              <span className="font-display text-xl font-bold tracking-[-0.02em] text-white">VoltPayback</span>
            </div>
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-[#a8b0bc]">
              Independent residential solar, panel tilt, battery storage, propane, EV charging, and
              heat-pump payback modeling grounded in live U.S. EIA energy benchmarks and NREL PVWatts
              irradiance curves. Zero referral fees or lead-gen brokers.
            </p>

            <div className="mt-6 max-w-sm rounded-lg border border-[#2a313d] bg-[#1b212b]">
              <div className="vp-eyebrow flex items-center gap-2 border-b border-[#2a313d] px-3.5 py-2 text-[10px] text-[#8f98a6]">
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#10b981]" />
                U.S. EIA feed status
              </div>
              <dl className="divide-y divide-[#2a313d] font-mono text-xs">
                {FEEDS.map((feed) => (
                  <div key={feed.label} className="flex items-baseline justify-between gap-3 px-3.5 py-2">
                    <dt className="text-[#a8b0bc]">
                      {feed.label} <span className="text-[#8f98a6]">· {feed.period}</span>
                    </dt>
                    <dd className="font-mono-num shrink-0 font-semibold text-white">{feed.value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>

          <div className="md:col-span-4">
            <FooterLinks title="Calculators" links={CALC_LINKS} />
          </div>

          <div className="md:col-span-3">
            <FooterLinks title="Standards & Governance" links={TRUST_LINKS} />
            <p className="mt-4 text-xs leading-relaxed text-[#8f98a6]">Questions or utility tariff corrections:</p>
            <a
              href="mailto:hello@voltpayback.com"
              className="mt-1 inline-flex min-h-[44px] items-center font-mono text-[13px] font-medium text-[#f59e0b] underline decoration-[#7c4a06] underline-offset-4 transition-colors hover:text-[#fbbf24] hover:decoration-[#f59e0b]"
            >
              hello@voltpayback.com
            </a>
          </div>
        </div>

        <div className="mt-12 flex flex-col gap-2 border-t border-[#2a313d] pt-6 text-xs leading-relaxed text-[#8f98a6] sm:flex-row sm:items-center sm:justify-between">
          <p>© {new Date().getUTCFullYear()} VoltPayback. Independent informational energy modeling.</p>
          <p>Always verify utility net-metering tariffs, NEC permits &amp; tax rules before signing.</p>
        </div>
      </div>
    </footer>
  );
}
