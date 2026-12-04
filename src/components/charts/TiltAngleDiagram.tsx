"use client";

const INK = "#14181F";
const MUTED = "#646E7D";
const GRID = "#DFD9CC";
const AMBER = "#D97706";
const AMBER_DEEP = "#B45309";
const EMERALD = "#0F766E";
const DEG = Math.PI / 180;

export interface TiltAngleDiagramProps {
  /** "South" north of the equator, "North" south of it. */
  equatorSide: "South" | "North";
  panelTiltDeg: number;
  /** Roof pitch overlay in degrees, or null for a ground mount. */
  roofPitchDeg: number | null;
  roofPitchLabel: string;
  summerNoonElevationDeg: number;
  equinoxNoonElevationDeg: number;
  winterNoonElevationDeg: number;
  /** Inside the tropics the midsummer noon sun sits on the poleward side of straight up. */
  summerSunPolewardOfZenith: boolean;
}

interface Layout {
  width: number;
  height: number;
  groundY: number;
  pivotX: number;
  panelLength: number;
  roofLength: number;
  sunRadius: number;
  fontSize: number;
  smallFont: number;
}

const REGULAR: Layout = {
  width: 520,
  height: 322,
  groundY: 276,
  pivotX: 215,
  panelLength: 150,
  roofLength: 174,
  sunRadius: 168,
  fontSize: 12.5,
  smallFont: 10,
};

const COMPACT: Layout = {
  width: 350,
  height: 276,
  groundY: 236,
  pivotX: 138,
  panelLength: 108,
  roofLength: 126,
  sunRadius: 122,
  fontSize: 11.5,
  smallFont: 9.5,
};

function fmt(value: number): string {
  return `${value.toFixed(1)}°`;
}

export interface TiltDiagramSun {
  id: "summer" | "equinox" | "winter";
  /** Angle up from the equator-side horizon; passes 90° when the sun is poleward of the zenith. */
  angleDeg: number;
  x: number;
  y: number;
  /** Centre x and first-baseline y of the two-line label, clamped inside the viewBox. */
  labelX: number;
  labelY: number;
}

export interface TiltDiagramGeometry {
  layout: Layout;
  tiltDeg: number;
  pivot: { x: number; y: number };
  top: { x: number; y: number };
  centre: { x: number; y: number };
  /** Distance from the panel centre to each sun; shrinks when a high sun would otherwise leave the frame. */
  sunRadius: number;
  glyphRadius: number;
  /** Half the width reserved for a sun label. */
  labelHalfWidth: number;
  suns: TiltDiagramSun[];
}

type TiltDiagramAngles = Pick<
  TiltAngleDiagramProps,
  | "panelTiltDeg"
  | "summerNoonElevationDeg"
  | "equinoxNoonElevationDeg"
  | "winterNoonElevationDeg"
  | "summerSunPolewardOfZenith"
>;

/**
 * Pure layout for the diagram. Every sun glyph and label is kept inside the viewBox for any
 * panel tilt from 0° to 90° and any noon-sun angle, including direct renders outside the calculator.
 */
