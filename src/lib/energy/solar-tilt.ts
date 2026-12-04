import { getStateBenchmark } from "./benchmarks";
import { NREL_PERFORMANCE_RATIO } from "./solar-payback";
import { DEFAULT_TILT_CITY_ID, findTiltCity, findTiltCityForState } from "./solar-tilt-cities";

/* -----------------------------------------------------------------------------
   Solar panel tilt & orientation engine — pure geometry, no network, no weather API.

   Sun position uses Cooper's declination and the standard hour-angle equations.
   Relative energy capture comes from a clear-sky model (Meinel beam irradiance with
   Kasten–Young air mass, isotropic sky diffuse, ground reflection) integrated over
   every day of the year. Only ratios of that model are ever reported; absolute kWh
   come from the caller's peak-sun-hours figure.
----------------------------------------------------------------------------- */

const DEG = Math.PI / 180;
const DAYS_IN_YEAR = 365;

/** Cooper (1969) declination amplitude, degrees. */
export const EARTH_OBLIQUITY_DEG = 23.45;
export const TILT_LATITUDE_MIN = -65;
export const TILT_LATITUDE_MAX = 65;
export const JUNE_SOLSTICE_DAY = 172;
export const DECEMBER_SOLSTICE_DAY = 355;

/** Extraterrestrial irradiance used by the Meinel clear-sky beam formula, kW/m². */
export const SOLAR_CONSTANT_KW_M2 = 1.353;
/**
 * Sky diffuse on a horizontal surface as a share of beam irradiance. 0.2 is the value at which
 * this clear-sky model reproduces the 0.76 × latitude + 3.1° rule to within about 0.6° from 10° to 50°.
 */
export const DIFFUSE_TO_BEAM_RATIO = 0.2;
export const GROUND_ALBEDO = 0.2;
/** Below roughly 10° rain stops rinsing dust off the glass, so installers rarely go flatter. */
export const PRACTICAL_MIN_TILT_DEG = 10;
/** Row spacing is not reported when the design-hour sun sits lower than this. */
export const MIN_DESIGN_SUN_ELEVATION_DEG = 5;

export const GENERIC_PEAK_SUN_HOURS = 4.5;
export const GENERIC_RATE_CENTS_KWH = 20;
export const METERS_PER_FOOT = 0.3048;

const HOUR_ANGLE_STEP_DEG = 3.75; // 15-minute steps
const HALF_DAY_STEPS = Math.round(180 / HOUR_ANGLE_STEP_DEG);
const TILT_GRID_SIZE = 91; // 0°..90° in 1° steps

export const MONTH_LABELS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;
const MONTH_LENGTHS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;
/** Klein's average day of each month (Duffie & Beckman), used for the monthly noon-sun figures. */
const MONTH_REPRESENTATIVE_DAYS = [17, 47, 75, 105, 135, 162, 198, 228, 258, 288, 318, 344] as const;

function clamp(val: number, min: number, max: number, fallback = min): number {
  if (!Number.isFinite(val)) return fallback;
  return Math.min(max, Math.max(min, val));
}

function roundTo(val: number, decimals = 1): number {
  const f = 10 ** decimals;
  const rounded = Math.round(val * f) / f;
  return rounded === 0 ? 0 : rounded; // avoid -0
}

/* -----------------------------------------------------------------------------
   Sun geometry
----------------------------------------------------------------------------- */

/** Solar declination δ = 23.45° × sin(360/365 × (284 + n)) for day of year n (1–365). */
export function solarDeclinationDeg(dayOfYear: number): number {
  return EARTH_OBLIQUITY_DEG * Math.sin(DEG * (360 / DAYS_IN_YEAR) * (284 + dayOfYear));
}

/** Solar-noon sun elevation above the horizon: 90° − |latitude − declination|. */
export function noonSunElevationDeg(latitudeDeg: number, declinationDeg: number): number {
  return 90 - Math.abs(latitudeDeg - declinationDeg);
}

/**
 * Sun elevation (degrees, negative below the horizon) at a solar hour angle,
 * where 0° is solar noon and 15° equals one hour.
 */
export function sunElevationDeg(latitudeDeg: number, declinationDeg: number, hourAngleDeg: number): number {
  const sinAlt =
    Math.sin(latitudeDeg * DEG) * Math.sin(declinationDeg * DEG) +
    Math.cos(latitudeDeg * DEG) * Math.cos(declinationDeg * DEG) * Math.cos(hourAngleDeg * DEG);
  return Math.asin(clamp(sinAlt, -1, 1)) / DEG;
}

export type Hemisphere = "N" | "S";

export function hemisphereOf(latitudeDeg: number): Hemisphere {
  return latitudeDeg >= 0 ? "N" : "S";
}

/** Compass bearing a fixed array should face: true south (180°) north of the equator, true north (0°) south of it. */
export function idealAzimuthDeg(latitudeDeg: number): 0 | 180 {
  return latitudeDeg >= 0 ? 180 : 0;
}

export function normalizeAzimuthDeg(azimuthDeg: number): number {
  if (!Number.isFinite(azimuthDeg)) return 0;
  return ((azimuthDeg % 360) + 360) % 360;
}

/** Angular distance (0–180°) between a compass bearing and the ideal equator-facing bearing. */
export function azimuthOffsetDeg(azimuthDeg: number, latitudeDeg: number): number {
  const diff = Math.abs(normalizeAzimuthDeg(azimuthDeg) - idealAzimuthDeg(latitudeDeg));
  return diff > 180 ? 360 - diff : diff;
}

/** Mirrors a bearing across the east–west line so its offset from the equator is kept when the hemisphere flips. */
export function mirrorAzimuthDeg(azimuthDeg: number): number {
  return normalizeAzimuthDeg(180 - normalizeAzimuthDeg(azimuthDeg));
}

export const COMPASS_POINTS = [
  { abbr: "N", name: "North", bearingDeg: 0 },
  { abbr: "NE", name: "Northeast", bearingDeg: 45 },
  { abbr: "E", name: "East", bearingDeg: 90 },
  { abbr: "SE", name: "Southeast", bearingDeg: 135 },
  { abbr: "S", name: "South", bearingDeg: 180 },
  { abbr: "SW", name: "Southwest", bearingDeg: 225 },
  { abbr: "W", name: "West", bearingDeg: 270 },
  { abbr: "NW", name: "Northwest", bearingDeg: 315 },
] as const;

export function compassPoint(azimuthDeg: number): (typeof COMPASS_POINTS)[number] {
  const idx = Math.round(normalizeAzimuthDeg(azimuthDeg) / 45) % 8;
  return COMPASS_POINTS[idx];
}

/* -----------------------------------------------------------------------------
   Rules of thumb & roof pitch conversion
----------------------------------------------------------------------------- */

export type EmpiricalTiltBand = "low" | "mid" | "high";

export function empiricalTiltBand(latitudeDeg: number): EmpiricalTiltBand {
  const abs = Math.abs(latitudeDeg);
  if (abs < 25) return "low";
  return abs <= 50 ? "mid" : "high";
}

export const EMPIRICAL_TILT_FORMULAS: Record<EmpiricalTiltBand, { range: string; formula: string }> = {
  low: { range: "Below 25°", formula: "0.87 × |latitude|" },
  mid: { range: "25° to 50°", formula: "0.76 × |latitude| + 3.1°" },
  high: { range: "Above 50°", formula: "0.40 × |latitude| + 21.1°" },
};

