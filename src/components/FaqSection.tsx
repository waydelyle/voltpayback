export interface FaqItem {
  question: string;
  answer: string;
}

export function FaqSection({ title = "Technical Reference & FAQ", items }: { title?: string; items: FaqItem[] }) {
  return (
    <section className="no-print mt-12 rounded-xl border border-[#dfd9cc] bg-white p-6 sm:p-8">
      <h2 className="font-display text-xl font-bold tracking-tight text-[#14181f]">{title}</h2>
      <div className="mt-5 divide-y divide-[#efece4]">
        {items.map((item) => (
          <details key={item.question} className="group py-4">
            <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-4 font-semibold text-[#14181f]">
              <span>{item.question}</span>
              <span className="font-mono text-lg text-[#b45309] transition-transform group-open:rotate-45">
                +
              </span>
            </summary>
            <p className="mt-2 pr-6 text-sm leading-relaxed text-[#47505e]">{item.answer}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
