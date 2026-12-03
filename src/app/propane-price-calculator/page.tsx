import { PropanePriceCalculator } from "@/components/calculators/PropanePriceCalculator";
import { FaqSection } from "@/components/FaqSection";
import { JsonLd } from "@/components/JsonLd";
import { PrimarySourcesBar } from "@/components/PrimarySourcesBar";
import { FEED_METADATA } from "@/lib/energy/benchmarks";
import { buildConnectedGraph, buildPageMetadata } from "@/lib/seo";

const TITLE = "Weekly Propane Prices & Tank Fill Calculator";
const DESC =
  "Track live weekly U.S. EIA regional propane prices per gallon, calculate 80% safe-fill tank costs, winter burn rates, and heat-pump fuel savings.";

export const metadata = buildPageMetadata({
  title: TITLE,
  description: DESC,
  path: "/propane-price-calculator",
});

const FAQS = [
  {
    question: "Why can a 500-gallon propane tank only hold 400 gallons?",
    answer:
      "Under NFPA 58 safety regulations, above-ground and underground residential propane tanks are filled to a maximum of 80% liquid capacity. The remaining 20% vapor space accommodates liquid expansion when outdoor temperatures rise.",
  },
  {
    question: "How many BTUs are in one gallon of residential propane?",
    answer:
      "One liquid gallon of propane contains 91,500 BTU (Higher Heating Value). After accounting for furnace efficiency—for example, 85% AFUE—each gallon delivers 77,775 useful BTU into your home.",
  },
  {
    question: "How often are VoltPayback's regional propane prices updated?",
    answer:
      "Our automated weekly refresh pipeline pulls the U.S. Energy Information Administration (EIA) Weekly Heating Oil and Propane Program (SHOPP) survey every week during the October–March heating season, preserving regional PADD and state series with automated spike and staleness verification.",
  },
];

export default function PropanePricePage() {
  const graph = buildConnectedGraph({
    path: "/propane-price-calculator",
    pageTitle: TITLE,
    pageDescription: DESC,
    breadcrumbs: [
      { name: "Home", path: "/" },
      { name: "Propane Price Calculator", path: "/propane-price-calculator" },
    ],
    appName: "VoltPayback Weekly EIA Propane Price & Tank Fill Calculator",
    faqs: FAQS,
  });

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
      <JsonLd data={graph} />
      <section className="mb-8 border-b border-[#dfd9cc] pb-6">
        <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#b45309]">
          U.S. EIA Weekly SHOPP Survey ({FEED_METADATA.propane.reportDateLabel}) · NFPA 58 80% Fill Rule
        </div>
        <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-[#14181f] sm:text-4xl">
          Live Weekly U.S. Propane Prices, Tank Fill Cost &amp; Heating Burn Studio
        </h1>
        <p className="mt-2.5 max-w-3xl text-base text-[#47505e]">
          Track official U.S. EIA regional propane prices per gallon, price a 100–1,000 gallon tank
          refill under the 80% safe-fill ceiling, estimate winter burn rate, and compare propane vs
          cold-climate heat pump costs.
        </p>
      </section>

      <PropanePriceCalculator />
      <FaqSection items={FAQS} />
      <PrimarySourcesBar />
    </div>
  );
}
