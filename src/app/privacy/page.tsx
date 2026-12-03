import { JsonLd } from "@/components/JsonLd";
import { buildConnectedGraph, buildPageMetadata } from "@/lib/seo";

const TITLE = "Privacy Policy & AI Quote Processing Notice";
const DESC =
  "Read VoltPayback's privacy policy, including transient processing of uploaded solar quotes and utility bills, zero data brokerage, and analytics.";

export const metadata = buildPageMetadata({
  title: TITLE,
  description: DESC,
  path: "/privacy",
});

export default function PrivacyPage() {
  const graph = buildConnectedGraph({
    path: "/privacy",
    pageTitle: TITLE,
    pageDescription: DESC,
    breadcrumbs: [
      { name: "Home", path: "/" },
      { name: "Privacy Policy", path: "/privacy" },
    ],
  });

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <JsonLd data={graph} />
      <h1 className="font-display text-3xl font-bold tracking-tight text-[#14181f]">
        Privacy Policy &amp; AI Processing Disclosure
      </h1>
      <div className="mt-6 space-y-5 vp-card p-6 text-sm leading-relaxed text-[#3e4652]">
        <section>
          <h2 className="font-display text-lg font-bold text-[#14181f]">
            1. Client-Side Calculators
          </h2>
          <p className="mt-1.5">
            All numeric calculator inputs (utility bill, system size, battery sizing, tank gallons,
            mileage, home square footage) are computed directly in your browser. When you select a
            state or pass results between the Solar Payback and Battery Backup studios, VoltPayback
            saves a compact local profile (<code>vp_job_v1</code>) in this browser&apos;s{" "}
            <code>localStorage</code> so your state rates and Solar + Storage audit sheet stay in
            sync. That saved profile never leaves your device, is never transmitted to our servers,
            and can be cleared at any time using the reset button in any calculator or by clearing
            site data in your browser. Cross-tool links pass inputs via the URL fragment
            (<code>#...</code>), which is not sent to servers or analytics; if you click Share URL,
            your numeric parameters are encoded into the shareable link query string.
          </p>
        </section>

        <section>
          <h2 className="font-display text-lg font-bold text-[#14181f]">
            2. Transient Processing of AI Solar Quotes &amp; Utility Bills
          </h2>
          <p className="mt-1.5">
            When you voluntarily paste a solar installer quote or upload an image of a solar
            proposal or electric utility bill to the AI Solar Quote Auditor, that content is
            transmitted over HTTPS solely to extract pricing, kW capacity, financing terms, and kWh
            estimates via automated third-party AI processing. VoltPayback does{" "}
            <strong>not</strong> persist, log, sell, or train models on your uploaded proposals or
            utility bills; request payloads are discarded immediately after returning your audit
            result. We still recommend redacting personal account numbers or street addresses before
            uploading screenshots.
          </p>
        </section>

        <section>
          <h2 className="font-display text-lg font-bold text-[#14181f]">
            3. Local Installer Search
          </h2>
          <p className="mt-1.5">
            City, ZIP, state, and optional project summary queries submitted to the Local Installer
            Finder may query public web search infrastructure to find local providers, and automated
            third-party AI processing filters directories and ranks direct local provider websites. Search candidates are cached in memory by city/trade for up to
            6 hours without personal identifiers.
          </p>
        </section>

        <section>
          <h2 className="font-display text-lg font-bold text-[#14181f]">
            4. Privacy-First Analytics
          </h2>
          <p className="mt-1.5">
            VoltPayback uses Vercel Web Analytics to measure aggregate, cookie-free page traffic. We
            do not run third-party advertising trackers or sell visitor data. For privacy requests,
            email{" "}
            <a href="mailto:hello@voltpayback.com" className="inline-flex min-h-[44px] items-center align-middle font-semibold text-[#b45309] underline underline-offset-4">
              hello@voltpayback.com
            </a>
            .
          </p>
        </section>
      </div>
    </div>
  );
}
