import { EvChargerCalculator } from "@/components/calculators/EvChargerCalculator";
import { FaqSection } from "@/components/FaqSection";
import { JsonLd } from "@/components/JsonLd";
import { PageMasthead } from "@/components/PageMasthead";
import { PrimarySourcesBar } from "@/components/PrimarySourcesBar";
import { FEED_METADATA } from "@/lib/energy/benchmarks";
import { buildConnectedGraph, buildPageMetadata } from "@/lib/seo";

const TITLE = "Level 2 EV Charger Installation Cost Calculator";
const DESC =
  "Estimate 240V Level 2 EV charger installation costs for 40A–60A circuits, trenching, and panel upgrades, plus state-by-state EV vs gas mile savings.";

export const metadata = buildPageMetadata({
  title: TITLE,
  description: DESC,
  path: "/ev-charger-cost-calculator",
});

const FAQS = [
  {
    question: "Why does a 48A EV charger require a 60A circuit breaker?",
    answer:
      "Under NEC Article 625.41, EV charging is classified as a continuous load (3+ hours), so conductors and overcurrent protection must be rated at 125% of continuous charging current: 48A × 1.25 = 60A breaker (and 48A units must be hardwired under NEC 625.44).",
  },
  {
    question: "Do I need a 200A panel upgrade to install a Level 2 EV charger?",
    answer:
      "Often no. If an NEC Article 220 load calculation shows limited headroom on a 100A or 150A service, a UL-listed EV Energy Management System (EVEMS) dynamically throttles charging when major appliances run, typically costing ~$950 instead of $3,000–$4,500 for a full service upgrade.",
  },
  {
    question: "How much cheaper is home Level 2 EV charging compared to gasoline?",
    answer:
      "At the U.S. average EIA rate (~18¢/kWh) and 3.4 mi/kWh efficiency (accounting for 10% charger loss), home EV charging costs roughly 5.9¢/mile—less than half the ~12.3¢/mile cost of a 28 MPG gas car at $3.45/gal, saving $700–$1,200+ annually.",
  },
];

export default function EvChargerCostPage() {
  const graph = buildConnectedGraph({
    path: "/ev-charger-cost-calculator",
    pageTitle: TITLE,
    pageDescription: DESC,
    breadcrumbs: [
      { name: "Home", path: "/" },
      { name: "EV Charger Cost Calculator", path: "/ev-charger-cost-calculator" },
    ],
    appName: "VoltPayback Level 2 EV Charger Installation Cost Calculator",
    faqs: FAQS,
  });

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
      <JsonLd data={graph} />
      <PageMasthead
        folio="Studio 04"
        section="EV Charger"
        accent="emerald"
        kicker={<>240V 40A / 50A / 60A Circuits · NEC 625.41 · State EIA Electricity Rates</>}
        title={<>Level 2 EV Charger Installation Cost &amp; Gas Savings Calculator</>}
        deck={
          <>
            Itemize 240V EVSE hardware, copper wire run, permits, trenching, and smart EVEMS vs 200A
            panel upgrades—then calculate per-mile EV vs gasoline savings in your state.
          </>
        }
        specs={[
          { label: "Circuit tiers", value: "40 / 50 / 60 A" },
          { label: "Supply", value: "240 V Level 2" },
          { label: "Continuous load", value: "80% of breaker" },
          { label: "U.S. avg rate", value: `${FEED_METADATA.electricity.usAverageCentsKwh}¢/kWh`, tone: "emerald" },
        ]}
      />

      <EvChargerCalculator />
      <FaqSection items={FAQS} />
      <PrimarySourcesBar />
    </div>
  );
}
