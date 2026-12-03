import type { CSSProperties } from "react";

/**
 * Inline custom properties that paint the elapsed portion of a styled range slider
 * (see `input[type="range"]` in globals.css). Presentation only — never feeds a calculation.
 */
export function rangeStyle(value: number, min: number, max: number, accent?: string): CSSProperties {
  const span = max - min;
  const pct = span > 0 ? Math.min(100, Math.max(0, ((value - min) / span) * 100)) : 0;
  return {
    "--vp-fill": `${pct.toFixed(2)}%`,
    ...(accent ? { "--vp-range-accent": accent } : {}),
  } as CSSProperties;
}