export function computeTiltDiagramGeometry(input: TiltDiagramAngles, compact: boolean): TiltDiagramGeometry {
  const L = compact ? COMPACT : REGULAR;
  const tilt = Number.isFinite(input.panelTiltDeg) ? Math.min(90, Math.max(0, input.panelTiltDeg)) : 0;

  // The equator-facing horizon is on the left; the panel rises toward the pole on the right.
  const pivot = { x: L.pivotX, y: L.groundY };
  const along = (deg: number, length: number) => ({
    x: pivot.x + length * Math.cos(deg * DEG),
    y: pivot.y - length * Math.sin(deg * DEG),
  });
  const top = along(tilt, L.panelLength);
  const centre = along(tilt, L.panelLength / 2);

  const glyphRadius = compact ? 6.5 : 8;
  const halo = glyphRadius + 4;
  const labelLift = glyphRadius + (compact ? 20 : 24); // sun centre down to the caption baseline
  const labelHalfWidth = compact ? 24 : 30;
  const minLabelY = L.smallFont + 1; // caption cap height below the top edge

  const elevation = (deg: number) => (Number.isFinite(deg) ? Math.min(90, Math.max(0, deg)) : 0);
  const summer = elevation(input.summerNoonElevationDeg);
  const angles: Array<Pick<TiltDiagramSun, "id" | "angleDeg">> = [
    { id: "summer", angleDeg: input.summerSunPolewardOfZenith ? 180 - summer : summer },
    { id: "equinox", angleDeg: elevation(input.equinoxNoonElevationDeg) },
    { id: "winter", angleDeg: elevation(input.winterNoonElevationDeg) },
  ];

  // A steep panel lifts its centre; pull the suns in so the highest one and its label stay in frame.
  const highest = Math.max(0.01, ...angles.map((a) => Math.sin(a.angleDeg * DEG)));
  const sunRadius = Math.min(L.sunRadius, (centre.y - labelLift - minLabelY) / highest);

  const suns = angles.map((a): TiltDiagramSun => {
    const x = centre.x - sunRadius * Math.cos(a.angleDeg * DEG);
    const y = centre.y - sunRadius * Math.sin(a.angleDeg * DEG);
    return {
      ...a,
      x: Math.min(L.width - halo, Math.max(halo, x)),
      y: Math.max(halo, y),
      labelX: Math.min(L.width - labelHalfWidth - 2, Math.max(labelHalfWidth + 2, x)),
      labelY: Math.max(minLabelY, y - labelLift),
    };
  });

  return { layout: L, tiltDeg: tilt, pivot, top, centre, sunRadius, glyphRadius, labelHalfWidth, suns };
}

