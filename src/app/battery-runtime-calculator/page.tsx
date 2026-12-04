import Link from "next/link";
import { ArrowUpRight, BatteryCharging, Compass, SunMedium } from "lucide-react";
import { BatteryRuntimeCalculator } from "@/components/calculators/BatteryRuntimeCalculator";
import { FaqSection, type FaqItem } from "@/components/FaqSection";
import { JsonLd } from "@/components/JsonLd";
import { PageMasthead } from "@/components/PageMasthead";
import { PrimarySourcesBar } from "@/components/PrimarySourcesBar";
import { buildCommonBatteryReferenceTable } from "@/lib/energy/battery-runtime";
import { buildConnectedGraph, buildPageMetadata } from "@/lib/seo";

const PATH = "/battery-runtime-calculator";
const TITLE = "Battery Runtime & Amp-Hour Calculator";
const DESC =
  "Calculate DC & AC battery runtime for LiFePO4, AGM, flooded, and NMC banks with Peukert's law, inverter efficiency, idle draw, and multi-device loads.";

export const metadata = buildPageMetadata({
  title: TITLE,
  description: DESC,
  path: PATH,
  keywords: [
    "battery runtime calculator",
    "amp hour calculator",
    "battery discharge time calculator",
    "Peukert law battery calculator",
    "LiFePO4 vs AGM runtime",
    "12V 100Ah battery runtime",
    "inverter battery runtime calculator",
  ],
});

const REFERENCE_ROWS = buildCommonBatteryReferenceTable();

const CODE_CLASS =
  "rounded border border-[#dfd9cc] bg-[#f7f5f0] box-decoration-clone px-1.5 py-0.5 font-mono text-[12.5px] text-[#14181f] [overflow-wrap:anywhere]";

const FAQS: FaqItem[] = [
  {
    question: "How long will a 12V 100Ah battery last on a 100W or 500W load?",
    answer:
      "It depends heavily on chemistry and whether you use an AC inverter. A 12V 100Ah LiFePO4 battery (85% DoD, Peukert k=1.03) running a 100W AC load through a 90% efficient inverter with 15W standby draw pulls ~126W (10.5A) DC and runs for roughly 7h 55m. Under the same 100W AC load, a 12V 100Ah AGM battery (50% DoD, k=1.15) lasts ~4h 15m. At 500W AC (~571W / 47.6A DC), Peukert derating hits lead-acid hard: LiFePO4 delivers ~1h 40m while AGM drops to ~45m and Flooded Lead-Acid drops to ~40m.",
  },
  {
    question: "What is Peukert's law and why does a lead-acid battery lose capacity at high amps?",
    answer:
      "Battery amp-hour ratings are standardized at a slow 20-hour discharge rate (C20 — 5A for a 100Ah battery). When you draw current faster than C20, internal resistance and slower electrolyte diffusion inside the plates reduce usable capacity according to Peukert's exponent k. Flooded lead-acid (k ≈ 1.20) and AGM (k ≈ 1.15) can lose 25%–40% of their rated capacity at a 0.5C draw, whereas LiFePO4 (k ≈ 1.03) and NMC (k ≈ 1.05) retain over 90% of nominal capacity even at high discharge rates.",
  },
  {
    question: "How does an AC inverter's efficiency and idle standby draw affect battery runtime?",
    answer:
      "An inverter loses 5%–15% of power as heat during DC-to-AC conversion (85%–95% efficiency) plus draws a continuous no-load standby current—typically 10W to 30W for a 1000W–2000W pure sine wave inverter—just to stay powered on. Total DC power drawn from the battery is (AC Watts ÷ Inverter Efficiency) + Standby Idle Watts. For small loads like a 30W Starlink Mini or 45W CPAP, powering them via a direct 12V DC adapter instead of an AC inverter often adds 25%–40% more runtime.",
  },
  {
    question: "How do series and parallel wiring change battery voltage and amp-hours?",
    answer:
      "Wiring identical batteries in series adds voltage while keeping amp-hours unchanged (two 12V 100Ah batteries in series = 24V 100Ah = 2,400 Wh). Wiring in parallel adds amp-hours while keeping voltage unchanged (two 12V 100Ah batteries in parallel = 12V 200Ah = 2,400 Wh). Both store the exact same 2,400 Wh, but a 24V or 48V bank cuts DC current in half or a quarter for the same wattage—reducing cable size, heat loss, and voltage drop.",
  },
  {
    question: "Should I use this calculator or the Home Battery Backup Calculator?",
    answer:
      "Use this Battery Runtime & Amp-Hour Calculator for 12V/24V/36V/48V off-grid, RV, marine, trolling motor, CPAP, sump pump, and portable DC/AC battery banks where Peukert's law, chemistry DoD, and inverter idle draw drive exact hours and minutes. Use our Home Battery Backup Calculator when sizing whole-home 13.5–40.5 kWh residential storage walls for 240V AC compressor surge kW and utility Time-of-Use peak-shaving payback.",
  },
];

