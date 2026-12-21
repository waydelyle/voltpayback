/**
 * Pure, DOM-free text + bar layout primitives shared by the calculator SVG charts.
 *
 * Every chart builds its text as a flat `SvgLabel[]`, so containment and overlap can be asserted
 * in Vitest with the same boxes the browser paints. Presentation only — nothing here feeds a
 * calculator formula.
 */

export const CHART_INK = "#14181F";
export const CHART_MUTED = "#646E7D";
export const CHART_GRID = "#E6E1D5";
export const CHART_TRACK = "#EFECE4";
export const CHART_EMERALD = "#0F766E";
export const CHART_AMBER = "#D97706";
export const CHART_AMBER_DEEP = "#B45309";
export const CHART_CORAL = "#B91C1C";
export const CHART_SLATE = "#47505E";
export const CHART_STEEL = "#8F98A6";

/**
 * Advance width of one monospace glyph in em. JetBrains Mono (and the ui-monospace fallbacks) advance
 * 0.60em; 0.62 leaves a small safety margin so estimated boxes are never narrower than painted text.
 */
export const MONO_CHAR_EM = 0.62;

export type TextAnchor = "start" | "middle" | "end";

export interface SvgLabel {
  id: string;
  text: string;
  x: number;
  /** Text baseline. */
  y: number;
  anchor: TextAnchor;
  fontSize: number;
  fill: string;
  weight?: number;
  letterSpacingEm?: number;
  /** Paint a white halo behind the glyphs so the label stays legible over lines and fills. */
  halo?: boolean;
}

export interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export function finiteOr(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback;
}

/** Non-finite and negative inputs collapse to 0 so a bad prop can never produce NaN geometry. */
export function nonNegative(value: number): number {
  return Number.isFinite(value) && value > 0 ? value : 0;
}

export function clampNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function estimateTextWidth(text: string, fontSize: number, letterSpacingEm = 0): number {
  return Array.from(text).length * fontSize * (MONO_CHAR_EM + letterSpacingEm);
}

export function labelBox(label: SvgLabel): Box {
  const width = estimateTextWidth(label.text, label.fontSize, label.letterSpacingEm ?? 0);
  const left = label.anchor === "start" ? label.x : label.anchor === "middle" ? label.x - width / 2 : label.x - width;
  return {
    left,
    right: left + width,
    top: label.y - label.fontSize * 0.82,
    bottom: label.y + label.fontSize * 0.26,
  };
}

/**
 * The label's full font line box (ascent + descent, not just the ink). Browsers report this from
 * `getBBox()`, so use it when keeping text clear of a non-text mark such as a pointer or marker ring.
 */
export function labelLineBox(label: SvgLabel): Box {
  const box = labelBox(label);
  return { ...box, top: label.y - label.fontSize * 1.05, bottom: label.y + label.fontSize * 0.35 };
}

/** A non-text mark (marker ring, pointer, limit tick) that no label may touch. */
export interface Obstacle extends Box {
  id: string;
}

export function boxesOverlap(a: Box, b: Box, gap = 0): boolean {
  return a.left < b.right + gap && b.left < a.right + gap && a.top < b.bottom + gap && b.top < a.bottom + gap;
}

/** Shift an anchor x just far enough that the label's box stays inside [min, max]. */
export function clampAnchorX(
  x: number,
  text: string,
  fontSize: number,
  anchor: TextAnchor,
  min: number,
  max: number,
  letterSpacingEm = 0,
): number {
  const width = estimateTextWidth(text, fontSize, letterSpacingEm);
  const leftOffset = anchor === "start" ? 0 : anchor === "middle" ? -width / 2 : -width;
  const lo = min - leftOffset;
  const hi = max - width - leftOffset;
  if (hi < lo) return lo;
  return clampNumber(x, lo, hi);
}

/** Round a raw axis interval up to a 1 / 2 / 2.5 / 5 × 10ⁿ "drafting" step. */
export function niceStep(rawStep: number): number {
  const safe = Number.isFinite(rawStep) && rawStep > 0 ? rawStep : 1;
  const mag = 10 ** Math.floor(Math.log10(safe));
  const norm = safe / mag;
  const step = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10;
  return step * mag;
}

