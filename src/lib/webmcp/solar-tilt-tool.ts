import {
  buildDefaultSolarTiltState,
  calculateSolarTilt,
  idealAzimuthDeg,
  roofPitchToDegrees,
  SOLAR_TILT_LIMITS,
  TILT_LATITUDE_MAX,
  TILT_LATITUDE_MIN,
} from "@/lib/energy/solar-tilt";
import type { WebMcpToolDefinition } from "@/types/webmcp";

type ToolError = { error: string };

export interface SolarTiltToolResult {
  latitude_deg: number;
  hemisphere: "N" | "S";
  ideal_facing: string;
  optimal_fixed_tilt_deg: number;
  optimal_fixed_tilt_roof_pitch: string;
  latitude_rule_tilt_deg: number;
  summer_solstice_noon_sun_deg: number;
  winter_solstice_noon_sun_deg: number;
  two_season: { summer_tilt_deg: number; winter_tilt_deg: number; switch_to_summer: string; switch_to_winter: string; annual_gain_pct: number };
  four_season: {
    spring_tilt_deg: number;
    summer_tilt_deg: number;
    fall_tilt_deg: number;
    winter_tilt_deg: number;
    switch_dates: string;
    annual_gain_pct: number;
  };
  /** Present when a roof pitch or compass bearing was supplied. */
  array?: { tilt_deg: number; facing: string; capture_pct_of_optimal: number; azimuth_loss_pct: number };
  assumptions: string;
}

function optionalNumber(value: unknown): number | undefined | null {
  if (value === undefined || value === null) return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** Pure, deterministic tilt & orientation geometry (no network). */
export function calculateSolarTiltForAgent(input: Record<string, unknown>): SolarTiltToolResult | ToolError {
  const latitude = Number(input.latitude_deg);
  if (
    input.latitude_deg === undefined ||
    input.latitude_deg === null ||
    !Number.isFinite(latitude) ||
    latitude < TILT_LATITUDE_MIN ||
    latitude > TILT_LATITUDE_MAX
  ) {
    return { error: "latitude_deg must be between -65 and 65 (negative for the Southern Hemisphere)." };
  }

  const pitchRise = optionalNumber(input.roof_pitch_rise_per_12);
  const pitchDeg = optionalNumber(input.roof_pitch_deg);
  const azimuth = optionalNumber(input.azimuth_deg);
  if (pitchRise === null || (pitchRise !== undefined && (pitchRise < 0 || pitchRise > 20))) {
    return { error: "roof_pitch_rise_per_12 must be between 0 and 20." };
  }
  const maxPitch = SOLAR_TILT_LIMITS.roofPitchDeg.max;
  if (pitchDeg === null || (pitchDeg !== undefined && (pitchDeg < 0 || pitchDeg > maxPitch))) {
    return { error: `roof_pitch_deg must be between 0 and ${maxPitch}.` };
  }
  if (azimuth === null || (azimuth !== undefined && (azimuth < 0 || azimuth > 360))) {
    return { error: "azimuth_deg must be a compass bearing between 0 and 360." };
  }

  const roofDeg = pitchDeg ?? (pitchRise !== undefined ? roofPitchToDegrees(pitchRise) : undefined);
  if (roofDeg !== undefined && roofDeg > maxPitch) {
    return { error: `Roof pitch must not exceed ${maxPitch} degrees.` };
  }
  const hasRoof = roofDeg !== undefined;

  const r = calculateSolarTilt({
    ...buildDefaultSolarTiltState(),
    latitudeDeg: latitude,
    mount: hasRoof ? "roof" : "ground",
    roofPitchDeg: roofDeg ?? 0,
    azimuthDeg: azimuth ?? idealAzimuthDeg(latitude),
  });

  const four = r.fourSeason;
  return {
    latitude_deg: r.latitudeDeg,
    hemisphere: r.hemisphere,
    ideal_facing: `${r.idealFacing} (${r.idealAzimuthDeg} deg)`,
    optimal_fixed_tilt_deg: r.fixed.tiltDeg,
    optimal_fixed_tilt_roof_pitch: r.fixed.equivalentRoofPitch,
    latitude_rule_tilt_deg: r.fixed.latitudeRuleTiltDeg,
    summer_solstice_noon_sun_deg: r.solstices.summerNoonElevationDeg,
    winter_solstice_noon_sun_deg: r.solstices.winterNoonElevationDeg,
    two_season: {
      summer_tilt_deg: r.twoSeason.summerTiltDeg,
      winter_tilt_deg: r.twoSeason.winterTiltDeg,
      switch_to_summer: r.twoSeason.toSummer.label,
      switch_to_winter: r.twoSeason.toWinter.label,
      annual_gain_pct: r.twoSeason.annualGainPct,
    },
    four_season: {
      spring_tilt_deg: four.springTiltDeg,
      summer_tilt_deg: four.summerTiltDeg,
      fall_tilt_deg: four.fallTiltDeg,
      winter_tilt_deg: four.winterTiltDeg,
      switch_dates: `spring ${four.toSpring.label}, summer ${four.toSummer.label}, fall ${four.toFall.label}, winter ${four.toWinter.label}`,
      annual_gain_pct: four.annualGainPct,
    },
    ...(hasRoof || azimuth !== undefined
      ? {
          array: {
            tilt_deg: r.array.tiltDeg,
            facing: `${r.array.facing} (${r.array.azimuthDeg} deg)`,
            capture_pct_of_optimal: r.array.capturePct,
            azimuth_loss_pct: r.array.azimuthLossPct,
          },
        }
      : {}),
    assumptions:
      "Tilt is degrees from horizontal. Clear-sky geometry model: Cooper declination, air-mass-attenuated beam plus 20% diffuse. No local weather, shading or temperature; percentages are relative to the best fixed tilt facing the equator.",
  };
}

export const solarTiltWebMcpTools: WebMcpToolDefinition[] = [
  {
    name: "calculate_solar_panel_tilt",
    title: "Calculate Solar Panel Tilt Angle",
    description:
      "Returns the optimal year-round solar panel tilt for a latitude (either hemisphere), 2-season and 4-season adjustment angles with switch dates and gain, solstice noon sun elevation, and how much energy a given roof pitch and compass direction captures versus optimal. Runs entirely in the browser.",
    inputSchema: {
      type: "object",
      properties: {
        latitude_deg: {
          type: "number",
          minimum: TILT_LATITUDE_MIN,
          maximum: TILT_LATITUDE_MAX,
          description: "Latitude in decimal degrees; negative for the Southern Hemisphere.",
        },
        roof_pitch_rise_per_12: {
          type: "number",
          minimum: 0,
          maximum: 20,
          description: "Optional roof pitch as rise per 12 of run, e.g. 6 for a 6/12 roof.",
        },
        roof_pitch_deg: {
          type: "number",
          minimum: 0,
          maximum: SOLAR_TILT_LIMITS.roofPitchDeg.max,
          description: "Optional roof pitch in degrees. Takes precedence over roof_pitch_rise_per_12.",
        },
        azimuth_deg: {
          type: "number",
          minimum: 0,
          maximum: 360,
          description: "Optional compass bearing the panels face (180 = south, 0 = north). Defaults to facing the equator.",
        },
      },
      required: ["latitude_deg"],
    },
    annotations: { readOnlyHint: true },
    execute: (input) => calculateSolarTiltForAgent(input),
  },
];
