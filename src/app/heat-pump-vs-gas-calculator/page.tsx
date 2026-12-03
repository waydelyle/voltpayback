import { HeatPumpCalculator } from "@/components/calculators/HeatPumpCalculator";
import { FaqSection } from "@/components/FaqSection";
import { JsonLd } from "@/components/JsonLd";
import { PageMasthead } from "@/components/PageMasthead";
import { PrimarySourcesBar } from "@/components/PrimarySourcesBar";
import { FEED_METADATA } from "@/lib/energy/benchmarks";
import { buildConnectedGraph, buildPageMetadata } from "@/lib/seo";

const TITLE = "Heat Pump vs Gas & Propane Payback Calculator";
const DESC =
  "Compare annual operating costs and 15-year payback of cold-climate heat pumps versus gas and propane furnaces using live state EIA utility prices.";

export const metadata = buildPageMetadata({
  title: TITLE,
  description: DESC,
  path: "/heat-pump-vs-gas-calculator",
});

const FAQS = [
  {
    question: "How do you convert HSPF2 into seasonal heat pump COP?",
    answer:
      "Divide HSPF2 (Heating Seasonal Performance Factor, BTU/Wh) by 3.412 BTU/Wh to get the dimensionless seasonal Coefficient of Performance (COP). For example, an HSPF2 9.2 cold-climate heat pump averages COP ~2.70 in moderate climates and ~2.38 in severe northern winters.",
  },
  {
    question: "When does a heat pump beat a natural gas furnace on operating cost?",
    answer:
      "Compare delivered cost per MMBtu: Heat Pump $/MMBtu = ($/kWh) ÷ (0.003412 × COP), while Gas Furnace $/MMBtu = ($/therm) ÷ (0.10 × AFUE). Heat pumps almost always beat delivered propane and electric resistance heat, and beat natural gas wherever electricity-to-gas price ratios are favorable or rooftop solar offsets winter kWh.",
  },
  {
    question: "What heat pump rebates remain available in 2026?",
    answer:
      "While federal Section 25C tax credits expired December 31, 2025 under P.L. 119-21, state-administered HOMES and HEAR Home Energy Rebates plus local electric utility rebates ($1,000–$8,000 depending on state and household income) remain active in participating states.",
  },
];

export default function HeatPumpPage() {
  const graph = buildConnectedGraph({
    path: "/heat-pump-vs-gas-calculator",
    pageTitle: TITLE,
    pageDescription: DESC,
    breadcrumbs: [
      { name: "Home", path: "/" },
      { name: "Heat Pump vs Gas Calculator", path: "/heat-pump-vs-gas-calculator" },
    ],
    appName: "VoltPayback Heat Pump vs Gas & Propane Payback Calculator",
    faqs: FAQS,
  });

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
      <JsonLd data={graph} />
      <PageMasthead
        folio="Studio 05"
        section="Heat Pump vs Gas"
        accent="amber"
        kicker={<>COP / HSPF2 vs AFUE · Delivered $/MMBtu · Live State EIA Electricity, Gas &amp; Propane</>}
        title={<>Heat Pump vs Natural Gas &amp; Propane Operating Cost Calculator</>}
        deck={
          <>
            Benchmark delivered cost per million BTU, annual heating bills, 15-year cumulative spend,
            and net payback after state HOMES/HEAR and utility rebates.
          </>
        }
        specs={[
          { label: "Electricity", value: "3,412 BTU/kWh", tone: "emerald" },
          { label: "Natural gas", value: "100,000 BTU/therm" },
          { label: "Propane", value: "91,500 BTU/gal", tone: "amber" },
          { label: "U.S. gas avg", value: `$${FEED_METADATA.natGas.usAverageUsdTherm.toFixed(2)}/therm` },
        ]}
      />

      <HeatPumpCalculator />
      <FaqSection items={FAQS} />
      <PrimarySourcesBar />
    </div>
  );
}
