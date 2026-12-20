import type { ReactNode } from "react";

export interface MastheadSpec {
  label: string;
  value: ReactNode;
  tone?: "ink" | "emerald" | "amber" | "coral";
}

const TONE_CLASS: Record<NonNullable<MastheadSpec["tone"]>, string> = {
  ink: "text-[#14181f]",
  emerald: "text-[#0f766e]",
  amber: "text-[#b45309]",
  coral: "text-[#b91c1c]",
};

interface Props {
  /** Folio marker, e.g. "Studio 02" */
  folio: string;
  /** Short section name shown beside the folio */
  section: string;
  /** Right-aligned provenance line (hidden on the narrowest screens) */
  kicker?: ReactNode;
  title: ReactNode;
  deck: ReactNode;
  specs?: MastheadSpec[];
  /** Optional row of primary actions shown directly under the deck */
  actions?: ReactNode;
  accent?: "amber" | "emerald";
  noPrint?: boolean;
  /** Narrow article-style column (methodology) */
  compact?: boolean;
}

/** Editorial masthead / drawing title block shared by every studio route. Owns the page <h1>. */
export function PageMasthead({
  folio,
  section,
  kicker,
  title,
  deck,
  specs = [],
  actions,
  accent = "amber",
  noPrint = false,
  compact = false,
}: Props) {
  return (
    <section className={`vp-blueprint mb-8 sm:mb-10 ${noPrint ? "no-print" : ""}`}>
      <div className="vp-eyebrow flex items-center justify-between gap-4 text-[#646e7d]">
        <span className="flex min-w-0 items-center gap-2.5">
          <span className="shrink-0 rounded-[3px] bg-[#14181f] px-2 py-1 text-[10px] text-[#f59e0b]">{folio}</span>
          <span className={`truncate ${accent === "emerald" ? "text-[#0f766e]" : "text-[#b45309]"}`}>
            {section}
          </span>
        </span>
        {kicker ? <span className="hidden shrink-0 text-right font-medium md:inline">{kicker}</span> : null}
      </div>

      <div className={`mt-5 grid items-end gap-6 ${compact ? "" : "lg:grid-cols-12 lg:gap-10"}`}>
        <div className={compact ? "" : "lg:col-span-8"}>
          <h1 className="font-display text-[1.8rem] font-bold leading-[1.1] tracking-[-0.03em] text-[#14181f] sm:text-[2.5rem] sm:leading-[1.06] lg:text-[2.9rem]">
            {title}
          </h1>
          <p className="mt-4 max-w-2xl text-base leading-relaxed text-[#47505e] sm:text-[17px]">{deck}</p>
          {actions ? <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-2">{actions}</div> : null}
        </div>

        {specs.length > 0 && (
          <dl
            className={`grid gap-x-6 border-t border-[#14181f] pt-1 text-xs ${
              compact
                ? "grid-cols-2 sm:grid-cols-4"
                : "grid-cols-2 lg:col-span-4 lg:grid-cols-1 lg:border-l lg:border-t-0 lg:border-[#dfd9cc] lg:pl-6 lg:pt-0"
            }`}
          >
            {specs.map((spec) => (
              <div
                key={spec.label}
                className={`border-b border-[#dfd9cc] py-2.5 ${
                  compact ? "" : "lg:flex lg:items-baseline lg:justify-between lg:gap-4 lg:last:border-b-0"
                }`}
              >
                <dt className="font-mono text-[10px] uppercase tracking-[0.1em] text-[#646e7d]">{spec.label}</dt>
                <dd
                  className={`mt-0.5 font-mono-num text-[13px] font-semibold ${
                    compact ? "" : "lg:mt-0 lg:text-right"
                  } ${TONE_CLASS[spec.tone ?? "ink"]}`}
                >
                  {spec.value}
                </dd>
              </div>
            ))}
          </dl>
        )}
      </div>

      <hr className="vp-rule-double mt-7" />
    </section>
  );
}
