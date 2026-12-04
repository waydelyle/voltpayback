import Link from "next/link";
import { ArrowUpRight, Gauge } from "lucide-react";
import { BatteryBackupCalculator } from "@/components/calculators/BatteryBackupCalculator";
import { FaqSection } from "@/components/FaqSection";
import { JsonLd } from "@/components/JsonLd";
import { PageMasthead } from "@/components/PageMasthead";
import { PrimarySourcesBar } from "@/components/PrimarySourcesBar";
import { buildConnectedGraph, buildPageMetadata } from "@/lib/seo";

const TITLE = "Home Battery Backup & TOU Sizing Calculator";
const DESC =
  "Size whole-home or critical-loads battery backup for kWh autonomy, AC motor surge kW, and Time-of-Use peak-shaving payback with LFP efficiency math.";

export const metadata = buildPageMetadata({
  title: TITLE,
  description: DESC,
  path: "/battery-backup-calculator",
});

const FAQS = [
  {
    question: "How many kWh of home battery storage do I need for whole-home vs critical loads?",
    answer:
      "A critical-loads backup panel (fridge, Wi-Fi, lights, furnace blower) typically uses 10–14 kWh/day and runs comfortably on a single 13.5 kWh LFP battery for ~1 day. Whole-home backup with central AC and a 240V well pump often requires 27–40.5 kWh (2–3 units) to satisfy both overnight kWh autonomy and motor starting surge kW.",
  },
  {
    question: "Why does Time-of-Use (TOU) battery payback depend on round-trip efficiency?",
    answer:
      "Modern LFP battery + hybrid inverter systems achieve roughly 90% AC-to-AC round-trip efficiency. Every 1 kWh discharged during 4–9 PM peak requires ~1.11 kWh of off-peak charging, so your true arbitrage spread is Peak Rate minus (Off-Peak Rate ÷ 0.90).",
  },
  {
    question: "Can a single home battery start a 3-ton central air conditioner?",
    answer:
      "Only if the battery inverter's Locked-Rotor-Amp (LRA) surge rating exceeds the compressor startup draw—usually 12–18 kW peak—or if you install a soft-start kit on the AC condenser, which cuts startup surge by 50–70%.",
  },
];

export default function BatteryBackupPage() {
  const graph = buildConnectedGraph({
    path: "/battery-backup-calculator",
    pageTitle: TITLE,
    pageDescription: DESC,
    breadcrumbs: [
      { name: "Home", path: "/" },
      { name: "Battery Backup Calculator", path: "/battery-backup-calculator" },
    ],
    appName: "VoltPayback Home Battery Storage & Backup Sizing Calculator",
    faqs: FAQS,
  });

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
      <JsonLd data={graph} />
      <PageMasthead
        noPrint
        folio="Studio 02"
        section="Battery Backup"
        accent="emerald"
        kicker={<>LFP Storage Sizing · Continuous &amp; Surge kW · TOU Peak Shaving</>}
        title={<>Home Battery Storage &amp; Whole-Home Backup Sizing Calculator</>}
        deck={
          <>
            Select critical loads or whole-home circuits to size usable kWh capacity, verify AC and
            well-pump peak surge kW, and calculate Time-of-Use (TOU) peak-shaving payback.
          </>
        }
        specs={[
          { label: "Chemistry", value: "LFP · 90% DoD" },
          { label: "Round-trip eff.", value: "90% AC-to-AC" },
          { label: "Module size", value: "13.5 kWh" },
          { label: "Peak window", value: "4–9 PM", tone: "amber" },
        ]}
      />

      <BatteryBackupCalculator />

      <section className="no-print mt-12">
        <Link
          href="/battery-runtime-calculator"
          className="vp-card group flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-3.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#dfd9cc] bg-[#f7f5f0] text-[#b45309] transition-colors group-hover:border-[#14181f] group-hover:bg-[#14181f] group-hover:text-[#f59e0b]">
              <Gauge className="h-5 w-5" />
            </div>
            <div>
              <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-[#0f766e]">
                Studio 07 · 12V / 24V / 48V DC &amp; AC Banks
              </div>
              <h2 className="mt-1 font-display text-base font-bold text-[#14181f]">
                Need Exact Hours &amp; Minutes for a 12V/24V/48V Battery Bank?
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[#47505e]">
                Use our DC &amp; AC Battery Runtime &amp; Amp-Hour Calculator for LiFePO4, AGM,
                Flooded Lead-Acid, and NMC Peukert derating, inverter idle draw, and multi-device
                RV/marine/CPAP load budgets.
              </p>
            </div>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1 font-mono text-xs font-semibold text-[#14181f] group-hover:text-[#b45309]">
            Open Studio 07
            <ArrowUpRight className="h-4 w-4 transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
          </span>
        </Link>
      </section>

      <FaqSection items={FAQS} />
      <PrimarySourcesBar />
    </div>
  );
}
