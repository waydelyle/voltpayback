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

function DiagramSvg(props: TiltAngleDiagramProps & { compact: boolean }) {
  const L = props.compact ? COMPACT : REGULAR;
  const tilt = Math.min(90, Math.max(0, props.panelTiltDeg));
  const poleSide = props.equatorSide === "South" ? "North" : "South";

  // The equator-facing horizon is on the left; the panel rises toward the pole on the right.
  const pivot = { x: L.pivotX, y: L.groundY };
  const along = (deg: number, length: number) => ({
    x: pivot.x + length * Math.cos(deg * DEG),
    y: pivot.y - length * Math.sin(deg * DEG),
  });
  const top = along(tilt, L.panelLength);
  const centre = along(tilt, L.panelLength / 2);

  // Angle of each noon sun measured up from the equator-side horizon (can pass 90° in the tropics).
  const summerAngle = props.summerSunPolewardOfZenith
    ? 180 - props.summerNoonElevationDeg
    : props.summerNoonElevationDeg;
  const sunAt = (angleDeg: number, radius = L.sunRadius) => ({
    x: centre.x - radius * Math.cos(angleDeg * DEG),
    y: centre.y - radius * Math.sin(angleDeg * DEG),
  });

  const suns = [
    {
      id: "summer",
      caption: "SUMMER",
      angle: summerAngle,
      elevation: props.summerNoonElevationDeg,
      color: AMBER,
      text: AMBER_DEEP,
      dash: undefined as string | undefined,
      arc: props.compact ? 34 : 44,
    },
    {
      id: "equinox",
      caption: "EQUINOX",
      angle: props.equinoxNoonElevationDeg,
      elevation: props.equinoxNoonElevationDeg,
      color: MUTED,
      text: MUTED,
      dash: "3 4",
      arc: 0,
    },
    {
      id: "winter",
      caption: "WINTER",
      angle: props.winterNoonElevationDeg,
      elevation: props.winterNoonElevationDeg,
      color: EMERALD,
      text: EMERALD,
      dash: undefined,
      arc: props.compact ? 22 : 30,
    },
  ];

  const sweepStart = sunAt(props.winterNoonElevationDeg);
  const sweepEnd = sunAt(summerAngle);
  const glyph = props.compact ? 6.5 : 8;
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
        d={`M${sweepStart.x.toFixed(1)},${sweepStart.y.toFixed(1)} A${L.sunRadius},${L.sunRadius} 0 0 1 ${sweepEnd.x.toFixed(1)},${sweepEnd.y.toFixed(1)}`}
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
        const at = sunAt(sun.angle);
        const rayEnd = sunAt(sun.angle, 10);
        const labelAbove = at.y - glyph - (props.compact ? 20 : 24);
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
              <text x={at.x} y={labelAbove} textAnchor="middle" fill={sun.text}>
                <tspan x={at.x} fontSize={L.smallFont - 0.5} fontWeight={600} letterSpacing="0.08em">
                  {sun.caption}
                </tspan>
                <tspan x={at.x} dy={L.fontSize + 1} fontSize={L.fontSize} fontWeight={700}>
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