/**
 * Latitude-adjusted year-round fixed tilt, degrees from horizontal.
 * The low and mid bands are the widely used clear-sky rule of thumb; the high band is a
 * continuous fit of this module's own clear-sky model, because steepening 0.76°/° past 50°
 * over-tilts arrays whose annual energy is dominated by long summer days.
 */
export function empiricalFixedTiltDeg(latitudeDeg: number): number {
  const abs = Math.abs(clamp(latitudeDeg, TILT_LATITUDE_MIN, TILT_LATITUDE_MAX, 0));
  if (abs < 25) return abs * 0.87;
  if (abs <= 50) return abs * 0.76 + 3.1;
  return abs * 0.4 + 21.1;
}

/** Inverse of {@link empiricalFixedTiltDeg}: the latitude at which a given tilt is the year-round optimum. */
export function latitudeForEmpiricalTiltDeg(tiltDeg: number): number | null {
  if (!Number.isFinite(tiltDeg) || tiltDeg < 0) return null;
  if (tiltDeg < 25 * 0.87) return tiltDeg / 0.87;
  if (tiltDeg < 25 * 0.76 + 3.1) return 25;
  if (tiltDeg <= 50 * 0.76 + 3.1) return (tiltDeg - 3.1) / 0.76;
  const lat = (tiltDeg - 21.1) / 0.4;
  return lat <= TILT_LATITUDE_MAX ? lat : null;
}

/** Roof pitch (rise over a 12-unit run) to degrees from horizontal. */
export function roofPitchToDegrees(rise: number, run = 12): number {
  if (!Number.isFinite(rise) || !Number.isFinite(run) || run <= 0) return 0;
  return Math.atan(Math.max(0, rise) / run) / DEG;
}

/** Degrees from horizontal to roof pitch rise over a 12-unit run. */
export function degreesToRoofPitch(angleDeg: number, run = 12): number {
  const safe = clamp(angleDeg, 0, 89, 0);
  return run * Math.tan(safe * DEG);
}

export function formatRoofPitch(angleDeg: number): string {
  const rise = roundTo(degreesToRoofPitch(angleDeg), 1);
  return `${Number.isInteger(rise) ? rise.toFixed(0) : rise.toFixed(1)}/12`;
}

export interface RoofPitchRow {
  rise: number;
  label: string;
  angleDeg: number;
  slopePct: number;
  /** Latitude where this pitch equals the year-round optimal tilt, or null if no latitude within ±65° matches. */
  bestFitLatitudeDeg: number | null;
}

export const ROOF_PITCH_TABLE: readonly RoofPitchRow[] = Array.from({ length: 13 }, (_, rise) => {
  const angle = roofPitchToDegrees(rise);
  const fit = latitudeForEmpiricalTiltDeg(angle);
  return {
    rise,
    label: rise === 0 ? "Flat" : `${rise}/12`,
    angleDeg: roundTo(angle, 2),
    slopePct: roundTo((rise / 12) * 100, 1),
    bestFitLatitudeDeg: fit === null ? null : roundTo(fit, 1),
  };
});

export interface CalendarDay {
  dayOfYear: number;
  monthIndex: number;
  day: number;
  /** e.g. "Mar 30" */
  label: string;
}

/** Day of year (any integer, wrapped onto a 365-day year) to a calendar date. */
export function dayOfYearToDate(dayOfYear: number): CalendarDay {
  const n = ((((Math.round(dayOfYear) - 1) % DAYS_IN_YEAR) + DAYS_IN_YEAR) % DAYS_IN_YEAR) + 1;
  let remaining = n;
  let monthIndex = 0;
  while (remaining > MONTH_LENGTHS[monthIndex]) {
    remaining -= MONTH_LENGTHS[monthIndex];
    monthIndex += 1;
  }
  return { dayOfYear: n, monthIndex, day: remaining, label: `${MONTH_LABELS[monthIndex]} ${remaining}` };
}

/* -----------------------------------------------------------------------------
   Clear-sky irradiance model
----------------------------------------------------------------------------- */

/** Kasten–Young (1989) relative air mass for a sun at sine-elevation `sinElevation`. */
export function airMass(sinElevation: number): number {
  const u = clamp(sinElevation, 0, 1);
  const zenithDeg = Math.acos(u) / DEG;
  return 1 / (u + 0.50572 * (96.07995 - zenithDeg) ** -1.6364);
}

/** Meinel & Meinel clear-sky direct-normal irradiance, kW/m²: 1.353 × 0.7^(AM^0.678). */
export function clearSkyBeamKwM2(sinElevation: number): number {
  if (!(sinElevation > 0)) return 0;
  return SOLAR_CONSTANT_KW_M2 * 0.7 ** (airMass(sinElevation) ** 0.678);
}

interface FixedTiltOptimum {
  tiltDeg: number;
  energy: number;
}

interface SeasonalSolution {
  twoSeason: { halfWidthDays: number; summer: FixedTiltOptimum; winter: FixedTiltOptimum; energy: number };
  fourSeason: {
    summerHalfWidthDays: number;
    winterHalfWidthDays: number;
    summer: FixedTiltOptimum;
    winter: FixedTiltOptimum;
    shoulder: FixedTiltOptimum;
    energy: number;
  };
}

/**
 * Per-latitude sun samples. Axes: e = east, q = horizontal toward the equator, u = up.
 * Each stored sample is one half-day hour-angle step, already multiplied by beam irradiance
 * and step duration, so a plane's daily beam energy is a dot product per sample.
 */
interface SkyModel {
  dayOffsets: Int32Array;
  beamQ: Float64Array;
  beamU: Float64Array;
  beamE: Float64Array;
  dayDiffuse: Float64Array;
  dayGlobal: Float64Array;
  /** Equator-facing daily energy, indexed [day * TILT_GRID_SIZE + tilt]. */
  equatorDaily: Float64Array;
  /** Cumulative days: [(day) * TILT_GRID_SIZE + tilt] = sum of all earlier days. */
  equatorPrefix: Float64Array;
  equatorAnnual: Float64Array;
  fixedOptimum: FixedTiltOptimum;
  seasonal?: SeasonalSolution;
}