function trimZeros(fixed: string): string {
  return fixed.includes(".") ? fixed.replace(/0+$/, "").replace(/\.$/, "") : fixed;
}

/** Axis tick money label: at most 6 glyphs for any 1 / 2 / 2.5 / 5 × 10ⁿ multiple ("$12.5k", "$1.25M"). */
export function fmtUsdAxis(value: number): string {
  const v = finiteOr(value, 0);
  const abs = Math.abs(v);
  const sign = v < 0 ? "−" : "";
  if (abs >= 1e9) return `${sign}$${trimZeros((abs / 1e9).toFixed(2))}B`;
  if (abs >= 1e6) return `${sign}$${trimZeros((abs / 1e6).toFixed(2))}M`;
  if (abs >= 1e3) return `${sign}$${trimZeros((abs / 1e3).toFixed(2))}k`;
  return `${sign}$${trimZeros(abs.toFixed(1))}`;
}

/** Compact money for direct labels — three significant figures, at most 6 glyphs when positive. */
export function fmtUsdCompact(value: number): string {
  const v = finiteOr(value, 0);
  const abs = Math.abs(v);
  const sign = v < 0 ? "−" : "";
  const scaled = (n: number, suffix: string) => {
    // Thresholds sit half a display unit low so 99.96 prints "100", never the 7-glyph "100.0".
    const digits = n >= 99.95 ? 0 : n >= 9.995 ? 1 : 2;
    return `${sign}$${n.toFixed(digits)}${suffix}`;
  };
  if (abs >= 999.5e6) return scaled(abs / 1e9, "B");
  if (abs >= 999.5e3) return scaled(abs / 1e6, "M");
  if (abs >= 999.5) return scaled(abs / 1e3, "k");
  return `${sign}$${Math.round(abs)}`;
}

export function fmtUsdFull(value: number): string {
  const v = Math.round(finiteOr(value, 0));
  return `${v < 0 ? "−" : ""}$${Math.abs(v).toLocaleString("en-US")}`;
}

/** Same half-up rounding the calculator engines use (`Math.round(v × 10ⁿ) / 10ⁿ`). */
export function roundTo(value: number, decimals = 1): number {
  const f = 10 ** decimals;
  return Math.round(finiteOr(value, 0) * f) / f;
}

/* ------------------------------------------------------------------------------------------------
 * Horizontal bar rows: [row label] [bar segments] [value label]
 * The value column is reserved up front from the widest value label, so a label can never run off
 * the right edge no matter which row holds the longest bar.
 * ---------------------------------------------------------------------------------------------- */

export interface BarSegmentSpec {
  value: number;
  fill: string;
  opacity?: number;
}

export interface BarRowSpec {
  id: string;
  label: string;
  segments: BarSegmentSpec[];
  valueLabel: string;
  valueFill?: string;
}

export interface BarGroupSpec {
  id: string;
  header: string;
  rows: BarRowSpec[];
  /** Value that maps to a full-width bar. Defaults to the largest row total in the group. */
  scaleMax?: number;
}

export interface BarLayoutOptions {
  width: number;
  top: number;
  padLeft: number;
  padRight: number;
  fontSize: number;
  headerFontSize: number;
  headerHeight: number;
  rowHeight: number;
  barHeight: number;
  groupGap: number;
  labelGap?: number;
  valueGap?: number;
  minBarWidth?: number;
  /**
   * `bar-end` (default) prints each value right after its bar. `column` right-aligns every value in the
   * reserved column instead — use it when something (a limit line) is drawn across the bar lane.
   */
  valueAlign?: "bar-end" | "column";
}

export interface BarRect {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fill: string;
  opacity: number;
}

export interface BarRowGeometry {
  id: string;
  groupId: string;
  top: number;
  centerY: number;
  barX: number;
  barEndX: number;
}

export interface BarGroupGeometry {
  id: string;
  top: number;
  rowsTop: number;
  rowsBottom: number;
  scaleMax: number;
}

