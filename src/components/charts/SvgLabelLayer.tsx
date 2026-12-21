import type { SvgLabel } from "./svg-labels";

/** Paints a geometry helper's label list verbatim, so the tested boxes are the rendered boxes. */
export function SvgLabelLayer({ labels }: { labels: SvgLabel[] }) {
  return (
    <>
      {labels.map((label) => (
        <text
          key={label.id}
          data-label-id={label.id}
          x={label.x}
          y={label.y}
          textAnchor={label.anchor}
          fontSize={label.fontSize}
          fontWeight={label.weight ?? 400}
          fill={label.fill}
          letterSpacing={label.letterSpacingEm ? `${label.letterSpacingEm}em` : undefined}
          {...(label.halo ? { stroke: "#FFFFFF", strokeWidth: 3, paintOrder: "stroke" as const } : {})}
        >
          {label.text}
        </text>
      ))}
    </>
  );
}
