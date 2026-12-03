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
    <section className="no-print mt-12">
      <div className="vp-eyebrow flex items-center gap-3 text-[#646e7d]">
        <span className="shrink-0">Primary federal &amp; engineering sources</span>
        <span aria-hidden="true" className="h-px flex-1 bg-[#dfd9cc]" />
      </div>
      <ol className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {SOURCES.map((s, idx) => (
          <li key={s.href}>
            <a
              href={s.href}
              target="_blank"
              rel="noopener noreferrer"
              className="vp-card group flex min-h-[52px] items-center gap-3 px-3.5 py-2.5 text-[13px] font-medium leading-snug text-[#14181f]"
            >
              <span className="font-mono text-[11px] tabular-nums text-[#b45309]">
                {String(idx + 1).padStart(2, "0")}
              </span>
              <span className="flex-1">{s.label}</span>
              <ExternalLink className="h-3.5 w-3.5 shrink-0 text-[#8f98a6] transition-colors group-hover:text-[#b45309]" />
            </a>
          </li>
        ))}
      </ol>
    </section>
  );
}