export interface BarLayout {
  rects: BarRect[];
  labels: SvgLabel[];
  rows: BarRowGeometry[];
  groups: BarGroupGeometry[];
  barX: number;
  barMaxWidth: number;
  bottom: number;
}

export const BAR_HEADER_LETTER_SPACING_EM = 0.06;

export function layoutBarGroups(groups: BarGroupSpec[], opts: BarLayoutOptions): BarLayout {
  const labelGap = opts.labelGap ?? 8;
  const valueGap = opts.valueGap ?? 6;
  const minBarWidth = opts.minBarWidth ?? 2;
  const allRows = groups.flatMap((g) => g.rows);
  const labelColWidth = Math.max(0, ...allRows.map((r) => estimateTextWidth(r.label, opts.fontSize)));
  const valueColWidth = Math.max(0, ...allRows.map((r) => estimateTextWidth(r.valueLabel, opts.fontSize)));
  const barX = opts.padLeft + labelColWidth + labelGap;
  const barMaxWidth = Math.max(24, opts.width - opts.padRight - valueColWidth - valueGap - barX);

  const rects: BarRect[] = [];
  const labels: SvgLabel[] = [];
  const rows: BarRowGeometry[] = [];
  const groupGeoms: BarGroupGeometry[] = [];
  let cursor = opts.top;

  groups.forEach((group, groupIndex) => {
    if (groupIndex > 0) cursor += opts.groupGap;
    const groupTop = cursor;
    labels.push({
      id: `${group.id}-header`,
      text: group.header,
      x: opts.padLeft,
      y: cursor + opts.headerFontSize,
      anchor: "start",
      fontSize: opts.headerFontSize,
      fill: CHART_MUTED,
      weight: 600,
      letterSpacingEm: BAR_HEADER_LETTER_SPACING_EM,
    });
    cursor += opts.headerHeight;
    const rowsTop = cursor;

    const totals = group.rows.map((r) => r.segments.reduce((sum, s) => sum + nonNegative(s.value), 0));
    const explicitMax = group.scaleMax;
    const scaleMax =
      explicitMax !== undefined && Number.isFinite(explicitMax) && explicitMax > 0
        ? explicitMax
        : Math.max(0, ...totals);

    group.rows.forEach((row, rowIndex) => {
      const top = cursor;
      const centerY = top + opts.rowHeight / 2;
      const total = totals[rowIndex];
      const rawWidth = scaleMax > 0 ? (total / scaleMax) * barMaxWidth : 0;
      const barWidth = total > 0 ? clampNumber(rawWidth, minBarWidth, barMaxWidth) : 0;
      let segX = barX;
      row.segments.forEach((segment, segIndex) => {
        const value = nonNegative(segment.value);
        if (value <= 0 || total <= 0) return;
        const segWidth = (value / total) * barWidth;
        rects.push({
          id: `${row.id}-seg-${segIndex}`,
          x: segX,
          y: centerY - opts.barHeight / 2,
          width: segWidth,
          height: opts.barHeight,
          fill: segment.fill,
          opacity: segment.opacity ?? 1,
        });
        segX += segWidth;
      });
      labels.push({
        id: `${row.id}-label`,
        text: row.label,
        x: opts.padLeft,
        y: centerY + opts.fontSize * 0.36,
        anchor: "start",
        fontSize: opts.fontSize,
        fill: CHART_INK,
        weight: 600,
      });
      labels.push({
        id: `${row.id}-value`,
        text: row.valueLabel,
        x: opts.valueAlign === "column" ? opts.width - opts.padRight : barX + barWidth + valueGap,
        y: centerY + opts.fontSize * 0.36,
        anchor: opts.valueAlign === "column" ? "end" : "start",
        fontSize: opts.fontSize,
        fill: row.valueFill ?? CHART_INK,
        weight: 700,
      });
      rows.push({ id: row.id, groupId: group.id, top, centerY, barX, barEndX: barX + barWidth });
      cursor += opts.rowHeight;
    });

    groupGeoms.push({ id: group.id, top: groupTop, rowsTop, rowsBottom: cursor, scaleMax });
  });

  return { rects, labels, rows, groups: groupGeoms, barX, barMaxWidth, bottom: cursor };
}
