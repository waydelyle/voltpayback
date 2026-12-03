import Link from "next/link";
import { FEED_METADATA } from "@/lib/energy/benchmarks";
import { BrandMark } from "./SiteHeader";

const CALC_LINKS = [
  { href: "/", label: "50-State Solar Payback Calculator" },
  { href: "/battery-backup-calculator", label: "Home Battery Backup Sizing" },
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

export function SiteFooter() {
  return (
    <footer className="no-print mt-16 border-t border-[#dfd9cc] bg-[#14181f] text-[#e5e1d8]">
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
        <div className="grid gap-10 md:grid-cols-3">
          <div>
            <div className="flex items-center gap-2.5">
              <BrandMark />
              <span className="font-display text-lg font-bold tracking-tight text-white">
                VoltPayback
              </span>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-[#a8b0bc]">
              Independent residential solar, battery storage, propane, EV charging, and heat-pump
              payback modeling grounded in live U.S. EIA energy benchmarks and NREL PVWatts
              irradiance curves. Zero referral fees or lead-gen brokers.
            </p>
            <div className="mt-4 rounded-md border border-[#2a313d] bg-[#1b212b] p-3 font-mono text-xs text-[#cbd2dc]">
              <div>EIA Electricity: {FEED_METADATA.electricity.periodLabel} ({FEED_METADATA.electricity.usAverageCentsKwh}¢/kWh US)</div>
              <div className="mt-1">EIA Weekly Propane: {FEED_METADATA.propane.reportDateLabel} (${FEED_METADATA.propane.usAverageUsdGal.toFixed(3)}/gal US)</div>
              <div className="mt-1">EIA Nat Gas: {FEED_METADATA.natGas.periodLabel} (${FEED_METADATA.natGas.usAverageUsdTherm.toFixed(2)}/therm US)</div>
            </div>
          </div>

          <div>
            <h2 className="font-mono text-xs font-semibold uppercase tracking-[0.14em] text-[#f59e0b]">
              Calculators
            </h2>
            <ul className="mt-3 space-y-1.5 text-sm">
              {CALC_LINKS.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="inline-flex min-h-[36px] items-center text-[#d2d7df] hover:text-white"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h2 className="font-mono text-xs font-semibold uppercase tracking-[0.14em] text-[#f59e0b]">
              Standards & Governance
            </h2>
            <ul className="mt-3 space-y-1.5 text-sm">
              {TRUST_LINKS.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="inline-flex min-h-[36px] items-center text-[#d2d7df] hover:text-white"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
            <p className="mt-4 text-xs text-[#8f98a6]">
              Questions or utility tariff corrections:{" "}
              <a href="mailto:hello@voltpayback.com" className="text-[#f59e0b] underline">
                hello@voltpayback.com
              </a>
            </p>
          </div>
        </div>

        <div className="mt-10 flex flex-col gap-2 border-t border-[#2a313d] pt-6 text-xs text-[#8f98a6] sm:flex-row sm:items-center sm:justify-between">
          <p>© {new Date().getUTCFullYear()} VoltPayback. Independent informational energy modeling.</p>
          <p>Always verify utility net-metering tariffs, NEC permits &amp; tax rules before signing.</p>
        </div>
      </div>
    </footer>
  );
}
