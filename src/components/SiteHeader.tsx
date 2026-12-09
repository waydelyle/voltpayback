"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";
import { useState } from "react";

const NAV_LINKS = [
  { href: "/", label: "Solar Payback" },
  { href: "/solar-panel-tilt-angle-calculator", label: "Tilt Angle" },
  { href: "/battery-backup-calculator", label: "Battery Backup" },
  { href: "/battery-runtime-calculator", label: "Battery Runtime" },
  { href: "/propane-price-calculator", label: "Propane" },
  { href: "/ev-charger-cost-calculator", label: "EV Charger" },
  { href: "/heat-pump-vs-gas-calculator", label: "Heat Pump" },
  { href: "/methodology", label: "Methodology" },
] as const;

export function BrandMark({ className = "h-7 w-7" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <rect x="1.5" y="1.5" width="29" height="29" rx="6" fill="#14181F" stroke="#D97706" strokeWidth="1.5" />
      <path
        d="M7 22H25"
        stroke="#47505E"
        strokeWidth="1.25"
        strokeLinecap="round"
        strokeDasharray="2 2"
      />
      <path
        d="M7 22C10.5 22 12.2 18.5 14.8 14.5C16.8 11.4 19.6 9.5 25 8.5"
        stroke="#F59E0B"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <circle cx="15.3" cy="14" r="2.6" fill="#10B981" stroke="#14181F" strokeWidth="1.2" />
    </svg>
  );
}

export function SiteHeader() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  return (
    <header className="no-print sticky top-0 z-40 border-b border-[#dfd9cc] bg-[#f7f5f0]/92 backdrop-blur-md supports-[backdrop-filter]:bg-[#f7f5f0]/80">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link
          href="/"
          prefetch={false}
          aria-label="VoltPayback — Solar Payback Studio home"
          className="inline-flex min-h-[44px] shrink-0 items-center gap-2.5 text-[#14181f]"
        >
          <BrandMark className="h-8 w-8" />
          <span className="leading-none">
            <span className="block font-display text-[19px] font-bold tracking-[-0.02em]">VoltPayback</span>
            <span className="mt-1 hidden font-mono text-[9.5px] uppercase tracking-[0.18em] text-[#646e7d] sm:block">
              Home Energy Telemetry
            </span>
          </span>
        </Link>

        <nav aria-label="Primary" className="hidden h-full items-stretch lg:flex">
          {NAV_LINKS.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                prefetch={false}
                aria-current={active ? "page" : undefined}
                className={`relative inline-flex min-h-[44px] items-center whitespace-nowrap px-1.5 text-[12.5px] font-medium tracking-[-0.005em] transition-colors after:absolute after:inset-x-1.5 after:-bottom-px xl:px-2.5 xl:text-[13px] xl:after:inset-x-2.5 after:h-[2px] after:origin-left after:transition-transform after:duration-200 ${
                  active
                    ? "text-[#14181f] after:scale-x-100 after:bg-[#d97706]"
                    : "text-[#47505e] after:scale-x-0 after:bg-[#14181f] hover:text-[#14181f] hover:after:scale-x-100"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-controls="vp-mobile-nav"
          aria-label="Toggle navigation menu"
          className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-[#dfd9cc] bg-white text-[#14181f] shadow-[0_1px_0_rgba(20,24,31,0.04)] transition-colors hover:border-[#c7beab] lg:hidden"
        >
          {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {open && (
        <nav
          id="vp-mobile-nav"
          aria-label="Mobile"
          className="border-t border-[#dfd9cc] bg-white px-4 pb-4 pt-2 shadow-[0_18px_30px_-22px_rgba(20,24,31,0.45)] lg:hidden"
        >
          <ol className="mx-auto flex max-w-6xl flex-col divide-y divide-[#efece4]">
            {NAV_LINKS.map((item, idx) => {
              const active = pathname === item.href;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    prefetch={false}
                    onClick={() => setOpen(false)}
                    aria-current={active ? "page" : undefined}
                    className={`flex min-h-[48px] items-center gap-3 px-1 text-[15px] font-medium ${
                      active ? "text-[#14181f]" : "text-[#3e4652]"
                    }`}
                  >
                    <span
                      className={`font-mono text-[11px] tabular-nums ${active ? "text-[#b45309]" : "text-[#646e7d]"}`}
                    >
                      {String(idx + 1).padStart(2, "0")}
                    </span>
                    <span className="flex-1">{item.label}</span>
                    {active && <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#d97706]" />}
                  </Link>
                </li>
              );
            })}
          </ol>
        </nav>
      )}
    </header>
  );
}
