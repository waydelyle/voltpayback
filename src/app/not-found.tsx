import Link from "next/link";
import { ArrowRight } from "lucide-react";

const TOOLS = [
  { href: "/", label: "50-State Solar Cost & Payback Studio" },
  { href: "/solar-panel-tilt-angle-calculator", label: "Solar Panel Tilt Angle Calculator" },
  { href: "/battery-backup-calculator", label: "Home Battery Backup Sizing" },
  { href: "/battery-runtime-calculator", label: "DC & AC Battery Runtime & Amp-Hour Calculator" },
  { href: "/propane-price-calculator", label: "Weekly EIA Propane Prices & 80% Tank Fill" },
  { href: "/ev-charger-cost-calculator", label: "Level 2 EV Charger Cost Calculator" },
  { href: "/heat-pump-vs-gas-calculator", label: "Heat Pump vs Gas & Propane Payback" },
];

export default function NotFound() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-14 sm:px-6">
      <div className="vp-card p-6 sm:p-8">
        <div className="vp-eyebrow text-[#b45309]">Error 404 · Page Not Found</div>
        <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-[#14181f]">
          That Energy Studio Page Doesn&apos;t Exist
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-[#47505e]">
          The URL you requested may have moved or been mistyped. Jump straight into any of
          VoltPayback&apos;s live 50-state calculators below.
        </p>
        <div className="mt-6 grid gap-2.5 sm:grid-cols-2">
          {TOOLS.map((tool) => (
            <Link
              key={tool.href}
              href={tool.href}
              className="flex min-h-[44px] items-center justify-between gap-2 rounded-lg border border-[#dfd9cc] bg-[#f7f5f0] px-4 py-2.5 text-sm font-semibold text-[#14181f] transition-colors hover:border-[#d97706] hover:bg-white"
            >
              <span>{tool.label}</span>
              <ArrowRight className="h-4 w-4 shrink-0 text-[#b45309]" />
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