function buildSkyModel(latitudeDeg: number): SkyModel {
  const sign = latitudeDeg >= 0 ? 1 : -1;
  const phi = Math.abs(latitudeDeg) * DEG;
  const sinPhi = Math.sin(phi);
  const cosPhi = Math.cos(phi);
  const stepHours = HOUR_ANGLE_STEP_DEG / 15;

  const cosW = new Float64Array(HALF_DAY_STEPS);
  const sinW = new Float64Array(HALF_DAY_STEPS);
  for (let k = 0; k < HALF_DAY_STEPS; k += 1) {
    const w = (k + 0.5) * HOUR_ANGLE_STEP_DEG * DEG;
    cosW[k] = Math.cos(w);
    sinW[k] = Math.sin(w);
  }

  const dayOffsets = new Int32Array(DAYS_IN_YEAR + 1);
  const bq: number[] = [];
  const bu: number[] = [];
  const be: number[] = [];
  const dayDiffuse = new Float64Array(DAYS_IN_YEAR);
  const dayGlobal = new Float64Array(DAYS_IN_YEAR);

  for (let d = 0; d < DAYS_IN_YEAR; d += 1) {
    // Local-season declination: positive means the sun is on this hemisphere's side of the equator.
    const decl = sign * solarDeclinationDeg(d + 1) * DEG;
    const sinD = Math.sin(decl);
    const cosD = Math.cos(decl);
    dayOffsets[d] = bq.length;
    let diffuse = 0;
    let global = 0;
    for (let k = 0; k < HALF_DAY_STEPS; k += 1) {
      const u = sinPhi * sinD + cosPhi * cosD * cosW[k];
      if (u <= 0) break; // elevation only falls as the hour angle grows
      const q = sinPhi * cosD * cosW[k] - cosPhi * sinD;
      const e = cosD * sinW[k];
      const beam = clearSkyBeamKwM2(u) * stepHours;
      bq.push(beam * q);
      bu.push(beam * u);
      be.push(beam * e);
      diffuse += 2 * DIFFUSE_TO_BEAM_RATIO * beam;
      global += 2 * (beam * u + DIFFUSE_TO_BEAM_RATIO * beam);
    }
    dayDiffuse[d] = diffuse;
    dayGlobal[d] = global;
  }
  dayOffsets[DAYS_IN_YEAR] = bq.length;

  const beamQ = Float64Array.from(bq);
  const beamU = Float64Array.from(bu);

  const equatorDaily = new Float64Array(DAYS_IN_YEAR * TILT_GRID_SIZE);
  const equatorPrefix = new Float64Array((DAYS_IN_YEAR + 1) * TILT_GRID_SIZE);
  const equatorAnnual = new Float64Array(TILT_GRID_SIZE);
  for (let t = 0; t < TILT_GRID_SIZE; t += 1) {
    const sinB = Math.sin(t * DEG);
    const cosB = Math.cos(t * DEG);
    const skyView = (1 + cosB) / 2;
    const groundView = (GROUND_ALBEDO * (1 - cosB)) / 2;
    let running = 0;
    for (let d = 0; d < DAYS_IN_YEAR; d += 1) {
      let beam = 0;
      for (let i = dayOffsets[d]; i < dayOffsets[d + 1]; i += 1) {
        const c = sinB * beamQ[i] + cosB * beamU[i];
        if (c > 0) beam += c;
      }
      const energy = 2 * beam + dayDiffuse[d] * skyView + dayGlobal[d] * groundView;
      equatorDaily[d * TILT_GRID_SIZE + t] = energy;
      equatorPrefix[d * TILT_GRID_SIZE + t] = running;
      running += energy;
    }
    equatorPrefix[DAYS_IN_YEAR * TILT_GRID_SIZE + t] = running;
    equatorAnnual[t] = running;
  }

  return {
    dayOffsets,
    beamQ,
    beamU,
    beamE: Float64Array.from(be),
    dayDiffuse,
    dayGlobal,
    equatorDaily,
    equatorPrefix,
    equatorAnnual,
    fixedOptimum: peakOnTiltGrid(equatorAnnual),
  };
}

const SKY_MODEL_CACHE = new Map<number, SkyModel>();
const SKY_MODEL_CACHE_LIMIT = 8;

function getSkyModel(latitudeDeg: number): SkyModel {
  const key = Math.round(latitudeDeg * 100);
  const cached = SKY_MODEL_CACHE.get(key);
  if (cached) return cached;
  const model = buildSkyModel(key / 100);
  if (SKY_MODEL_CACHE.size >= SKY_MODEL_CACHE_LIMIT) {
    const oldest = SKY_MODEL_CACHE.keys().next().value;
    if (oldest !== undefined) SKY_MODEL_CACHE.delete(oldest);
  }
  SKY_MODEL_CACHE.set(key, model);
  return model;
}

/** Best tilt on a 1° grid, refined to a fraction of a degree with a parabola through its neighbours. */
function peakOnTiltGrid(values: ArrayLike<number>): FixedTiltOptimum {
  let best = 0;
  for (let t = 1; t < values.length; t += 1) {
    if (values[t] > values[best]) best = t;
  }
  if (best === 0 || best === values.length - 1) return { tiltDeg: best, energy: values[best] };
  const y0 = values[best - 1];
  const y1 = values[best];
  const y2 = values[best + 1];
  const curvature = y0 - 2 * y1 + y2;
  if (curvature >= 0) return { tiltDeg: best, energy: y1 };
  const shift = (0.5 * (y0 - y2)) / curvature;
  return { tiltDeg: best + shift, energy: y1 - 0.25 * (y0 - y2) * shift };
}

/** Clear-sky energy for each day of the year on a plane tilted `tiltDeg` and turned `offsetDeg` away from the equator. */
function dailyPlaneEnergy(model: SkyModel, tiltDeg: number, offsetDeg: number): Float64Array {
  const sinB = Math.sin(tiltDeg * DEG);
  const cosB = Math.cos(tiltDeg * DEG);
  const nE = sinB * Math.sin(offsetDeg * DEG);
  const nQ = sinB * Math.cos(offsetDeg * DEG);
  const skyView = (1 + cosB) / 2;
  const groundView = (GROUND_ALBEDO * (1 - cosB)) / 2;
  const { dayOffsets, beamQ, beamU, beamE, dayDiffuse, dayGlobal } = model;
  const out = new Float64Array(DAYS_IN_YEAR);
  for (let d = 0; d < DAYS_IN_YEAR; d += 1) {
    let beam = 0;
    for (let i = dayOffsets[d]; i < dayOffsets[d + 1]; i += 1) {
      const base = nQ * beamQ[i] + cosB * beamU[i];
      const side = nE * beamE[i];
      // Morning and afternoon samples mirror each other about solar noon.
      const am = base + side;
      const pm = base - side;
      if (am > 0) beam += am;
      if (pm > 0) beam += pm;
    }
    out[d] = beam + dayDiffuse[d] * skyView + dayGlobal[d] * groundView;
  }
  return out;
}

function sumRange(values: Float64Array, start: number, length: number): number {
  let total = 0;
  for (let i = start; i < start + length; i += 1) total += values[i];
  return total;
}

/** Equator-facing energy per tilt for `length` days starting at 0-based day `start`, wrapping past year end. */
function tiltSumsForDays(model: SkyModel, start: number, length: number): Float64Array {
  const out = new Float64Array(TILT_GRID_SIZE);
  const prefix = model.equatorPrefix;
  const from = ((start % DAYS_IN_YEAR) + DAYS_IN_YEAR) % DAYS_IN_YEAR;
  const end = from + length;
  for (let t = 0; t < TILT_GRID_SIZE; t += 1) {
    if (end <= DAYS_IN_YEAR) {
      out[t] = prefix[end * TILT_GRID_SIZE + t] - prefix[from * TILT_GRID_SIZE + t];
    } else {
      out[t] =
        model.equatorAnnual[t] -
        prefix[from * TILT_GRID_SIZE + t] +
        prefix[(end - DAYS_IN_YEAR) * TILT_GRID_SIZE + t];
    }
  }
  return out;
}

function gridMax(values: Float64Array): number {
  let best = values[0];
  for (let t = 1; t < values.length; t += 1) {
    if (values[t] > best) best = values[t];
  }
  return best;
}

