import { JsonLd } from "@/components/JsonLd";
import { buildConnectedGraph, buildPageMetadata } from "@/lib/seo";

const TITLE = "About VoltPayback — Independent Energy Studio";
const DESC =
  "Learn how VoltPayback builds transparent, ad-free solar, battery, propane, EV charger, and heat-pump payback tools with zero contractor lead fees.";

export const metadata = buildPageMetadata({
  title: TITLE,
  description: DESC,
  path: "/about",
});

export default function AboutPage() {
  const graph = buildConnectedGraph({
    path: "/about",
    pageTitle: TITLE,
    pageDescription: DESC,
    breadcrumbs: [
      { name: "Home", path: "/" },
      { name: "About", path: "/about" },
    ],
  });

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <JsonLd data={graph} />
      <h1 className="font-display text-3xl font-bold tracking-tight text-[#14181f]">
        About VoltPayback
      </h1>
      <div className="mt-6 space-y-4 vp-card p-6 text-sm leading-relaxed text-[#3e4652]">
        <p>
          <strong>VoltPayback</strong> is an independent home-energy modeling studio built to help
          U.S. homeowners evaluate rooftop solar, home battery storage, residential propane fills,
          Level 2 EV charging circuits, and cold-climate heat pumps using transparent engineering
          math and live public U.S. EIA energy benchmarks.
        </p>
        <p>
          Most online solar and HVAC calculators exist to capture your phone number and sell it to
          call-center lead aggregators. VoltPayback never asks for your phone number, never sells
          homeowner leads, and earns zero referral commissions from solar installers, lenders, or
          propane suppliers.
        </p>
        <p>
          When you use our local installer finder, results link directly to independent regional
          company websites—actively filtering out directory and lead-broker domains—so you can gather
          unbiased competing cash quotes on your own terms.
        </p>
        <p>
          Questions, utility tariff corrections, or bug reports can be sent directly to{" "}
          <a href="mailto:hello@voltpayback.com" className="inline-flex min-h-[44px] items-center align-middle font-semibold text-[#b45309] underline underline-offset-4">
            hello@voltpayback.com
          </a>
          .
        </p>
      </div>
    </div>
  );
}
