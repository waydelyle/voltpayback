import { ExternalLink } from "lucide-react";

const SOURCES = [
  {
    label: "U.S. EIA Table 5.6.A Electricity Rates",
    href: "https://www.eia.gov/electricity/monthly/epm_table_grapher.php?t=epmt_5_6_a",
  },
  {
    label: "U.S. EIA Weekly Propane Survey (SHOPP)",
    href: "https://www.eia.gov/dnav/pet/pet_pri_wfr_a_EPLLPA_PRS_dpgal_w.htm",
  },
  {
    label: "NREL PVWatts Solar Resource Model",
    href: "https://pvwatts.nrel.gov/",
  },
  {
    label: "IRS Residential Clean Energy Guidance (FS-2025-05)",
    href: "https://www.irs.gov/credits-deductions/residential-clean-energy-credit",
  },
  {
    label: "U.S. DOE Heat Pump & EV Efficiency Guide",
    href: "https://www.energy.gov/energysaver/heat-pump-systems",
  },
];

export function PrimarySourcesBar() {
  return (
    <section className="no-print mt-10 rounded-xl border border-[#dfd9cc] bg-[#efece4]/60 p-5">
      <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[#646e7d]">
        Authoritative Federal &amp; Engineering Data Sources
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {SOURCES.map((s) => (
          <a
            key={s.href}
            href={s.href}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#dfd9cc] bg-white px-3 py-2 text-xs font-medium text-[#14181f] hover:border-[#d97706] hover:text-[#b45309]"
          >
            <span>{s.label}</span>
            <ExternalLink className="h-3.5 w-3.5 shrink-0 text-[#646e7d]" />
          </a>
        ))}
      </div>
    </section>
  );
}