function subtract(a: Float64Array, b: Float64Array, c?: Float64Array): Float64Array {
  const out = new Float64Array(a.length);
  for (let i = 0; i < a.length; i += 1) out[i] = a[i] - b[i] - (c ? c[i] : 0);
  return out;
}

const TWO_SEASON_HALF_WIDTH = { min: 20, max: 160 } as const;
const FOUR_SEASON_HALF_WIDTH = { min: 15, max: 120 } as const;
/** Keeps each shoulder season at least ~9 days long. */
const FOUR_SEASON_MAX_COMBINED_HALF_WIDTH = 172;

/**
 * Finds the adjustment schedules that maximise annual clear-sky energy.
 * Seasons are centred on the solstices; half-widths (and therefore switch dates) and
 * the tilt for each season are searched exhaustively.
 */
function solveSeasonalSchedules(model: SkyModel, summerSolsticeDay: number, winterSolsticeDay: number): SeasonalSolution {
  const annual = model.equatorAnnual;
  const summerCentre = summerSolsticeDay - 1;
  const winterCentre = winterSolsticeDay - 1;

  let bestTwo = { halfWidth: TWO_SEASON_HALF_WIDTH.min, energy: -Infinity };
  for (let a = TWO_SEASON_HALF_WIDTH.min; a <= TWO_SEASON_HALF_WIDTH.max; a += 1) {
    const summer = tiltSumsForDays(model, summerCentre - a, 2 * a + 1);
    const energy = gridMax(summer) + gridMax(subtract(annual, summer));
    if (energy > bestTwo.energy) bestTwo = { halfWidth: a, energy };
  }
  const twoSummerSums = tiltSumsForDays(model, summerCentre - bestTwo.halfWidth, 2 * bestTwo.halfWidth + 1);
  const twoSummer = peakOnTiltGrid(twoSummerSums);
  const twoWinter = peakOnTiltGrid(subtract(annual, twoSummerSums));

  const span = FOUR_SEASON_HALF_WIDTH.max - FOUR_SEASON_HALF_WIDTH.min + 1;
  const summerSums: Float64Array[] = [];
  const winterSums: Float64Array[] = [];
  const summerBest = new Float64Array(span);
  const winterBest = new Float64Array(span);
  for (let i = 0; i < span; i += 1) {
    const half = FOUR_SEASON_HALF_WIDTH.min + i;
    summerSums.push(tiltSumsForDays(model, summerCentre - half, 2 * half + 1));
    winterSums.push(tiltSumsForDays(model, winterCentre - half, 2 * half + 1));
    summerBest[i] = gridMax(summerSums[i]);
    winterBest[i] = gridMax(winterSums[i]);
  }

  let bestFour = { a: 0, b: 0, energy: -Infinity };
  for (let ai = 0; ai < span; ai += 1) {
    const summer = summerSums[ai];
    for (let bi = 0; bi < span; bi += 1) {
      if (ai + bi + 2 * FOUR_SEASON_HALF_WIDTH.min > FOUR_SEASON_MAX_COMBINED_HALF_WIDTH) break;
      const winter = winterSums[bi];
      let shoulder = -Infinity;
      for (let t = 0; t < TILT_GRID_SIZE; t += 1) {
        const v = annual[t] - summer[t] - winter[t];
        if (v > shoulder) shoulder = v;
      }
      const energy = summerBest[ai] + winterBest[bi] + shoulder;
      if (energy > bestFour.energy) bestFour = { a: ai, b: bi, energy };
    }
  }
  const fourSummer = peakOnTiltGrid(summerSums[bestFour.a]);
  const fourWinter = peakOnTiltGrid(winterSums[bestFour.b]);
  const fourShoulder = peakOnTiltGrid(subtract(annual, summerSums[bestFour.a], winterSums[bestFour.b]));

  return {
    twoSeason: {
      halfWidthDays: bestTwo.halfWidth,
      summer: twoSummer,
      winter: twoWinter,
      energy: twoSummer.energy + twoWinter.energy,
    },
    fourSeason: {
      summerHalfWidthDays: FOUR_SEASON_HALF_WIDTH.min + bestFour.a,
      winterHalfWidthDays: FOUR_SEASON_HALF_WIDTH.min + bestFour.b,
      summer: fourSummer,
      winter: fourWinter,
      shoulder: fourShoulder,
      energy: fourSummer.energy + fourWinter.energy + fourShoulder.energy,
    },
  };
}

/** Best tilt for a plane turned `offsetDeg` away from the equator (coarse 5° scan, then 1° refinement). */
function bestTiltForOffset(model: SkyModel, offsetDeg: number): FixedTiltOptimum {
  if (offsetDeg === 0) return model.fixedOptimum;
  const annualAt = (tilt: number) => sumRange(dailyPlaneEnergy(model, tilt, offsetDeg), 0, DAYS_IN_YEAR);
  let coarse = 0;
  let coarseEnergy = -Infinity;
  for (let t = 0; t <= 90; t += 5) {
    const energy = annualAt(t);
    if (energy > coarseEnergy) {
      coarseEnergy = energy;
      coarse = t;
    }
  }
  const lo = Math.max(0, coarse - 5);
  const hi = Math.min(90, coarse + 5);
  const fine: number[] = [];
  for (let t = lo; t <= hi; t += 1) fine.push(annualAt(t));
  const peak = peakOnTiltGrid(fine);
  return { tiltDeg: lo + peak.tiltDeg, energy: peak.energy };
}

/* -----------------------------------------------------------------------------
   Inputs & results
----------------------------------------------------------------------------- */

export type TiltMount = "roof" | "ground";
export type LengthUnit = "m" | "ft";

export const SOLAR_TILT_LIMITS = {
  roofPitchDeg: { min: 0, max: 60 },
  systemSizeKw: { min: 0.5, max: 100 },
  electricityRateCentsKwh: { min: 1, max: 100 },
  peakSunHours: { min: 1, max: 8 },
  panelLengthM: { min: 0.3, max: 6 },
  rowTiltDeg: { min: 0, max: 80 },
  /** Solar Payback's own system-size and yield-factor guards, applied to the handoff. */
  handoffSystemKw: { min: 2.4, max: 28 },
  handoffYieldFactorPct: { min: 40, max: 100 },
} as const;

export interface SolarTiltInput {
  /** Signed latitude, −65° to +65° (negative = Southern Hemisphere). */
  latitudeDeg: number;
  /** "roof" compares a fixed roof pitch; "ground" assumes the array is set to the optimal tilt. */
  mount: TiltMount;
  roofPitchDeg: number;
  /** Compass bearing the array faces (0° = north, 90° = east, 180° = south, 270° = west). */
  azimuthDeg: number;
  systemSizeKw: number;
  electricityRateCentsKwh: number;
  /** Daily kWh/m² on an optimally tilted, equator-facing plane. */
  peakSunHours: number;
  /** Up-slope length of one row of panels, metres. */
  panelLengthM: number;
  /** Ground-mount row tilt; null follows the optimal year-round tilt. */
  rowTiltDeg: number | null;
}

export interface SolarTiltState extends SolarTiltInput {
  cityId: string | null;
  lengthUnit: LengthUnit;
}

