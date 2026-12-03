import { Mail } from "lucide-react";
import { JsonLd } from "@/components/JsonLd";
import { buildConnectedGraph, buildPageMetadata } from "@/lib/seo";

const TITLE = "Contact VoltPayback — Data & Tariff Updates";
const DESC =
  "Contact VoltPayback at hello@voltpayback.com to report state utility tariff changes, incentive updates, or technical feedback on our calculators.";

export const metadata = buildPageMetadata({
  title: TITLE,
  description: DESC,
  path: "/contact",
});

export default function ContactPage() {
  const graph = buildConnectedGraph({
    path: "/contact",
    pageTitle: TITLE,
    pageDescription: DESC,
    breadcrumbs: [
      { name: "Home", path: "/" },
      { name: "Contact", path: "/contact" },
    ],
  });

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <JsonLd data={graph} />
      <h1 className="font-display text-3xl font-bold tracking-tight text-[#14181f]">
        Contact VoltPayback
      </h1>
      <div className="mt-6 rounded-xl border border-[#dfd9cc] bg-white p-6">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-[#14181f] text-[#f59e0b]">
            <Mail className="h-5 w-5" />
          </div>
          <div>
            <h2 className="font-display text-lg font-bold text-[#14181f]">Direct Editorial &amp; Data Desk</h2>
            <p className="mt-1 text-sm text-[#47505e]">
              Spot a state net-metering tariff update, local utility rebate change, or calculation
              question? Email us directly:
            </p>
            <a
              href="mailto:hello@voltpayback.com"
              className="mt-3 inline-flex min-h-[44px] items-center rounded-lg bg-[#14181f] px-4 py-2 font-mono text-sm font-semibold text-[#f59e0b] hover:bg-[#272f3d]"
            >
              hello@voltpayback.com
            </a>
          </div>
        </div>
        <p className="mt-5 border-t border-[#efece4] pt-4 text-xs text-[#646e7d]">
          Please note: VoltPayback does not sell solar equipment, broker contractor leads, or offer
          paid link placements.
        </p>
      </div>
    </div>
  );
}