function DiagramSvg(props: TiltAngleDiagramProps & { compact: boolean }) {
  const geometry = computeTiltDiagramGeometry(props, props.compact);
  const { layout: L, tiltDeg: tilt, pivot, top, centre, sunRadius, glyphRadius: glyph } = geometry;
  const poleSide = props.equatorSide === "South" ? "North" : "South";

  const along = (deg: number, length: number) => ({
    x: pivot.x + length * Math.cos(deg * DEG),
    y: pivot.y - length * Math.sin(deg * DEG),
  });
  const sunAt = (angleDeg: number, radius = sunRadius) => ({
    x: centre.x - radius * Math.cos(angleDeg * DEG),
    y: centre.y - radius * Math.sin(angleDeg * DEG),
  });
  const placed = (id: TiltDiagramSun["id"]) => geometry.suns.find((sun) => sun.id === id)!;
  const summerAngle = placed("summer").angleDeg;

  const suns = [
    {
      caption: "SUMMER",
      ...placed("summer"),
      angle: summerAngle,
      elevation: props.summerNoonElevationDeg,
      color: AMBER,
      text: AMBER_DEEP,
      dash: undefined as string | undefined,
      arc: props.compact ? 34 : 44,
    },
    {
      caption: "EQUINOX",
      ...placed("equinox"),
      angle: placed("equinox").angleDeg,
      elevation: props.equinoxNoonElevationDeg,
      color: MUTED,
      text: MUTED,
      dash: "3 4",
      arc: 0,
    },
    {
      caption: "WINTER",
      ...placed("winter"),
      angle: placed("winter").angleDeg,
      elevation: props.winterNoonElevationDeg,
      color: EMERALD,
      text: EMERALD,
      dash: undefined,
      arc: props.compact ? 22 : 30,
    },
  ];

  const sweepStart = sunAt(placed("winter").angleDeg);
  const sweepEnd = sunAt(summerAngle);
  const normalLength = props.compact ? 44 : 58;
  const normalEnd = {
    x: centre.x - normalLength * Math.sin(tilt * DEG),
    y: centre.y - normalLength * Math.cos(tilt * DEG),
  };
  const tiltArcRadius = props.compact ? 34 : 46;
  const tiltArcEnd = along(tilt, tiltArcRadius);

  const roof = props.roofPitchDeg === null ? null : Math.min(90, Math.max(0, props.roofPitchDeg));
  const roofEnd = roof === null ? null : along(roof, L.roofLength);
  const roofLabelAt = roof === null ? null : along(roof, L.roofLength + 8);

  const description =
    `Side view of a solar panel tilted ${fmt(tilt)} from horizontal and facing ${props.equatorSide.toLowerCase()}. ` +
    `Noon sun elevation is ${fmt(props.summerNoonElevationDeg)} at the summer solstice, ` +
    `${fmt(props.equinoxNoonElevationDeg)} at the equinoxes and ${fmt(props.winterNoonElevationDeg)} at the winter solstice.` +
    (roof !== null ? ` The roof pitch overlay is ${fmt(roof)}.` : "");

  return (
    <svg
      viewBox={`0 0 ${L.width} ${L.height}`}
      role="img"
      aria-label={description}
      className="h-auto w-full"
      style={{ fontFamily: "var(--font-mono)", fontVariantNumeric: "tabular-nums" }}
    >
      {/* Ground */}
      <rect x={12} y={L.groundY} width={L.width - 24} height={L.height - L.groundY - 22} fill="#EFECE4" opacity="0.6" />
      <line x1={12} x2={L.width - 12} y1={L.groundY} y2={L.groundY} stroke={INK} strokeWidth="1.5" />
      <text x={14} y={L.height - 7} fontSize={L.smallFont} fill={MUTED} letterSpacing="0.06em">
        ← {props.compact ? props.equatorSide.toUpperCase() : `EQUATOR (${props.equatorSide.toUpperCase()})`}
      </text>
      <text x={L.width - 14} y={L.height - 7} fontSize={L.smallFont} fill={MUTED} letterSpacing="0.06em" textAnchor="end">
        {props.compact ? poleSide.toUpperCase() : `POLE (${poleSide.toUpperCase()})`} →
      </text>

      {/* Annual sweep of the noon sun between the solstices */}
      <path
        d={`M${sweepStart.x.toFixed(1)},${sweepStart.y.toFixed(1)} A${sunRadius.toFixed(1)},${sunRadius.toFixed(1)} 0 0 1 ${sweepEnd.x.toFixed(1)},${sweepEnd.y.toFixed(1)}`}
        fill="none"
        stroke={GRID}
        strokeWidth="2"
        strokeDasharray="2 5"
        strokeLinecap="round"
      />

      {/* Horizontal reference through the panel centre */}
      <line
        x1={centre.x - (props.compact ? 58 : 76)}
        x2={centre.x}
        y1={centre.y}
        y2={centre.y}
        stroke={MUTED}
        strokeWidth="1"
        strokeDasharray="2 3"
      />

      {/* Roof pitch overlay */}
      {roof !== null && roofEnd && roofLabelAt && (
        <g>
          <line
            x1={pivot.x}
            y1={pivot.y}
            x2={roofEnd.x}
            y2={roofEnd.y}
            stroke={AMBER_DEEP}
            strokeWidth="2"
            strokeDasharray="7 5"
            strokeLinecap="round"
          />
          <text
            x={roofLabelAt.x}
            y={Math.min(roofLabelAt.y + 4, L.groundY - 7)}
            fontSize={L.smallFont}
            fontWeight={600}
            fill={AMBER_DEEP}
            letterSpacing="0.04em"
          >
            {props.compact ? `ROOF ${fmt(roof)}` : `ROOF ${fmt(roof)} · ${props.roofPitchLabel}`}
          </text>
        </g>
      )}

      {/* Noon sun rays */}
      {suns.map((sun) => {
        const at = { x: sun.x, y: sun.y };
        const rayEnd = sunAt(sun.angle, 10);
        const arcStart = { x: centre.x - sun.arc, y: centre.y };
        const arcEnd = sunAt(sun.angle, sun.arc);
        return (
          <g key={sun.id}>
            <line
              x1={at.x}
              y1={at.y}
              x2={rayEnd.x}
              y2={rayEnd.y}
              stroke={sun.color}
              strokeWidth={sun.id === "equinox" ? 1.25 : 2}
              strokeDasharray={sun.dash}
              strokeLinecap="round"
            />
            {sun.arc > 0 && (
              <path
                d={`M${arcStart.x.toFixed(1)},${arcStart.y.toFixed(1)} A${sun.arc},${sun.arc} 0 0 1 ${arcEnd.x.toFixed(1)},${arcEnd.y.toFixed(1)}`}
                fill="none"
                stroke={sun.color}
                strokeWidth="1.25"
              />
            )}
            {sun.id === "equinox" ? (
              <circle cx={at.x} cy={at.y} r={glyph * 0.6} fill="#F7F5F0" stroke={MUTED} strokeWidth="1.25" />
            ) : (
              <>
                <circle cx={at.x} cy={at.y} r={glyph + 4} fill={sun.color} opacity="0.16" />
                <circle cx={at.x} cy={at.y} r={glyph} fill={sun.color} stroke="#FFFFFF" strokeWidth="1.5" />
              </>
            )}
            {(sun.id !== "equinox" || !props.compact) && (
              <text x={sun.labelX} y={sun.labelY} textAnchor="middle" fill={sun.text}>
                <tspan x={sun.labelX} fontSize={L.smallFont - 0.5} fontWeight={600} letterSpacing="0.08em">
                  {sun.caption}
                </tspan>
                <tspan x={sun.labelX} dy={L.fontSize + 1} fontSize={L.fontSize} fontWeight={700}>
                  {fmt(sun.elevation)}
                </tspan>
              </text>
            )}
          </g>
        );
      })}

      {/* Rack leg */}
      {tilt > 3 && (
        <line x1={top.x} y1={top.y} x2={top.x} y2={L.groundY} stroke={MUTED} strokeWidth="1.5" />
      )}

      {/* Panel normal */}
      <line
        x1={centre.x}
        y1={centre.y}
        x2={normalEnd.x}
        y2={normalEnd.y}
        stroke={INK}
        strokeWidth="1.25"
        strokeDasharray="1 4"
        strokeLinecap="round"
      />
      <circle cx={normalEnd.x} cy={normalEnd.y} r="2.25" fill={INK} />

      {/* Panel */}
      <g transform={`translate(${pivot.x} ${pivot.y}) rotate(${-tilt})`}>
        <rect x={0} y={-8} width={L.panelLength} height={8} rx={1.5} fill={INK} />
        <rect x={2} y={-8} width={L.panelLength - 4} height={2.5} fill="#F59E0B" />
        {[0.25, 0.5, 0.75].map((f) => (
          <line
            key={f}
            x1={L.panelLength * f}
            x2={L.panelLength * f}
            y1={-8}
            y2={0}
            stroke="#F7F5F0"
            strokeWidth="1"
            opacity="0.55"
          />
        ))}
      </g>

      {/* Tilt angle arc */}
      {tilt > 0.5 && (
        <path
          d={`M${pivot.x + tiltArcRadius},${pivot.y} A${tiltArcRadius},${tiltArcRadius} 0 0 0 ${tiltArcEnd.x.toFixed(1)},${tiltArcEnd.y.toFixed(1)}`}
          fill="none"
          stroke={INK}
          strokeWidth="1.5"
        />
      )}
      <circle cx={pivot.x} cy={pivot.y} r="3" fill={INK} />
      <text
        x={pivot.x + L.panelLength / 2}
        y={L.groundY + (props.compact ? 14 : 16)}
        textAnchor="middle"
        fontSize={L.fontSize}
        fontWeight={700}
        fill={INK}
      >
        TILT {fmt(tilt)}
      </text>
    </svg>
  );
}

export function TiltAngleDiagram(props: TiltAngleDiagramProps) {
  return (
    <>
      <div className="sm:hidden print:hidden">
        <DiagramSvg {...props} compact />
      </div>
      <div className="hidden sm:block print:block">
        <DiagramSvg {...props} compact={false} />
      </div>
    </>
  );
}