export interface TiltMonthRow {
  monthIndex: number;
  label: string;
  /** Noon sun elevation on the month's representative day. */
  noonElevationDeg: number;
  /** Best equator-facing tilt for this month alone (0–90°). */
  optimalTiltDeg: number;
  /** Energy at the year-round optimal tilt as a share of this month's best tilt. */
  fixedCapturePct: number;
  /** Energy from the modelled array as a share of this month's best equator-facing tilt. */
  arrayCapturePct: number;
  /** Array's average daily output this month, with its best month = 100. */
  relativeOutputPct: number;
  /** This month's share of the array's annual clear-sky energy. */
  shareOfAnnualPct: number;
}

export interface TiltAzimuthRow {
  offsetDeg: number;
  label: string;
  bearingsDeg: number[];
  /** Energy versus the best fixed equator-facing tilt. */
  capturePct: number;
  /** Loss versus facing the equator at the same tilt. */
  lossVsIdealPct: number;
}

export interface RowSpacingCase {
  id: "noon" | "window-4h" | "window-6h";
  label: string;
  hourAngleDeg: number;
  sunElevationDeg: number;
  /** Clear gap between the back of one row and the front of the next; null when the sun is too low to design for. */
  gapM: number | null;
  /** Front-edge to front-edge row pitch. */
  rowPitchM: number | null;
  /** Panel length ÷ row pitch. */
  groundCoverageRatio: number | null;
}

export interface RowSpacingResult {
  tiltDeg: number;
  panelLengthM: number;
  /** Vertical rise of the panel's top edge above its bottom edge. */
  panelHeightM: number;
  /** Horizontal footprint of one row. */
  panelFootprintM: number;
  winterSolsticeNoonElevationDeg: number;
  cases: RowSpacingCase[];
}

export interface SolarTiltResult {
  latitudeDeg: number;
  absLatitudeDeg: number;
  hemisphere: Hemisphere;
  idealAzimuthDeg: 0 | 180;
  idealFacing: "South" | "North";
  fixed: {
    /** Recommended year-round tilt from the latitude-adjusted rule. */
    tiltDeg: number;
    band: EmpiricalTiltBand;
    formula: string;
    equivalentRoofPitch: string;
    /** Share of the modelled maximum captured at the recommended tilt. */
    capturePct: number;
    latitudeRuleTiltDeg: number;
    latitudeRuleCapturePct: number;
    /** Best tilt found by the clear-sky model itself, as a cross-check. */
    modelTiltDeg: number;
    /** True when the geometric optimum is flatter than the practical self-cleaning minimum. */
    belowPracticalMinimum: boolean;
  };
  solstices: {
    summerLabel: string;
    winterLabel: string;
    summerNoonElevationDeg: number;
    equinoxNoonElevationDeg: number;
    winterNoonElevationDeg: number;
    /** True inside the tropics, where the midsummer noon sun passes on the poleward side of the zenith. */
    summerSunPolewardOfZenith: boolean;
  };
  twoSeason: {
    summerTiltDeg: number;
    winterTiltDeg: number;
    toSummer: CalendarDay;
    toWinter: CalendarDay;
    annualGainPct: number;
  };
  fourSeason: {
    springTiltDeg: number;
    summerTiltDeg: number;
    fallTiltDeg: number;
    winterTiltDeg: number;
    toSpring: CalendarDay;
    toSummer: CalendarDay;
    toFall: CalendarDay;
    toWinter: CalendarDay;
    annualGainPct: number;
  };
  array: {
    mount: TiltMount;
    tiltDeg: number;
    roofPitch: string;
    azimuthDeg: number;
    azimuthOffsetDeg: number;
    facing: string;
    /** Energy versus the best fixed equator-facing tilt (100 = optimal). */
    capturePct: number;
    /** What this tilt would capture if it faced the equator. */
    tiltOnlyCapturePct: number;
    /** Loss caused by turning away from the equator at this tilt. */
    azimuthLossPct: number;
    bestTiltForAzimuthDeg: number;
    bestTiltForAzimuthCapturePct: number;
  };
  azimuthTable: TiltAzimuthRow[];
  monthly: TiltMonthRow[];
  energy: {
    specificYieldKwhPerKw: number;
    optimalAnnualKwh: number;
    arrayAnnualKwh: number;
    /** arrayAnnualKwh − optimalAnnualKwh (zero or negative). */
    deltaKwh: number;
    optimalAnnualValueUsd: number;
    arrayAnnualValueUsd: number;
    deltaUsd: number;
    twoSeasonGainKwh: number;
    twoSeasonGainUsd: number;
    fourSeasonGainKwh: number;
    fourSeasonGainUsd: number;
  };
  rowSpacing: RowSpacingResult;
  handoff: {
    systemSizeKw: number;
    yieldFactorPct: number;
  };
  effectiveInputs: SolarTiltInput;
}

/**
 * Minimum inter-row spacing so one row does not shade the next on the winter solstice.
 * gap = panelHeight × (sun's toward-equator component ÷ its vertical component) at the design hour.
 */
export function calculateRowSpacing(params: {
  latitudeDeg: number;
  tiltDeg: number;
  panelLengthM: number;
}): RowSpacingResult {
  const lat = clamp(params.latitudeDeg, TILT_LATITUDE_MIN, TILT_LATITUDE_MAX, 0);
  const tilt = clamp(params.tiltDeg, 0, 90, 0);
  const length = clamp(
    params.panelLengthM,
    SOLAR_TILT_LIMITS.panelLengthM.min,
    SOLAR_TILT_LIMITS.panelLengthM.max,
    SOLAR_TILT_LIMITS.panelLengthM.min,
  );
  const phi = Math.abs(lat) * DEG;
  const decl = -EARTH_OBLIQUITY_DEG * DEG; // local winter solstice
  const height = length * Math.sin(tilt * DEG);
  const footprint = length * Math.cos(tilt * DEG);

  const windows: Array<Pick<RowSpacingCase, "id" | "label" | "hourAngleDeg">> = [
    { id: "noon", label: "Solar noon only", hourAngleDeg: 0 },
    { id: "window-4h", label: "10 am – 2 pm", hourAngleDeg: 30 },
    { id: "window-6h", label: "9 am – 3 pm", hourAngleDeg: 45 },
  ];

  const cases = windows.map((win): RowSpacingCase => {
    const cosW = Math.cos(win.hourAngleDeg * DEG);
    const up = Math.sin(phi) * Math.sin(decl) + Math.cos(phi) * Math.cos(decl) * cosW;
    const towardEquator = Math.sin(phi) * Math.cos(decl) * cosW - Math.cos(phi) * Math.sin(decl);
    const elevation = Math.asin(clamp(up, -1, 1)) / DEG;
    if (elevation < MIN_DESIGN_SUN_ELEVATION_DEG) {
      return {
        ...win,
        sunElevationDeg: roundTo(elevation, 1),
        gapM: null,
        rowPitchM: null,
        groundCoverageRatio: null,
      };
    }
    const gap = height * Math.max(0, towardEquator / up);
    const pitch = footprint + gap;
    return {
      ...win,
      sunElevationDeg: roundTo(elevation, 1),
      gapM: roundTo(gap, 2),
      rowPitchM: roundTo(pitch, 2),
      groundCoverageRatio: pitch > 0 ? roundTo(length / pitch, 2) : null,
    };
  });

  return {
    tiltDeg: roundTo(tilt, 1),
    panelLengthM: roundTo(length, 2),
    panelHeightM: roundTo(height, 2),
    panelFootprintM: roundTo(footprint, 2),
    winterSolsticeNoonElevationDeg: roundTo(90 - Math.abs(lat) - EARTH_OBLIQUITY_DEG, 1),
    cases,
  };
}

