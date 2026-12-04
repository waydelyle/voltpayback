import Link from "next/link";
import { ArrowUpRight, BatteryCharging, BookOpen, Sun } from "lucide-react";
import { SolarTiltCalculator } from "@/components/calculators/SolarTiltCalculator";
import { FaqSection } from "@/components/FaqSection";
import { JsonLd } from "@/components/JsonLd";
import { PageMasthead } from "@/components/PageMasthead";
import { PrimarySourcesBar } from "@/components/PrimarySourcesBar";
import {
  buildDefaultSolarTiltState,
  calculateSolarTilt,
  DIFFUSE_TO_BEAM_RATIO,
  EMPIRICAL_TILT_FORMULAS,
  GROUND_ALBEDO,
  MIN_DESIGN_SUN_ELEVATION_DEG,
  PRACTICAL_MIN_TILT_DEG,
  ROOF_PITCH_TABLE,
  roofPitchToDegrees,
} from "@/lib/energy/solar-tilt";
import { TILT_CITIES } from "@/lib/energy/solar-tilt-cities";
import { buildConnectedGraph, buildPageMetadata } from "@/lib/seo";

const PATH = "/solar-panel-tilt-angle-calculator";
const TITLE = "Solar Panel Tilt Angle Calculator by Latitude";
const DESC =
  "Find the optimal solar panel tilt angle for any latitude, with 2- and 4-season adjustment dates, roof pitch and azimuth losses, and ground-mount row spacing.";

export const metadata = buildPageMetadata({
  title: TITLE,
  description: DESC,
  path: PATH,
});

// Worked examples are computed from the same engine the calculator runs, so the copy cannot drift from the tool.
const BASE = buildDefaultSolarTiltState();
const AT_40N = calculateSolarTilt({ ...BASE, latitudeDeg: 40, mount: "ground", azimuthDeg: 180 });
const ROOF_4_12 = calculateSolarTilt({ ...BASE, latitudeDeg: 40, roofPitchDeg: roofPitchToDegrees(4), azimuthDeg: 180 });
const ROOF_6_12_SW = calculateSolarTilt({ ...BASE, latitudeDeg: 40, roofPitchDeg: roofPitchToDegrees(6), azimuthDeg: 225 });
const ROOF_6_12_W = calculateSolarTilt({ ...BASE, latitudeDeg: 40, roofPitchDeg: roofPitchToDegrees(6), azimuthDeg: 270 });
const SYDNEY = calculateSolarTilt({ ...BASE, latitudeDeg: -33.87, mount: "ground", azimuthDeg: 0 });
const SPACING_NOON = AT_40N.rowSpacing.cases[0];
const SPACING_WINDOW = AT_40N.rowSpacing.cases[2];

const pct = (value: number) => `${value.toFixed(1)}%`;
const deg = (value: number) => `${value.toFixed(1)}°`;

