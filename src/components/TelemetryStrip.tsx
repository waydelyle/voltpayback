import { FEED_METADATA } from "@/lib/energy/benchmarks";

/** Slim obsidian masthead strip that surfaces the live federal feed readings site-wide. */
export function TelemetryStrip() {
  const { electricity, propane, natGas } = FEED_METADATA;

  return (
    <div role="region" aria-label="Energy data reference" className="no-print bg-[#14181f] text-[#cbd2dc]">
      <div className="mx-auto flex h-8 max-w-6xl items-center justify-between gap-4 overflow-hidden whitespace-nowrap px-4 font-mono text-[10.5px] uppercase tracking-[0.1em] sm:px-6">
        <div className="flex min-w-0 items-center gap-3 sm:gap-4">
          <span className="inline-flex shrink-0 items-center gap-1.5 text-[#f59e0b]">
            <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#10b981]" />
            EIA <span className="hidden sm:inline">Live Feeds</span>
          </span>
          <span className="shrink-0">
            <span className="text-[#8f98a6]">Elec</span>{" "}
            <span className="font-mono-num text-white">{electricity.usAverageCentsKwh}¢</span>
            <span className="hidden text-[#8f98a6] md:inline"> /kWh · {electricity.periodLabel}</span>
          </span>
          <span aria-hidden="true" className="text-[#3a4250]">│</span>
          <span className="shrink-0">
            <span className="text-[#8f98a6]">LPG</span>{" "}
            <span className="font-mono-num text-white">${propane.usAverageUsdGal.toFixed(2)}</span>
            <span className="hidden text-[#8f98a6] md:inline"> /gal · {propane.reportDateLabel}</span>
          </span>
          <span aria-hidden="true" className="text-[#3a4250]">│</span>
          <span className="shrink-0">
            <span className="text-[#8f98a6]">Gas</span>{" "}
            <span className="font-mono-num text-white">${natGas.usAverageUsdTherm.toFixed(2)}</span>
            <span className="hidden text-[#8f98a6] md:inline"> /therm · {natGas.periodLabel}</span>
          </span>
        </div>
        <span className="hidden shrink-0 text-[#8f98a6] lg:inline">
          §25D credit <span className="text-[#fca5a5]">expired 12/31/2025</span>
        </span>
      </div>
    </div>
  );
}