function sanitizeInput(raw: SolarTiltInput): SolarTiltInput {
  const lim = SOLAR_TILT_LIMITS;
  const latitudeDeg = roundTo(clamp(raw.latitudeDeg, TILT_LATITUDE_MIN, TILT_LATITUDE_MAX, 0), 2);
  return {
    latitudeDeg,
    mount: raw.mount === "ground" ? "ground" : "roof",
    roofPitchDeg: roundTo(clamp(raw.roofPitchDeg, lim.roofPitchDeg.min, lim.roofPitchDeg.max, 0), 2),
    azimuthDeg: Number.isFinite(raw.azimuthDeg)
      ? Math.round(normalizeAzimuthDeg(raw.azimuthDeg)) % 360
      : idealAzimuthDeg(latitudeDeg),
    systemSizeKw: roundTo(clamp(raw.systemSizeKw, lim.systemSizeKw.min, lim.systemSizeKw.max), 2),
    electricityRateCentsKwh: roundTo(
      clamp(raw.electricityRateCentsKwh, lim.electricityRateCentsKwh.min, lim.electricityRateCentsKwh.max),
      2,
    ),
    peakSunHours: roundTo(clamp(raw.peakSunHours, lim.peakSunHours.min, lim.peakSunHours.max), 2),
    panelLengthM: roundTo(clamp(raw.panelLengthM, lim.panelLengthM.min, lim.panelLengthM.max), 3),
    rowTiltDeg:
      raw.rowTiltDeg === null || !Number.isFinite(raw.rowTiltDeg)
        ? null
        : roundTo(clamp(raw.rowTiltDeg, lim.rowTiltDeg.min, lim.rowTiltDeg.max), 1),
  };
}

const AZIMUTH_TABLE_OFFSETS = [0, 45, 90, 135, 180] as const;

function azimuthRowLabel(offsetDeg: number, hemisphere: Hemisphere): { label: string; bearingsDeg: number[] } {
  const ideal = hemisphere === "N" ? 180 : 0;
  const bearings =
    offsetDeg === 0 || offsetDeg === 180
      ? [normalizeAzimuthDeg(ideal + offsetDeg)]
      : [normalizeAzimuthDeg(ideal - offsetDeg), normalizeAzimuthDeg(ideal + offsetDeg)];
  const names = bearings.map((b) => compassPoint(b).name);
  // Read east before west so paired rows scan the same way in both hemispheres.
  const isEast = (name: string) => name.toLowerCase().includes("east");
  const ordered = [...names].sort((a, b) => Number(isEast(b)) - Number(isEast(a)));
  return { label: ordered.join(" / "), bearingsDeg: bearings };
}

