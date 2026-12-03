import { JsonLd } from "@/components/JsonLd";
import { buildConnectedGraph, buildPageMetadata } from "@/lib/seo";

const TITLE = "Terms of Use & Energy Modeling Disclaimer";
const DESC =
  "Review VoltPayback's terms of use and informational modeling disclaimer for utility net-metering tariffs, NEC permits, and federal/state tax rules.";

export const metadata = buildPageMetadata({
  title: TITLE,
  description: DESC,
  path: "/terms",
});

export default function TermsPage() {
  const graph = buildConnectedGraph({
    path: "/terms",
    pageTitle: TITLE,
    pageDescription: DESC,
    breadcrumbs: [
      { name: "Home", path: "/" },
      { name: "Terms of Use", path: "/terms" },
    ],
  });

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <JsonLd data={graph} />
      <h1 className="font-display text-3xl font-bold tracking-tight text-[#14181f]">
        Terms of Use &amp; Informational Energy Modeling Disclaimer
      </h1>
      <div className="mt-6 space-y-5 rounded-xl border border-[#dfd9cc] bg-white p-6 text-sm leading-relaxed text-[#3e4652]">
        <section>
          <h2 className="font-display text-lg font-bold text-[#14181f]">
            1. Informational Estimates Only
          </h2>
          <p className="mt-1.5">
            VoltPayback provides educational energy, financial, and engineering models based on
            state-level U.S. EIA averages, NREL PVWatts baselines, and user-entered assumptions.
            Actual solar generation, electricity bills, propane burn rates, battery backup duration,
            and heat-pump operating costs vary by roof shading, microclimate, utility rate schedule,
            home envelope, and equipment selection.
          </p>
        </section>

        <section>
          <h2 className="font-display text-lg font-bold text-[#14181f]">
            2. Verify Tariffs, Permits &amp; Tax Credit Rules
          </h2>
          <p className="mt-1.5">
            Nothing on VoltPayback constitutes tax, legal, financial, or licensed electrical/HVAC
            engineering advice. Always confirm current utility net-metering or net-billing tariffs,
            interconnection fees, NEC electrical load calculations, NFPA 58 propane clearances, and
            federal/state tax credit or rebate eligibility (including IRS guidance under P.L.
            119-21) with your local utility, licensed contractor, and qualified CPA before signing
            any contract.
          </p>
        </section>

        <section>
          <h2 className="font-display text-lg font-bold text-[#14181f]">
            3. Third-Party Links &amp; Acceptable Use
          </h2>
          <p className="mt-1.5">
            Local installer search results link to external third-party websites over which
            VoltPayback has no control. Automated scraping, abuse of API endpoints, or attempts to
            bypass rate limits are prohibited.
          </p>
        </section>
      </div>
    </div>
  );
}