const RELATED = [
  {
    href: "/battery-backup-calculator",
    icon: BatteryCharging,
    tag: "Studio 02 · Whole-Home Storage",
    title: "Home Battery Backup & TOU Sizing",
    desc: "Size 13.5–40.5 kWh whole-home LFP walls for multi-day autonomy, AC surge kW, and 4–9 PM TOU payback.",
  },
  {
    href: "/solar-panel-tilt-angle-calculator",
    icon: Compass,
    tag: "Studio 06 · Off-Grid & Roof Geometry",
    title: "Solar Panel Tilt Angle Calculator",
    desc: "Optimize fixed and seasonal panel tilt angles for recharging off-grid RV, cabin, and rooftop solar arrays.",
  },
  {
    href: "/",
    icon: SunMedium,
    tag: "Studio 01 · 50-State Solar ROI",
    title: "50-State Solar Cost & Payback Studio",
    desc: "Model 25-year solar cash flow, live EIA electricity rates, net metering, and dealer-fee traps by state.",
  },
];

export default function BatteryRuntimePage() {
  const graph = buildConnectedGraph({
    path: PATH,
    pageTitle: TITLE,
    pageDescription: DESC,
    breadcrumbs: [
      { name: "Home", path: "/" },
      { name: "Battery Runtime Calculator", path: PATH },
    ],
    appName: "VoltPayback DC & AC Battery Runtime & Amp-Hour Calculator",
    appCategory: "UtilitiesApplication",
    faqs: FAQS,
  });

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
      <JsonLd data={graph} />

      <PageMasthead
        folio="Studio 07"
        section="Battery Runtime"
        accent="emerald"
        kicker={<>Peukert C20 Physics · DC &amp; AC Inverter Losses · Multi-Device Budget</>}
        title={<>DC &amp; AC Battery Runtime &amp; Amp-Hour Calculator</>}
        deck={
          <>
            Model exact hours and minutes of runtime for 12V, 24V, 36V, 48V, or custom LiFePO4,
            AGM, Flooded Lead-Acid, and NMC banks with Peukert capacity derating, inverter
            efficiency, standby draw, and multi-device DC/AC load budgets.
          </>
        }
        specs={[
          { label: "Chemistries", value: "LiFePO4 · AGM · FLA · NMC" },
          { label: "Voltage bus", value: "12V–48V + Custom", tone: "emerald" },
          { label: "Peukert basis", value: "C20 · k = 1.03–1.20" },
          { label: "Inverter model", value: "85–95% + Idle W", tone: "amber" },
        ]}
      />

      <BatteryRuntimeCalculator />

      {/* SSR Reference Table for Common 12V 100Ah & 200Ah Batteries */}
      <section className="mt-14 sm:mt-16">
        <div className="flex items-end justify-between gap-4 border-b-2 border-[#14181f] pb-3">
          <h2 className="font-display text-xl font-bold tracking-[-0.02em] text-[#14181f] sm:text-2xl">
            12V 100Ah &amp; 200Ah Battery Runtime Reference Table
          </h2>
          <span className="vp-eyebrow hidden shrink-0 text-[#646e7d] sm:inline">
            Peukert C20 · 90% AC eff · 15W idle
          </span>
        </div>

        <div className="mt-5 vp-card p-4 sm:p-5">
          <div className="overflow-x-auto">
            <table className="vp-table">
              <thead>
                <tr>
                  <th scope="col" className="py-2 pr-3">Load</th>
                  <th scope="col" className="py-2 pr-3">Typical Use</th>
                  <th scope="col" className="num py-2 pr-3">100Ah LiFePO4</th>
                  <th scope="col" className="num py-2 pr-3">100Ah AGM</th>
                  <th scope="col" className="num py-2 pr-3">100Ah Flooded</th>
                  <th scope="col" className="num py-2 pr-3">200Ah LiFePO4</th>
                  <th scope="col" className="num py-2 pr-3">200Ah AGM</th>
                  <th scope="col" className="num py-2">200Ah Flooded</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#efece4] font-mono-num">
                {REFERENCE_ROWS.map((row) => (
                  <tr key={row.loadWatts}>
                    <th scope="row" className="py-2.5 pr-3 text-left font-semibold text-[#14181f]">
                      {row.loadWatts.toLocaleString("en-US")}W{" "}
                      <span className="text-[10px] font-medium uppercase text-[#646e7d]">
                        {row.loadType === "dc" ? "DC" : "AC"}
                      </span>
                    </th>
                    <td className="py-2.5 pr-3 font-sans text-[#47505e] whitespace-normal sm:whitespace-nowrap">
                      {row.exampleLabel}
                    </td>
                    <td className="num py-2.5 pr-3 font-semibold text-[#0f766e]">
                      {row.ah100Lifepo4}
                    </td>
                    <td className="num py-2.5 pr-3">{row.ah100Agm}</td>
                    <td className="num py-2.5 pr-3 text-[#646e7d]">{row.ah100Flooded}</td>
                    <td className="num py-2.5 pr-3 font-semibold text-[#0f766e]">
                      {row.ah200Lifepo4}
                    </td>
                    <td className="num py-2.5 pr-3">{row.ah200Agm}</td>
                    <td className="num py-2.5 text-[#646e7d]">{row.ah200Flooded}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-[#646e7d]">
            Computed at 12V nominal using each chemistry&apos;s standard safe Depth of Discharge
            (LiFePO4 85% DoD / k=1.03, AGM 50% DoD / k=1.15, Flooded Lead-Acid 50% DoD / k=1.20)
            referenced to the C20 rating. Loads of 25W and 50W assume direct 12V DC wiring;
            100W–1,000W loads include a 90% efficient AC inverter with 15W standby draw.
          </p>
        </div>
      </section>

      {/* Engineering Equations & Methodology */}
      <section className="mt-14 sm:mt-16">
        <div className="flex items-end justify-between gap-4 border-b-2 border-[#14181f] pb-3">
          <h2 className="font-display text-xl font-bold tracking-[-0.02em] text-[#14181f] sm:text-2xl">
            How the Peukert &amp; Inverter Runtime Math Works
          </h2>
          <Link
            href="/methodology"
            className="-mb-2 inline-flex min-h-[44px] shrink-0 items-center gap-1 font-mono text-xs font-medium text-[#b45309] underline-offset-4 hover:underline"
          >
            <span>Full methodology</span>
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="mt-5 vp-card p-5 sm:p-7">
          <ul className="space-y-3.5 text-sm leading-relaxed text-[#3e4652] sm:text-[15px] [&_strong]:font-semibold [&_strong]:text-[#14181f]">
            <li>
              <strong>Total DC battery power:</strong>{" "}
              <code className={CODE_CLASS}>
                P_dc = P_dc_direct + (P_ac ÷ η_inv) + P_idle
              </code>{" "}
              and{" "}
              <code className={CODE_CLASS}>I_dc = P_dc ÷ V_sys</code>. Standby idle draw{" "}
              <code className={CODE_CLASS}>P_idle</code> applies whenever the AC inverter is active
              and drops to zero for DC-only circuits.
            </li>
            <li>
              <strong>Peukert effective capacity (C20 basis):</strong> Relative to reference current{" "}
              <code className={CODE_CLASS}>I_ref = C_nom ÷ 20</code>, high discharge rates reduce
              available amp-hours by{" "}
              <code className={CODE_CLASS}>
                C_eff = C_nom × min(1, (I_ref ÷ I_dc)^(k − 1))
              </code>
              . Capping the factor at 1.0 prevents over-promising extra capacity during ultra-slow
              trickle loads while faithfully modeling high-rate lead-acid voltage and chemical
              losses.
            </li>
            <li>
              <strong>Usable energy &amp; runtime:</strong> Applying safe Depth of Discharge gives{" "}
              <code className={CODE_CLASS}>C_usable = C_eff × (DoD ÷ 100)</code> and{" "}
              <code className={CODE_CLASS}>Runtime (h) = C_usable ÷ I_dc</code>. For mixed duty-cycle
              loads (such as a 12V RV compressor fridge or intermittent sump pump), average watts
              drive runtime while peak simultaneous amps check C-rate and BMS/wire sizing limits.
            </li>
            <li>
              <strong>Series &amp; parallel banks:</strong>{" "}
              <code className={CODE_CLASS}>V_bank = V_unit × S</code>,{" "}
              <code className={CODE_CLASS}>Ah_bank = Ah_unit × P</code>, and{" "}
              <code className={CODE_CLASS}>Wh_bank = V_bank × Ah_bank</code>. Higher bus voltages
              (24V or 48V) cut current proportionally without changing total watt-hours.
            </li>
          </ul>
        </div>
      </section>

      {/* Related Studios */}
      <section className="no-print mt-14 sm:mt-16">
        <div className="border-b-2 border-[#14181f] pb-3">
          <h2 className="font-display text-xl font-bold tracking-[-0.02em] text-[#14181f] sm:text-2xl">
            Related Energy &amp; Storage Studios
          </h2>
        </div>
        <div className="mt-5 grid gap-4 sm:grid-cols-3">
          {RELATED.map((card) => {
            const Icon = card.icon;
            return (
              <Link
                key={card.href}
                href={card.href}
                className="vp-card group flex flex-col justify-between p-5"
              >
                <div>
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#dfd9cc] bg-[#f7f5f0] text-[#b45309] transition-colors group-hover:border-[#14181f] group-hover:bg-[#14181f] group-hover:text-[#f59e0b]">
                    <Icon className="h-5 w-5" />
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

      <FaqSection title="Battery Runtime & Peukert's Law FAQ" items={FAQS} />
      <PrimarySourcesBar />
    </div>
  );
}