const FAQS = [
  {
    question: "What is the best tilt angle for solar panels?",
    answer: `For a fixed array the best year-round tilt is a little flatter than your latitude. Between 25° and 50° latitude use ${EMPIRICAL_TILT_FORMULAS.mid.formula}; below 25° use ${EMPIRICAL_TILT_FORMULAS.low.formula}; above 50° use ${EMPIRICAL_TILT_FORMULAS.high.formula}. At 40° latitude that gives ${deg(AT_40N.fixed.tiltDeg)}, close to a roof pitch of ${AT_40N.fixed.equivalentRoofPitch}. Panels should face true south in the Northern Hemisphere and true north in the Southern Hemisphere.`,
  },
  {
    question: "Should solar panel tilt equal my latitude?",
    answer: `Tilt equal to latitude is a serviceable shortcut, but it leans slightly too steep because summer days are longer and the summer sun passes through less atmosphere. At 40° latitude the latitude rule (${deg(AT_40N.fixed.latitudeRuleTiltDeg)}) captures about ${pct(AT_40N.fixed.latitudeRuleCapturePct)} of the annual energy of the ${deg(AT_40N.fixed.tiltDeg)} optimum, so the penalty is small. The gap widens at high latitudes.`,
  },
  {
    question: "How much production do I lose if my roof pitch is not the optimal angle?",
    answer: `Less than most homeowners expect. At 40° latitude a south-facing 4/12 roof (${deg(ROOF_4_12.array.tiltDeg)}) still captures about ${pct(ROOF_4_12.array.capturePct)} of what the ${deg(AT_40N.fixed.tiltDeg)} optimum would. Tilt errors of 10° to 15° usually cost only a few percent a year, which is why installers mount flush to the roof instead of adding tilt-up racking.`,
  },
  {
    question: "How much do east-, west-, or southwest-facing panels lose?",
    answer: `Direction matters more than tilt. In this clear-sky model a 6/12 roof at 40° latitude facing southwest or southeast captures about ${pct(ROOF_6_12_SW.array.capturePct)} of the optimum, and one facing due east or west about ${pct(ROOF_6_12_W.array.capturePct)}. Cloudier climates narrow those gaps because diffuse light reaches every roof plane equally. Flatter roofs lose less when turned away from the equator.`,
  },
  {
    question: "Is adjusting solar panel tilt seasonally worth it?",
    answer: `On an adjustable ground or pole mount, two adjustments a year add roughly ${pct(AT_40N.twoSeason.annualGainPct)} at 40° latitude: about ${deg(AT_40N.twoSeason.summerTiltDeg)} from ${AT_40N.twoSeason.toSummer.label} and ${deg(AT_40N.twoSeason.winterTiltDeg)} from ${AT_40N.twoSeason.toWinter.label}. Four adjustments add about ${pct(AT_40N.fourSeason.annualGainPct)}. The extra energy arrives mostly in winter, which helps off-grid systems most. Roof arrays are fixed and cannot use a seasonal schedule.`,
  },
  {
    question: "Which way should solar panels face in the Southern Hemisphere?",
    answer: `True north (0°). South of the equator the sun crosses the northern sky, so the Northern Hemisphere rule is mirrored. In Sydney (33.87° S) the optimal year-round tilt is ${deg(SYDNEY.fixed.tiltDeg)} facing north, and the seasons swap: use the flatter summer angle from ${SYDNEY.twoSeason.toSummer.label} and the steeper winter angle from ${SYDNEY.twoSeason.toWinter.label}.`,
  },
  {
    question: "How far apart should ground-mounted solar panel rows be?",
    answer: `Size the gap for the winter solstice, when shadows are longest. At solar noon, gap = panel length × sin(tilt) ÷ tan(sun elevation); widen it to keep morning and afternoon sun as well. At 40° latitude a ${AT_40N.rowSpacing.panelLengthM} m panel tilted ${deg(AT_40N.rowSpacing.tiltDeg)} needs about ${SPACING_NOON.gapM} m of clear gap to avoid shade at solar noon and about ${SPACING_WINDOW.gapM} m to stay shade-free from 9 am to 3 pm.`,
  },
];

const RELATED = [
  {
    href: "/",
    icon: Sun,
    tag: "Studio 01",
    title: "50-State Solar Payback",
    desc: "Turn your tilt and direction into a 25-year cash-flow and payback curve.",
  },
  {
    href: "/battery-backup-calculator",
    icon: BatteryCharging,
    tag: "Studio 02",
    title: "Battery Backup Sizing",
    desc: "Size storage for outages and peak-rate hours once the array is fixed.",
  },
  {
    href: "/methodology",
    icon: BookOpen,
    tag: "Reference",
    title: "Methodology & Sources",
    desc: "Every equation and federal dataset behind the VoltPayback studios.",
  },
];

const CODE_CLASS =
  "rounded border border-[#dfd9cc] bg-[#f7f5f0] box-decoration-clone px-1.5 py-0.5 font-mono text-[12.5px] text-[#14181f] [overflow-wrap:anywhere]";
const EXTERNAL_LINK_CLASS = "font-semibold text-[#b45309] underline underline-offset-2 hover:text-[#92400e]";