export function calculateSolarTilt(rawInput: SolarTiltInput): SolarTiltResult {
  const input = sanitizeInput(rawInput);
  const lat = input.latitudeDeg;
  const absLat = Math.abs(lat);
  const hemisphere = hemisphereOf(lat);
  const model = getSkyModel(lat);
  const maxAnnual = model.fixedOptimum.energy;
  const capture = (energy: number) => Math.min(100, (energy / maxAnnual) * 100);
  const annualOf = (tilt: number, offset: number) =>
    sumRange(dailyPlaneEnergy(model, tilt, offset), 0, DAYS_IN_YEAR);

  // Fixed year-round tilt
  const fixedTilt = empiricalFixedTiltDeg(lat);
  const fixedDaily = dailyPlaneEnergy(model, fixedTilt, 0);
  const fixedAnnual = sumRange(fixedDaily, 0, DAYS_IN_YEAR);
  const band = empiricalTiltBand(lat);

  // Solstice sun angles, in local-season terms so both hemispheres read the same way
  const summerSolsticeDay = hemisphere === "N" ? JUNE_SOLSTICE_DAY : DECEMBER_SOLSTICE_DAY;
  const winterSolsticeDay = hemisphere === "N" ? DECEMBER_SOLSTICE_DAY : JUNE_SOLSTICE_DAY;

  // Seasonal schedules (latitude-only, cached on the model)
  model.seasonal ??= solveSeasonalSchedules(model, summerSolsticeDay, winterSolsticeDay);
  const { twoSeason, fourSeason } = model.seasonal;
  const twoGainPct = Math.max(0, (twoSeason.energy / maxAnnual - 1) * 100);
  const fourGainPct = Math.max(twoGainPct, (fourSeason.energy / maxAnnual - 1) * 100);

  // The array being evaluated
  const arrayTilt = input.mount === "roof" ? input.roofPitchDeg : fixedTilt;
  const offset = azimuthOffsetDeg(input.azimuthDeg, lat);
  const arrayDaily = offset === 0 && input.mount === "ground" ? fixedDaily : dailyPlaneEnergy(model, arrayTilt, offset);
  const arrayAnnual = sumRange(arrayDaily, 0, DAYS_IN_YEAR);
  const sameTiltFacingEquator = offset === 0 ? arrayAnnual : annualOf(arrayTilt, 0);
  const bestForAzimuth = bestTiltForOffset(model, offset);
  const arrayCapture = capture(arrayAnnual);

  const azimuthTable = AZIMUTH_TABLE_OFFSETS.map((off): TiltAzimuthRow => {
    const energy = off === 0 ? sameTiltFacingEquator : annualOf(arrayTilt, off);
    return {
      offsetDeg: off,
      ...azimuthRowLabel(off, hemisphere),
      capturePct: roundTo(capture(energy), 1),
      lossVsIdealPct: roundTo(Math.max(0, (1 - energy / sameTiltFacingEquator) * 100), 1),
    };
  });

  // Monthly breakdown
  let dayCursor = 0;
  const monthRaw = MONTH_LENGTHS.map((length, monthIndex) => {
    const start = dayCursor;
    dayCursor += length;
    const best = peakOnTiltGrid(tiltSumsForDays(model, start, length));
    const fixedMonth = sumRange(fixedDaily, start, length);
    const arrayMonth = sumRange(arrayDaily, start, length);
    return { monthIndex, length, best, fixedMonth, arrayMonth, arrayDailyAvg: arrayMonth / length };
  });
  const bestMonthAvg = Math.max(...monthRaw.map((m) => m.arrayDailyAvg));
  const monthly = monthRaw.map((m): TiltMonthRow => {
    const repDay = MONTH_REPRESENTATIVE_DAYS[m.monthIndex];
    return {
      monthIndex: m.monthIndex,
      label: MONTH_LABELS[m.monthIndex],
      noonElevationDeg: roundTo(noonSunElevationDeg(lat, solarDeclinationDeg(repDay)), 1),
      optimalTiltDeg: roundTo(m.best.tiltDeg, 1),
      fixedCapturePct: roundTo(Math.min(100, (m.fixedMonth / m.best.energy) * 100), 1),
      arrayCapturePct: roundTo(Math.min(100, (m.arrayMonth / m.best.energy) * 100), 1),
      relativeOutputPct: roundTo(bestMonthAvg > 0 ? (m.arrayDailyAvg / bestMonthAvg) * 100 : 0, 1),
      shareOfAnnualPct: roundTo(arrayAnnual > 0 ? (m.arrayMonth / arrayAnnual) * 100 : 0, 1),
    };
  });

  // Energy & money
  const specificYield = input.peakSunHours * DAYS_IN_YEAR * NREL_PERFORMANCE_RATIO;
  const rateUsd = input.electricityRateCentsKwh / 100;
  const optimalAnnualKwh = Math.round(input.systemSizeKw * specificYield);
  // Uses the reported (0.1%) capture so a roof shown as 100.0% never carries a stray kWh difference.
  const arrayCaptureReported = roundTo(arrayCapture, 1);
  const arrayAnnualKwh = Math.round((input.systemSizeKw * specificYield * arrayCaptureReported) / 100);
  const deltaKwh = Math.min(0, arrayAnnualKwh - optimalAnnualKwh);
  const twoSeasonGainKwh = Math.round((optimalAnnualKwh * twoGainPct) / 100);
  const fourSeasonGainKwh = Math.round((optimalAnnualKwh * fourGainPct) / 100);

  const rowTilt = input.rowTiltDeg ?? fixedTilt;
  const lim = SOLAR_TILT_LIMITS;

  return {
    latitudeDeg: lat,
    absLatitudeDeg: roundTo(absLat, 2),
    hemisphere,
    idealAzimuthDeg: idealAzimuthDeg(lat),
    idealFacing: hemisphere === "N" ? "South" : "North",
    fixed: {
      tiltDeg: roundTo(fixedTilt, 1),
      band,
      formula: EMPIRICAL_TILT_FORMULAS[band].formula,
      equivalentRoofPitch: formatRoofPitch(fixedTilt),
      capturePct: roundTo(capture(fixedAnnual), 1),
      latitudeRuleTiltDeg: roundTo(absLat, 1),
      latitudeRuleCapturePct: roundTo(capture(annualOf(absLat, 0)), 1),
      modelTiltDeg: roundTo(model.fixedOptimum.tiltDeg, 1),
      belowPracticalMinimum: fixedTilt < PRACTICAL_MIN_TILT_DEG,
    },
    solstices: {
      summerLabel: dayOfYearToDate(summerSolsticeDay).label,
      winterLabel: dayOfYearToDate(winterSolsticeDay).label,
      summerNoonElevationDeg: roundTo(90 - Math.abs(absLat - EARTH_OBLIQUITY_DEG), 1),
      equinoxNoonElevationDeg: roundTo(90 - absLat, 1),
      winterNoonElevationDeg: roundTo(90 - absLat - EARTH_OBLIQUITY_DEG, 1),
      summerSunPolewardOfZenith: absLat < EARTH_OBLIQUITY_DEG,
    },
    twoSeason: {
      summerTiltDeg: roundTo(twoSeason.summer.tiltDeg, 1),
      winterTiltDeg: roundTo(twoSeason.winter.tiltDeg, 1),
      toSummer: dayOfYearToDate(summerSolsticeDay - twoSeason.halfWidthDays),
      toWinter: dayOfYearToDate(summerSolsticeDay + twoSeason.halfWidthDays + 1),
      annualGainPct: roundTo(twoGainPct, 1),
    },
    fourSeason: {
      springTiltDeg: roundTo(fourSeason.shoulder.tiltDeg, 1),
      summerTiltDeg: roundTo(fourSeason.summer.tiltDeg, 1),
      fallTiltDeg: roundTo(fourSeason.shoulder.tiltDeg, 1),
      winterTiltDeg: roundTo(fourSeason.winter.tiltDeg, 1),
      toSpring: dayOfYearToDate(winterSolsticeDay + fourSeason.winterHalfWidthDays + 1),
      toSummer: dayOfYearToDate(summerSolsticeDay - fourSeason.summerHalfWidthDays),
      toFall: dayOfYearToDate(summerSolsticeDay + fourSeason.summerHalfWidthDays + 1),
      toWinter: dayOfYearToDate(winterSolsticeDay - fourSeason.winterHalfWidthDays),
      annualGainPct: roundTo(fourGainPct, 1),
    },
    array: {
      mount: input.mount,
      tiltDeg: roundTo(arrayTilt, 1),
      roofPitch: formatRoofPitch(arrayTilt),
      azimuthDeg: input.azimuthDeg,
      azimuthOffsetDeg: roundTo(offset, 1),
      facing: compassPoint(input.azimuthDeg).name,
      capturePct: arrayCaptureReported,
      tiltOnlyCapturePct: roundTo(capture(sameTiltFacingEquator), 1),
      azimuthLossPct: roundTo(Math.max(0, (1 - arrayAnnual / sameTiltFacingEquator) * 100), 1),
      bestTiltForAzimuthDeg: roundTo(bestForAzimuth.tiltDeg, 1),
      bestTiltForAzimuthCapturePct: roundTo(capture(bestForAzimuth.energy), 1),
    },
    azimuthTable,
    monthly,
    energy: {
      specificYieldKwhPerKw: Math.round(specificYield),
      optimalAnnualKwh,
      arrayAnnualKwh,
      deltaKwh,
      optimalAnnualValueUsd: Math.round(optimalAnnualKwh * rateUsd),
      arrayAnnualValueUsd: Math.round(arrayAnnualKwh * rateUsd),
      deltaUsd: Math.round(deltaKwh * rateUsd),
      twoSeasonGainKwh,
      twoSeasonGainUsd: Math.round(twoSeasonGainKwh * rateUsd),
      fourSeasonGainKwh,
      fourSeasonGainUsd: Math.round(fourSeasonGainKwh * rateUsd),
    },
    rowSpacing: calculateRowSpacing({ latitudeDeg: lat, tiltDeg: rowTilt, panelLengthM: input.panelLengthM }),
    handoff: {
      systemSizeKw: roundTo(clamp(input.systemSizeKw, lim.handoffSystemKw.min, lim.handoffSystemKw.max), 2),
      yieldFactorPct: roundTo(
        clamp(arrayCaptureReported, lim.handoffYieldFactorPct.min, lim.handoffYieldFactorPct.max),
        1,
      ),
    },
    effectiveInputs: input,
  };
}

/* -----------------------------------------------------------------------------
   UI state: defaults, city/latitude changes, shareable URLs, cross-tool handoff
----------------------------------------------------------------------------- */

export const DEFAULT_ROOF_PITCH_DEG = roundTo(roofPitchToDegrees(6), 2);
export const DEFAULT_PANEL_LENGTH_M = 1.72;

export function buildDefaultSolarTiltState(cityId: string = DEFAULT_TILT_CITY_ID): SolarTiltState {
  const city = findTiltCity(cityId) ?? findTiltCity(DEFAULT_TILT_CITY_ID);
  const latitudeDeg = city?.latitudeDeg ?? 34.05;
  const bench = city?.stateCode ? getStateBenchmark(city.stateCode) : null;
  return {
    cityId: city?.id ?? null,
    latitudeDeg,
    mount: "roof",
    roofPitchDeg: DEFAULT_ROOF_PITCH_DEG,
    azimuthDeg: idealAzimuthDeg(latitudeDeg),
    systemSizeKw: 7,
    electricityRateCentsKwh: bench?.electricityCentsKwh ?? GENERIC_RATE_CENTS_KWH,
    peakSunHours: bench?.peakSunHours ?? GENERIC_PEAK_SUN_HOURS,
    panelLengthM: DEFAULT_PANEL_LENGTH_M,
    lengthUnit: "m",
    rowTiltDeg: null,
  };
}

