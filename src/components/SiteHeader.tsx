"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";
import { useState } from "react";

const NAV_LINKS = [
  { href: "/", label: "Solar Payback" },
  { href: "/battery-backup-calculator", label: "Battery Backup" },
  { href: "/propane-price-calculator", label: "Propane Prices" },
  { href: "/ev-charger-cost-calculator", label: "EV Charger" },
  { href: "/heat-pump-vs-gas-calculator", label: "Heat Pump vs Gas" },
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
    <header className="no-print sticky top-0 z-40 border-b border-[#dfd9cc] bg-[#f7f5f0]/95 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <Link
          href="/"
          className="inline-flex min-h-[44px] items-center gap-2.5 text-[#14181f] hover:opacity-90"
        >
          <BrandMark />
          <div className="leading-tight">
            <span className="font-display text-lg font-bold tracking-tight">VoltPayback</span>
            <span className="hidden sm:block text-[10px] font-mono uppercase tracking-[0.14em] text-[#646e7d]">
              Home Energy Telemetry
            </span>
          </div>
        </Link>

        <nav aria-label="Primary" className="hidden lg:flex items-center gap-1">
          {NAV_LINKS.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`min-h-[44px] inline-flex items-center rounded-md px-3 text-sm font-medium transition-colors ${
                  active
                    ? "bg-[#14181f] text-[#f7f5f0]"
                    : "text-[#3e4652] hover:bg-[#efece4] hover:text-[#14181f]"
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
          aria-label="Toggle navigation menu"
          className="lg:hidden inline-flex h-11 w-11 items-center justify-center rounded-md border border-[#dfd9cc] bg-white text-[#14181f]"
        >
          {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {open && (
        <nav
          aria-label="Mobile"
          className="lg:hidden border-t border-[#dfd9cc] bg-white px-4 py-3"
        >
          <div className="flex flex-col gap-1">
            {NAV_LINKS.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setOpen(false)}
                  className={`min-h-[44px] flex items-center rounded-md px-3 text-sm font-medium ${
                    active
                      ? "bg-[#14181f] text-white"
                      : "text-[#2c333d] hover:bg-[#f7f5f0]"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </div>
        </nav>
      )}
    </header>
  );
}