export default function SolarPanelTiltAnglePage() {
  const graph = buildConnectedGraph({
    path: PATH,
    pageTitle: TITLE,
    pageDescription: DESC,
    breadcrumbs: [
      { name: "Home", path: "/" },
      { name: "Solar Panel Tilt Angle Calculator", path: PATH },
    ],
    appName: "VoltPayback Solar Panel Tilt Angle & Orientation Calculator",
    appCategory: "UtilitiesApplication",
    faqs: FAQS,
  });

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
      <JsonLd data={graph} />
      <PageMasthead
        folio="Studio 06"
        section="Tilt Angle"
        accent="emerald"
        kicker={<>Solar Declination · Clear-Sky Capture Model · Both Hemispheres</>}
        title={<>Solar Panel Tilt Angle &amp; Orientation Calculator</>}
        deck={
          <>
            Get the optimal tilt for your latitude, a 2- or 4-season adjustment schedule with switch
            dates, what your actual roof pitch and compass direction cost in kWh and dollars, and the
            row spacing that keeps a ground mount out of its own shadow.
          </>
        }
        specs={[
          { label: "Latitude range", value: "65° S – 65° N" },
          { label: "Mid-latitude rule", value: "0.76 × lat + 3.1°", tone: "amber" },
          { label: "Quick-pick cities", value: `${TILT_CITIES.length} worldwide` },
          { label: "Runs", value: "In your browser", tone: "emerald" },
        ]}
      />

      <SolarTiltCalculator />

      {/* Formulas */}
      <section className="mt-14 sm:mt-16">
        <div className="flex items-end justify-between gap-4 border-b-2 border-[#14181f] pb-3">
          <h2 className="font-display text-xl font-bold tracking-[-0.02em] text-[#14181f] sm:text-2xl">
            How the Tilt Angle Is Calculated
          </h2>
          <Link
            href="/methodology"
            className="-mb-2 inline-flex min-h-[44px] shrink-0 items-center gap-1 font-mono text-xs font-medium text-[#b45309] underline-offset-4 hover:underline"
          >
            <span className="whitespace-nowrap">All formulas</span>
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>
        <div className="mt-5 vp-card p-5 sm:p-7">
          <ul className="space-y-3.5 text-sm leading-relaxed text-[#3e4652] sm:text-[15px] [&_strong]:font-semibold [&_strong]:text-[#14181f]">
            <li>
              <strong>Solar declination:</strong>{" "}
              <code className={CODE_CLASS}>δ = 23.45° × sin(360/365 × (284 + n))</code> for day of year n
              (Cooper&apos;s equation). It swings from +23.45° at the June solstice to −23.45° at the
              December solstice and is evaluated for all 365 days.
            </li>
            <li>
              <strong>Noon sun elevation:</strong>{" "}
              <code className={CODE_CLASS}>elevation = 90° − |latitude − δ|</code>. At 40° N the noon sun
              reaches {deg(AT_40N.solstices.summerNoonElevationDeg)} on the summer solstice and only{" "}
              {deg(AT_40N.solstices.winterNoonElevationDeg)} on the winter solstice.
            </li>
            <li>
              <strong>Year-round fixed tilt:</strong>{" "}
              <code className={CODE_CLASS}>{EMPIRICAL_TILT_FORMULAS.low.formula}</code> below 25°,{" "}
              <code className={CODE_CLASS}>{EMPIRICAL_TILT_FORMULAS.mid.formula}</code> from 25° to 50°, and{" "}
              <code className={CODE_CLASS}>{EMPIRICAL_TILT_FORMULAS.high.formula}</code> above 50°. The first
              two are the widely used clear-sky rule of thumb; the high-latitude band is a continuous fit
              of the model below, because long summer days dominate annual energy there. Under{" "}
              {PRACTICAL_MIN_TILT_DEG}° of tilt, rain no longer rinses the glass, so keep at least that.
            </li>
            <li>
              <strong>Capture percentages:</strong> a clear-sky model integrates every 15 minutes of every
              day. Beam irradiance is{" "}
              <code className={CODE_CLASS}>1.353 × 0.7^(AM^0.678) kW/m²</code> with Kasten–Young air mass,
              sky diffuse is {Math.round(DIFFUSE_TO_BEAM_RATIO * 100)}% of beam spread evenly across the
              sky, and the ground reflects {Math.round(GROUND_ALBEDO * 100)}%. Every percentage on this
              page is that plane&apos;s annual energy divided by the best fixed equator-facing tilt.
            </li>
            <li>
              <strong>Seasonal schedules:</strong> seasons are centered on the solstices. The calculator
              searches every season length and every tilt from 0° to 90° and keeps the combination with
              the most annual energy, so the switch dates are solved rather than assumed. Spring and fall
              share one angle.
            </li>
            <li>
              <strong>kWh and dollars:</strong>{" "}
              <code className={CODE_CLASS}>kWh/yr = kW × PeakSunHours × 365 × 0.86 × Capture</code>, using
              the same 0.86 performance ratio as the Solar Payback studio. US cities load their
              state&apos;s NREL PVWatts sun hours and EIA residential rate; elsewhere enter local figures
              from{" "}
              <a href="https://re.jrc.ec.europa.eu/pvg_tools/en/" target="_blank" rel="noopener noreferrer" className={EXTERNAL_LINK_CLASS}>
                PVGIS
              </a>{" "}
              or the{" "}
              <a href="https://globalsolaratlas.info/" target="_blank" rel="noopener noreferrer" className={EXTERNAL_LINK_CLASS}>
                Global Solar Atlas
              </a>
              .
            </li>
            <li>
              <strong>Inter-row spacing:</strong>{" "}
              <code className={CODE_CLASS}>gap = L × sin(tilt) × cos(sun azimuth) ÷ tan(sun elevation)</code>{" "}
              on the winter solstice, with the sun&apos;s azimuth measured from the direction the rows
              face. Windows where the sun sits below {MIN_DESIGN_SUN_ELEVATION_DEG}° are not reported.
            </li>
            <li>
              <strong>What it leaves out:</strong> local weather, horizon and tree shading, panel
              temperature, snow, and time-of-use export value. Cloudy climates favor slightly flatter
              tilts and shrink direction penalties, and a west-facing roof can be worth more under
              evening peak rates. Confirm a final design with a site-specific tool such as{" "}
              <a href="https://pvwatts.nrel.gov/" target="_blank" rel="noopener noreferrer" className={EXTERNAL_LINK_CLASS}>
                NREL PVWatts
              </a>
              .
            </li>
          </ul>
        </div>
      </section>

      {/* Roof pitch reference */}
      <section className="mt-14 sm:mt-16">
        <div className="flex items-end justify-between gap-4 border-b-2 border-[#14181f] pb-3">
          <h2 className="font-display text-xl font-bold tracking-[-0.02em] text-[#14181f] sm:text-2xl">
            Roof Pitch to Degrees Conversion Table
          </h2>
          <span className="vp-eyebrow hidden shrink-0 text-[#646e7d] sm:inline">angle = arctan(rise ÷ 12)</span>
        </div>
        <div className="mt-5 vp-card p-4 sm:p-5">
          <div className="overflow-x-auto">
            <table className="vp-table">
              <thead>
                <tr>
                  <th scope="col" className="py-2 pr-3">Roof pitch</th>
                  <th scope="col" className="num py-2 pr-3">Angle</th>
                  <th scope="col" className="num py-2 pr-3">Slope</th>
                  <th scope="col" className="num py-2">Optimal year-round at latitude</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#efece4] font-mono-num">
                {ROOF_PITCH_TABLE.map((row) => (
                  <tr key={row.rise}>
                    <th scope="row" className="py-2 pr-3 text-left font-semibold text-[#14181f]">{row.label}</th>
                    <td className="num py-2 pr-3">{row.angleDeg.toFixed(2)}°</td>
                    <td className="num py-2 pr-3">{row.slopePct.toFixed(1)}%</td>
                    <td className="num py-2">
                      {row.bestFitLatitudeDeg === null
                        ? "—"
                        : row.bestFitLatitudeDeg === 0
                          ? "Equator"
                          : `≈ ${row.bestFitLatitudeDeg.toFixed(1)}° N or S`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-[#646e7d]">
            Pitch is inches of rise per 12 inches of run (the same ratio works in any unit). The last
            column inverts the year-round tilt rule: it is the latitude where that pitch needs no
            tilt-up racking. To go the other way, rise per 12 = 12 × tan(angle).
          </p>
        </div>
      </section>

      {/* Related studios */}
      <section className="no-print mt-14 sm:mt-16">
        <div className="border-b-2 border-[#14181f] pb-3">
          <h2 className="font-display text-xl font-bold tracking-[-0.02em] text-[#14181f] sm:text-2xl">
            Next: Price the System
          </h2>
        </div>
        <div className="mt-5 grid gap-4 sm:grid-cols-3">
          {RELATED.map((card) => {
            const Icon = card.icon;
            return (
              <Link key={card.href} href={card.href} className="vp-card group flex flex-col justify-between p-5">
                <div>
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#dfd9cc] bg-[#f7f5f0] text-[#b45309] transition-colors group-hover:border-[#14181f] group-hover:bg-[#14181f] group-hover:text-[#f59e0b]">
                    <Icon className="h-5 w-5" />
                  </div>
                  <div className="mt-4 font-mono text-[10px] font-medium uppercase tracking-[0.1em] text-[#0f766e]">
                    {card.tag}
                  </div>
                  <h3 className="mt-1.5 font-display text-[17px] font-bold leading-snug tracking-[-0.015em] text-[#14181f]">
                    {card.title}
                  </h3>
                  <p className="mt-2 text-[13px] leading-relaxed text-[#47505e]">{card.desc}</p>
                </div>
                <div className="mt-5 flex items-center justify-between border-t border-[#efece4] pt-3 font-mono text-xs font-semibold text-[#14181f] transition-colors group-hover:text-[#b45309]">
                  <span>Open</span>
                  <ArrowUpRight className="h-4 w-4 transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      <FaqSection title="Solar Panel Tilt Angle FAQ" items={FAQS} />
      <PrimarySourcesBar />
    </div>
  );
}