function withLatitude(state: SolarTiltState, latitudeDeg: number): SolarTiltState {
  const next = roundTo(clamp(latitudeDeg, TILT_LATITUDE_MIN, TILT_LATITUDE_MAX, state.latitudeDeg), 2);
  const flipped = hemisphereOf(next) !== hemisphereOf(state.latitudeDeg);
  return {
    ...state,
    latitudeDeg: next,
    azimuthDeg: flipped ? mirrorAzimuthDeg(state.azimuthDeg) : state.azimuthDeg,
  };
}

/** Manual latitude entry: drops the city preset and keeps the array's orientation relative to the equator. */
export function applyTiltLatitude(state: SolarTiltState, latitudeDeg: number): SolarTiltState {
  return { ...withLatitude(state, latitudeDeg), cityId: null };
}

/**
 * Selects a preset city. US cities load their state's EIA rate and NREL sun hours;
 * elsewhere, values still sitting on a previous US state's benchmark fall back to neutral defaults
 * rather than silently carrying another region's figures.
 */
export function applyTiltCity(state: SolarTiltState, cityId: string): SolarTiltState {
  const city = findTiltCity(cityId);
  if (!city) return state;
  const next: SolarTiltState = { ...withLatitude(state, city.latitudeDeg), cityId: city.id };
  if (city.stateCode) {
    const bench = getStateBenchmark(city.stateCode);
    next.electricityRateCentsKwh = bench.electricityCentsKwh;
    next.peakSunHours = bench.peakSunHours;
    return next;
  }
  const previous = findTiltCity(state.cityId);
  if (previous?.stateCode) {
    const prevBench = getStateBenchmark(previous.stateCode);
    if (state.electricityRateCentsKwh === prevBench.electricityCentsKwh) {
      next.electricityRateCentsKwh = GENERIC_RATE_CENTS_KWH;
    }
    if (state.peakSunHours === prevBench.peakSunHours) {
      next.peakSunHours = GENERIC_PEAK_SUN_HOURS;
    }
  }
  return next;
}

export function serializeSolarTiltToParams(state: SolarTiltState): URLSearchParams {
  const clean = sanitizeInput(state);
  const p = new URLSearchParams();
  if (state.cityId && findTiltCity(state.cityId)) p.set("city", state.cityId);
  p.set("lat", clean.latitudeDeg.toFixed(2));
  p.set("mount", clean.mount);
  p.set("pitch", String(clean.roofPitchDeg));
  p.set("az", String(clean.azimuthDeg));
  p.set("kw", String(clean.systemSizeKw));
  p.set("rate", String(clean.electricityRateCentsKwh));
  p.set("psh", String(clean.peakSunHours));
  p.set("len", String(roundTo(clean.panelLengthM, 2)));
  if (state.lengthUnit === "ft") p.set("unit", "ft");
  if (clean.rowTiltDeg !== null) p.set("rtilt", String(clean.rowTiltDeg));
  return p;
}

export const SOLAR_TILT_URL_KEYS = [
  "city",
  "lat",
  "mount",
  "pitch",
  "az",
  "kw",
  "rate",
  "psh",
  "len",
  "unit",
  "rtilt",
] as const;

/**
 * Reads a numeric URL/handoff param. Missing, empty and whitespace-only values return null;
 * Number("") and Number(" ") are 0, which would otherwise be clamped up to a field's minimum.
 */
function readNumericParam(params: URLSearchParams, key: string): number | null {
  const raw = params.get(key);
  if (raw === null || raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

/**
 * Resolves text typed into the absolute "Exact latitude" field into a signed latitude.
 * A leading minus selects the Southern Hemisphere; an unsigned value keeps the current hemisphere.
 * Returns null (leave the latitude alone) while the field is blank, or while a Southern Hemisphere
 * entry reads zero ("0", "0."), because 0° counts as northern and would flip the roof's bearing mid-edit.
 */
export function resolveTypedLatitudeDeg(currentLatitudeDeg: number, typed: string): number | null {
  const trimmed = typed.trim();
  if (trimmed === "") return null;
  const value = Number(trimmed);
  if (!Number.isFinite(value)) return null;
  if (value < 0) return value;
  if (value === 0) return currentLatitudeDeg < 0 ? null : 0;
  return currentLatitudeDeg < 0 ? -value : value;
}

export function parseSolarTiltFromParams(params: URLSearchParams, base?: SolarTiltState): SolarTiltState {
  const num = (key: string): number | null => readNumericParam(params, key);

  let state = base ?? buildDefaultSolarTiltState();
  const city = findTiltCity(params.get("city"));
  if (city) state = applyTiltCity(state, city.id);

  const lat = num("lat");
  if (lat !== null) {
    const rounded = roundTo(clamp(lat, TILT_LATITUDE_MIN, TILT_LATITUDE_MAX, state.latitudeDeg), 2);
    if (!city || Math.abs(rounded - city.latitudeDeg) > 0.005) {
      state = applyTiltLatitude(state, rounded);
    }
  }

  const azimuth = num("az");
  const next: SolarTiltState = {
    ...state,
    mount: params.get("mount") === "ground" ? "ground" : params.get("mount") === "roof" ? "roof" : state.mount,
    roofPitchDeg: num("pitch") ?? state.roofPitchDeg,
    // An explicit bearing wins; otherwise a link that changes hemisphere should still face the equator.
    azimuthDeg: azimuth ?? (base ? state.azimuthDeg : idealAzimuthDeg(state.latitudeDeg)),
    systemSizeKw: num("kw") ?? state.systemSizeKw,
    electricityRateCentsKwh: num("rate") ?? state.electricityRateCentsKwh,
    peakSunHours: num("psh") ?? state.peakSunHours,
    panelLengthM: num("len") ?? state.panelLengthM,
    lengthUnit: params.get("unit") === "ft" ? "ft" : params.has("unit") ? "m" : state.lengthUnit,
    rowTiltDeg: params.has("rtilt") ? num("rtilt") : state.rowTiltDeg,
  };
  return { ...next, ...sanitizeInput(next) };
}

/**
 * Merges a Solar Payback → Tilt fragment handoff (`st`, `kw`, `rate`) onto the current state
 * without disturbing the homeowner's roof pitch or orientation.
 */
export function applySolarTiltHandoffParams(current: SolarTiltState, params: URLSearchParams): SolarTiltState {
  let next: SolarTiltState = { ...current };
  const rawState = params.get("st");
  if (rawState) {
    const currentCity = findTiltCity(next.cityId);
    const code = rawState.trim().toUpperCase();
    if (currentCity?.stateCode !== code) {
      const city = findTiltCityForState(code);
      if (city) next = applyTiltCity(next, city.id);
    }
  }
  const lim = SOLAR_TILT_LIMITS;
  const kw = readNumericParam(params, "kw");
  if (kw !== null) {
    next.systemSizeKw = roundTo(clamp(kw, lim.systemSizeKw.min, lim.systemSizeKw.max), 2);
  }
  const rate = readNumericParam(params, "rate");
  if (rate !== null) {
    next.electricityRateCentsKwh = roundTo(
      clamp(rate, lim.electricityRateCentsKwh.min, lim.electricityRateCentsKwh.max),
      2,
    );
  }
  return next;
}
