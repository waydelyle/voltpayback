export interface FaqItem {
  question: string;
  answer: string;
}

export function FaqSection({ title = "Technical Reference & FAQ", items }: { title?: string; items: FaqItem[] }) {
  return (
    <section className="no-print mt-14 sm:mt-16">
      <div className="flex items-end justify-between gap-4 border-b-2 border-[#14181f] pb-3">
        <h2 className="font-display text-xl font-bold tracking-[-0.02em] text-[#14181f] sm:text-2xl">{title}</h2>
        <span className="vp-eyebrow hidden shrink-0 text-[#646e7d] sm:inline">
          {String(items.length).padStart(2, "0")} entries
        </span>
      </div>
      <div className="divide-y divide-[#dfd9cc] border-b border-[#dfd9cc]">
        {items.map((item, idx) => (
          <details key={item.question} className="group">
            <summary className="flex min-h-[56px] cursor-pointer list-none items-center gap-3 py-3 text-[15px] font-semibold leading-snug text-[#14181f] transition-colors hover:text-[#b45309] sm:gap-5 sm:text-base">
              <span className="w-7 shrink-0 font-mono text-[11px] font-medium tabular-nums text-[#b45309] sm:w-9">
                Q{String(idx + 1).padStart(2, "0")}
              </span>
              <span className="flex-1">{item.question}</span>
              <span
                aria-hidden="true"
                className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#dfd9cc] bg-white text-[#14181f] transition-[transform,background-color,color,border-color] duration-200 group-open:rotate-45 group-open:border-[#14181f] group-open:bg-[#14181f] group-open:text-[#f59e0b]"
              >
                <span className="absolute h-[1.5px] w-3 bg-current" />
                <span className="absolute h-3 w-[1.5px] bg-current" />
              </span>
            </summary>
            <p className="max-w-3xl pb-5 pl-10 pr-2 text-sm leading-relaxed text-[#47505e] sm:pl-14 sm:pr-12 sm:text-[15px]">
              {item.answer}
            </p>
          </details>
        ))}
      </div>
    </section>
  );
}
