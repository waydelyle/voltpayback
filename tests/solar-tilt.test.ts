import { describe, expect, it } from "vitest";
import { computeTiltDiagramGeometry } from "@/components/charts/TiltAngleDiagram";
import { ALL_STATES, getStateBenchmark } from "@/lib/energy/benchmarks";
import {
  applySolarTiltHandoffParams,
  applyTiltCity,
  applyTiltLatitude,
  azimuthOffsetDeg,
  buildDefaultSolarTiltState,
  calculateRowSpacing,
  calculateSolarTilt,
  clearSkyBeamKwM2,
  dayOfYearToDate,
  degreesToRoofPitch,
  empiricalFixedTiltDeg,
  formatRoofPitch,
  GENERIC_PEAK_SUN_HOURS,
  GENERIC_RATE_CENTS_KWH,
  idealAzimuthDeg,
  latitudeForEmpiricalTiltDeg,
  mirrorAzimuthDeg,
  noonSunElevationDeg,
  parseSolarTiltFromParams,
  resolveTypedLatitudeDeg,
  ROOF_PITCH_TABLE,
  roofPitchToDegrees,
  serializeSolarTiltToParams,
  SOLAR_TILT_URL_KEYS,
  solarDeclinationDeg,
  sunElevationDeg,
  type SolarTiltInput,
} from "@/lib/energy/solar-tilt";
import {
  DEFAULT_TILT_CITY_ID,
  findTiltCity,
  findTiltCityForState,
  formatLatitude,
  TILT_CITIES,
} from "@/lib/energy/solar-tilt-cities";

const DEG = Math.PI / 180;

function inputAt(latitudeDeg: number, overrides: Partial<SolarTiltInput> = {}): SolarTiltInput {
  return {
    ...buildDefaultSolarTiltState(),
    latitudeDeg,
    azimuthDeg: idealAzimuthDeg(latitudeDeg),
    ...overrides,
  };
}

describe("Solar declination & noon sun geometry", () => {
  it("evaluates Cooper's declination for all 365 days within ±23.45° and hits the solstices and equinox", () => {
    let max = -Infinity;
    let min = Infinity;
    for (let n = 1; n <= 365; n += 1) {
      const d = solarDeclinationDeg(n);
      expect(Math.abs(d)).toBeLessThanOrEqual(23.45);
      max = Math.max(max, d);
      min = Math.min(min, d);
    }
    expect(max).toBeCloseTo(23.45, 2);
    expect(min).toBeCloseTo(-23.45, 2);
    expect(solarDeclinationDeg(172)).toBeCloseTo(23.45, 2); // Jun 21
    expect(solarDeclinationDeg(355)).toBeCloseTo(-23.45, 2); // Dec 21
    expect(solarDeclinationDeg(81)).toBeCloseTo(0, 6); // Mar 22
    // Textbook mid-month values (Duffie & Beckman average days)
    expect(solarDeclinationDeg(17)).toBeCloseTo(-20.9, 1); // Jan 17
    expect(solarDeclinationDeg(105)).toBeCloseTo(9.4, 1); // Apr 15
    expect(solarDeclinationDeg(288)).toBeCloseTo(-9.6, 1); // Oct 15
  });

  it("computes noon elevation as 90° − |latitude − declination| in both hemispheres", () => {
    expect(noonSunElevationDeg(40, 23.45)).toBeCloseTo(73.45, 6);
    expect(noonSunElevationDeg(40, 0)).toBeCloseTo(50, 6);
    expect(noonSunElevationDeg(40, -23.45)).toBeCloseTo(26.55, 6);
    expect(noonSunElevationDeg(-40, -23.45)).toBeCloseTo(73.45, 6);
    expect(noonSunElevationDeg(10, 23.45)).toBeCloseTo(76.55, 6); // sun passes poleward of the zenith
    expect(sunElevationDeg(40, -23.45, 0)).toBeCloseTo(26.55, 6);
    expect(sunElevationDeg(40, 0, 90)).toBeCloseTo(0, 6); // equinox sunrise/sunset at ±6 h
    expect(sunElevationDeg(40, -23.45, 180)).toBeLessThan(0);

    const north = calculateSolarTilt(inputAt(40));
    expect(north.solstices).toMatchObject({
      summerLabel: "Jun 21",
      winterLabel: "Dec 21",
      summerNoonElevationDeg: 73.5,
      equinoxNoonElevationDeg: 50,
      winterNoonElevationDeg: 26.6,
      summerSunPolewardOfZenith: false,
    });
    const south = calculateSolarTilt(inputAt(-40));
    expect(south.solstices).toMatchObject({
      summerLabel: "Dec 21",
      winterLabel: "Jun 21",
      summerNoonElevationDeg: 73.5,
      winterNoonElevationDeg: 26.6,
    });
    expect(calculateSolarTilt(inputAt(10)).solstices.summerSunPolewardOfZenith).toBe(true);
  });

  it("maps days of the year onto calendar dates with wrap-around", () => {
    expect(dayOfYearToDate(1).label).toBe("Jan 1");
    expect(dayOfYearToDate(59).label).toBe("Feb 28");
    expect(dayOfYearToDate(60).label).toBe("Mar 1");
    expect(dayOfYearToDate(172).label).toBe("Jun 21");
    expect(dayOfYearToDate(365).label).toBe("Dec 31");
    expect(dayOfYearToDate(366).label).toBe("Jan 1");
    expect(dayOfYearToDate(0).label).toBe("Dec 31");
    expect(dayOfYearToDate(-30)).toMatchObject({ monthIndex: 11, day: 1 });
  });
});

describe("Optimal year-round fixed tilt", () => {
  it("applies the latitude-adjusted rule with low- and high-latitude bands and stays continuous at 50°", () => {
    expect(empiricalFixedTiltDeg(40)).toBeCloseTo(0.76 * 40 + 3.1, 6); // 33.5°
    expect(empiricalFixedTiltDeg(20)).toBeCloseTo(17.4, 6);
    expect(empiricalFixedTiltDeg(60)).toBeCloseTo(45.1, 6);
    expect(empiricalFixedTiltDeg(0)).toBe(0);
    expect(empiricalFixedTiltDeg(50)).toBeCloseTo(41.1, 6);
    expect(empiricalFixedTiltDeg(50.01)).toBeCloseTo(41.1, 1);
    expect(empiricalFixedTiltDeg(-33.87)).toBeCloseTo(empiricalFixedTiltDeg(33.87), 9);
    // Clamped to the supported ±65° band
    expect(empiricalFixedTiltDeg(80)).toBeCloseTo(empiricalFixedTiltDeg(65), 9);
    expect(empiricalFixedTiltDeg(-90)).toBeCloseTo(47.1, 6);
    expect(empiricalFixedTiltDeg(Number.NaN)).toBe(0);

    let previous = -1;
    for (let lat = 0; lat <= 65; lat += 0.5) {
      const tilt = empiricalFixedTiltDeg(lat);
      expect(tilt).toBeGreaterThan(previous);
      expect(tilt).toBeLessThanOrEqual(lat === 0 ? 0 : lat);
      previous = tilt;
    }
  });

  it("inverts the rule for the roof-pitch reference table", () => {
    for (const lat of [5, 18, 30, 42, 50, 58, 65]) {
      expect(latitudeForEmpiricalTiltDeg(empiricalFixedTiltDeg(lat))).toBeCloseTo(lat, 6);
    }
    expect(latitudeForEmpiricalTiltDeg(0)).toBe(0);
    expect(latitudeForEmpiricalTiltDeg(60)).toBeNull();
    expect(latitudeForEmpiricalTiltDeg(-1)).toBeNull();
  });

  it("agrees with the independent clear-sky model and beats the simple latitude rule", () => {
    for (let lat = 10; lat <= 65; lat += 5) {
      const r = calculateSolarTilt(inputAt(lat));
      expect(Math.abs(r.fixed.modelTiltDeg - r.fixed.tiltDeg)).toBeLessThanOrEqual(1);
      expect(r.fixed.capturePct).toBeGreaterThanOrEqual(99.9);
      expect(r.fixed.latitudeRuleTiltDeg).toBe(lat);
      expect(r.fixed.latitudeRuleCapturePct).toBeLessThanOrEqual(r.fixed.capturePct);
      expect(r.fixed.latitudeRuleCapturePct).toBeGreaterThan(95);
    }
    const r40 = calculateSolarTilt(inputAt(40));
    expect(r40.fixed).toMatchObject({ tiltDeg: 33.5, band: "mid", formula: "0.76 × |latitude| + 3.1°" });
    expect(r40.fixed.modelTiltDeg).toBeCloseTo(33.5, 0);
    expect(calculateSolarTilt(inputAt(5)).fixed.belowPracticalMinimum).toBe(true);
    expect(r40.fixed.belowPracticalMinimum).toBe(false);
  });

  it("mirrors the Northern and Southern Hemispheres", () => {
    const north = calculateSolarTilt(inputAt(35));
    const south = calculateSolarTilt(inputAt(-35));
    expect(north.hemisphere).toBe("N");
    expect(south.hemisphere).toBe("S");
    expect(north.idealAzimuthDeg).toBe(180);
    expect(south.idealAzimuthDeg).toBe(0);
    expect(north.idealFacing).toBe("South");
    expect(south.idealFacing).toBe("North");
    expect(south.fixed.tiltDeg).toBe(north.fixed.tiltDeg);
    expect(south.fixed.modelTiltDeg).toBeCloseTo(north.fixed.modelTiltDeg, 0);
    expect(south.twoSeason.summerTiltDeg).toBeCloseTo(north.twoSeason.summerTiltDeg, 0);
    expect(south.twoSeason.winterTiltDeg).toBeCloseTo(north.twoSeason.winterTiltDeg, 0);
    expect(south.array.capturePct).toBeCloseTo(north.array.capturePct, 0);
    // Seasons are six months apart: June is the steepest-tilt month in the south, December in the north.
    const steepest = (r: typeof north) => r.monthly.reduce((a, b) => (b.optimalTiltDeg > a.optimalTiltDeg ? b : a));
    expect(steepest(north).label).toBe("Dec");
    expect(steepest(south).label).toBe("Jun");
    expect(north.twoSeason.toSummer.monthIndex).toBeLessThan(5);
    expect(south.twoSeason.toSummer.monthIndex).toBeGreaterThan(7);
  });
});

describe("Seasonal adjustment schedules", () => {
  it("solves a 2-season schedule with spring and autumn switch dates and a positive gain", () => {
    const r = calculateSolarTilt(inputAt(40));
    const two = r.twoSeason;
    expect(two.summerTiltDeg).toBeLessThan(r.fixed.tiltDeg);
    expect(two.winterTiltDeg).toBeGreaterThan(r.fixed.tiltDeg);
    // Published clear-sky references put these near 16° / 54° with switches around Mar 30 and Sep 12.
    expect(two.summerTiltDeg).toBeGreaterThan(11);
    expect(two.summerTiltDeg).toBeLessThan(20);
    expect(two.winterTiltDeg).toBeGreaterThan(49);
    expect(two.winterTiltDeg).toBeLessThan(58);
    expect(two.toSummer.dayOfYear).toBeGreaterThanOrEqual(79);
    expect(two.toSummer.dayOfYear).toBeLessThanOrEqual(100);
    expect(two.toWinter.dayOfYear).toBeGreaterThanOrEqual(244);
    expect(two.toWinter.dayOfYear).toBeLessThanOrEqual(268);
    expect(two.annualGainPct).toBeGreaterThan(3);
    expect(two.annualGainPct).toBeLessThan(7);
  });

  it("solves a 4-season schedule that never does worse than 2 seasons", () => {
    for (const lat of [-45, -20, 0, 15, 30, 40, 52, 65]) {
      const r = calculateSolarTilt(inputAt(lat));
      const four = r.fourSeason;
      expect(four.annualGainPct).toBeGreaterThanOrEqual(r.twoSeason.annualGainPct);
      expect(r.twoSeason.annualGainPct).toBeGreaterThanOrEqual(0);
      expect(four.springTiltDeg).toBe(four.fallTiltDeg);
      expect(four.winterTiltDeg).toBeGreaterThan(four.springTiltDeg);
      expect(four.springTiltDeg).toBeGreaterThanOrEqual(four.summerTiltDeg);
      for (const tilt of [four.springTiltDeg, four.summerTiltDeg, four.winterTiltDeg]) {
        expect(tilt).toBeGreaterThanOrEqual(0);
        expect(tilt).toBeLessThanOrEqual(90);
      }
    }
    const north = calculateSolarTilt(inputAt(40)).fourSeason;
    const order = [north.toSpring, north.toSummer, north.toFall, north.toWinter].map((d) => d.dayOfYear);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(north.toSummer.label).toMatch(/^Apr /);
    expect(north.toWinter.label).toMatch(/^Oct /);
    // South of the equator the same schedule starts its summer in the last quarter of the year.
    const south = calculateSolarTilt(inputAt(-40)).fourSeason;
    expect(south.toSummer.label).toMatch(/^Oct /);
    expect(south.toWinter.label).toMatch(/^Apr /);
  });

  it("reports seasonal gains in kWh and dollars against the optimal fixed array", () => {
    const r = calculateSolarTilt(inputAt(40, { systemSizeKw: 10, peakSunHours: 5, electricityRateCentsKwh: 20 }));
    expect(r.energy.optimalAnnualKwh).toBe(Math.round(10 * 5 * 365 * 0.86));
    expect(r.energy.twoSeasonGainKwh).toBeGreaterThan(0);
    expect(r.energy.fourSeasonGainKwh).toBeGreaterThanOrEqual(r.energy.twoSeasonGainKwh);
    expect(r.energy.twoSeasonGainUsd).toBe(Math.round(r.energy.twoSeasonGainKwh * 0.2));
  });
});

describe("Roof pitch conversion & roof-vs-optimal comparison", () => {
  it("converts rise/12 pitch to degrees and back", () => {
    expect(roofPitchToDegrees(4)).toBeCloseTo(18.435, 3);
    expect(roofPitchToDegrees(6)).toBeCloseTo(26.565, 3);
    expect(roofPitchToDegrees(8)).toBeCloseTo(33.69, 3);
    expect(roofPitchToDegrees(12)).toBeCloseTo(45, 9);
    expect(roofPitchToDegrees(0)).toBe(0);
    expect(roofPitchToDegrees(-3)).toBe(0);
    for (let rise = 0; rise <= 12; rise += 1) {
      expect(degreesToRoofPitch(roofPitchToDegrees(rise))).toBeCloseTo(rise, 9);
    }
    expect(formatRoofPitch(26.565)).toBe("6/12");
    expect(formatRoofPitch(33.5)).toBe("7.9/12");
    expect(formatRoofPitch(0)).toBe("0/12");
    expect(ROOF_PITCH_TABLE).toHaveLength(13);
    expect(ROOF_PITCH_TABLE[6]).toMatchObject({ rise: 6, label: "6/12", angleDeg: 26.57, slopePct: 50 });
    expect(ROOF_PITCH_TABLE[0].label).toBe("Flat");
    expect(ROOF_PITCH_TABLE[8].bestFitLatitudeDeg).toBeCloseTo(40.3, 1);
  });

  it("scores a roof against the optimum and prices the difference", () => {
    const optimal = calculateSolarTilt(inputAt(40, { mount: "ground" }));
    expect(optimal.array.tiltDeg).toBe(33.5);
    // The recommended tilt reads as 100.0% and therefore carries no kWh or dollar penalty
    expect(optimal.array.capturePct).toBe(100);
    expect(optimal.energy.deltaKwh).toBe(0);
    expect(optimal.energy.deltaUsd).toBe(0);
    expect(optimal.energy.arrayAnnualKwh).toBe(optimal.energy.optimalAnnualKwh);

    const shallow = calculateSolarTilt(inputAt(40, { roofPitchDeg: roofPitchToDegrees(4) }));
    expect(shallow.array.roofPitch).toBe("4/12");
    expect(shallow.array.capturePct).toBeGreaterThan(95);
    expect(shallow.array.capturePct).toBeLessThan(99.5);
    expect(shallow.array.azimuthLossPct).toBe(0);
    expect(shallow.array.tiltOnlyCapturePct).toBe(shallow.array.capturePct);

    const flat = calculateSolarTilt(inputAt(40, { roofPitchDeg: 0 }));
    const steep = calculateSolarTilt(inputAt(40, { roofPitchDeg: 60 }));
    expect(flat.array.capturePct).toBeLessThan(shallow.array.capturePct);
    expect(flat.array.capturePct).toBeGreaterThan(80);
    expect(steep.array.capturePct).toBeLessThan(shallow.array.capturePct);

    const r = calculateSolarTilt(
      inputAt(40, { roofPitchDeg: 0, systemSizeKw: 8, peakSunHours: 4.5, electricityRateCentsKwh: 25 }),
    );
    const optimalKwh = Math.round(8 * 4.5 * 365 * 0.86);
    expect(r.energy.specificYieldKwhPerKw).toBe(Math.round(4.5 * 365 * 0.86));
    expect(r.energy.optimalAnnualKwh).toBe(optimalKwh);
    expect(r.energy.arrayAnnualKwh).toBeLessThan(optimalKwh);
    expect(r.energy.arrayAnnualKwh / optimalKwh).toBeCloseTo(r.array.capturePct / 100, 2);
    expect(r.energy.deltaKwh).toBe(r.energy.arrayAnnualKwh - optimalKwh);
    expect(r.energy.deltaUsd).toBe(Math.round(r.energy.deltaKwh * 0.25));
    expect(r.energy.deltaUsd).toBeLessThan(0);
    expect(r.energy.optimalAnnualValueUsd).toBe(Math.round(optimalKwh * 0.25));
  });

  it("clamps hostile or non-finite inputs instead of throwing", () => {
    const r = calculateSolarTilt({
      latitudeDeg: Number.NaN,
      mount: "roof",
      roofPitchDeg: Number.POSITIVE_INFINITY,
      azimuthDeg: Number.NaN,
      systemSizeKw: -5,
      electricityRateCentsKwh: 1e9,
      peakSunHours: Number.NaN,
      panelLengthM: 0,
      rowTiltDeg: Number.NaN,
    });
    expect(r.latitudeDeg).toBe(0);
    expect(r.effectiveInputs).toMatchObject({
      roofPitchDeg: 0,
      azimuthDeg: 180,
      systemSizeKw: 0.5,
      electricityRateCentsKwh: 100,
      peakSunHours: 1,
      panelLengthM: 0.3,
      rowTiltDeg: null,
    });
    expect(JSON.stringify(r)).not.toMatch(/NaN|Infinity/);
    expect(calculateSolarTilt(inputAt(500)).latitudeDeg).toBe(65);
    expect(calculateSolarTilt(inputAt(-500)).latitudeDeg).toBe(-65);
  });
});

describe("Azimuth orientation penalty", () => {
  it("measures bearings from the equator-facing ideal in each hemisphere", () => {
    expect(idealAzimuthDeg(34)).toBe(180);
    expect(idealAzimuthDeg(-34)).toBe(0);
    expect(azimuthOffsetDeg(180, 40)).toBe(0);
    expect(azimuthOffsetDeg(225, 40)).toBe(45);
    expect(azimuthOffsetDeg(10, 40)).toBe(170);
    expect(azimuthOffsetDeg(0, -30)).toBe(0);
    expect(azimuthOffsetDeg(350, -30)).toBe(10);
    expect(azimuthOffsetDeg(180, -30)).toBe(180);
    expect(azimuthOffsetDeg(-90, 40)).toBe(90);
    expect(mirrorAzimuthDeg(180)).toBe(0);
    expect(mirrorAzimuthDeg(225)).toBe(315);
    expect(mirrorAzimuthDeg(90)).toBe(90);
  });

  it("ranks south > SE/SW > east/west > north on a 6/12 roof and treats east and west alike", () => {
    const south = calculateSolarTilt(inputAt(40));
    const table = south.azimuthTable;
    expect(table.map((row) => row.label)).toEqual([
      "South",
      "Southeast / Southwest",
      "East / West",
      "Northeast / Northwest",
      "North",
    ]);
    expect(table.map((row) => row.bearingsDeg)).toEqual([[180], [135, 225], [90, 270], [45, 315], [0]]);
    for (let i = 1; i < table.length; i += 1) {
      expect(table[i].capturePct).toBeLessThan(table[i - 1].capturePct);
      expect(table[i].lossVsIdealPct).toBeGreaterThan(table[i - 1].lossVsIdealPct);
    }
    expect(table[0].lossVsIdealPct).toBe(0);
    // Field data and PVWatts put due-east/west roofs roughly 12–22% under a south-facing one.
    expect(table[2].lossVsIdealPct).toBeGreaterThan(10);
    expect(table[2].lossVsIdealPct).toBeLessThan(25);
    expect(table[1].lossVsIdealPct).toBeLessThan(8);

    const east = calculateSolarTilt(inputAt(40, { azimuthDeg: 90 }));
    const west = calculateSolarTilt(inputAt(40, { azimuthDeg: 270 }));
    expect(east.array.capturePct).toBe(west.array.capturePct);
    expect(east.array.capturePct).toBe(table[2].capturePct);
    expect(east.array.azimuthLossPct).toBe(table[2].lossVsIdealPct);
    expect(east.array.facing).toBe("East");
    expect(east.energy.deltaKwh).toBeLessThan(south.energy.deltaKwh);
    // A plane turned away from the equator wants a flatter tilt than one facing it.
    expect(east.array.bestTiltForAzimuthDeg).toBeLessThan(south.fixed.tiltDeg);
    expect(east.array.bestTiltForAzimuthCapturePct).toBeGreaterThanOrEqual(east.array.capturePct);
  });

  it("flips the table for the Southern Hemisphere", () => {
    const sydney = calculateSolarTilt(inputAt(-33.87));
    expect(sydney.azimuthTable.map((row) => row.label)).toEqual([
      "North",
      "Northeast / Northwest",
      "East / West",
      "Southeast / Southwest",
      "South",
    ]);
    expect(sydney.azimuthTable[0].bearingsDeg).toEqual([0]);
    const northFacing = calculateSolarTilt(inputAt(-33.87, { azimuthDeg: 0 }));
    const southFacing = calculateSolarTilt(inputAt(-33.87, { azimuthDeg: 180 }));
    expect(northFacing.array.azimuthLossPct).toBe(0);
    expect(southFacing.array.capturePct).toBeLessThan(northFacing.array.capturePct - 20);
    const mirrored = calculateSolarTilt(inputAt(33.87, { azimuthDeg: 180 }));
    expect(northFacing.array.capturePct).toBeCloseTo(mirrored.array.capturePct, 0);
  });
});

describe("12-month breakdown", () => {
  it("returns twelve months with steeper winter tilts and capture never above 100%", () => {
    const r = calculateSolarTilt(inputAt(40));
    expect(r.monthly).toHaveLength(12);
    expect(r.monthly.map((m) => m.label).join(" ")).toBe("Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec");
    const byLabel = Object.fromEntries(r.monthly.map((m) => [m.label, m]));
    expect(byLabel.Dec.optimalTiltDeg).toBeGreaterThan(byLabel.Mar.optimalTiltDeg);
    expect(byLabel.Mar.optimalTiltDeg).toBeGreaterThan(byLabel.Jun.optimalTiltDeg);
    expect(byLabel.Jun.noonElevationDeg).toBeCloseTo(73.1, 0);
    expect(byLabel.Dec.noonElevationDeg).toBeCloseTo(27, 0);
    let share = 0;
    for (const m of r.monthly) {
      expect(m.fixedCapturePct).toBeLessThanOrEqual(100);
      expect(m.fixedCapturePct).toBeGreaterThan(70);
      expect(m.arrayCapturePct).toBeLessThanOrEqual(100);
      expect(m.relativeOutputPct).toBeLessThanOrEqual(100);
      expect(m.optimalTiltDeg).toBeGreaterThanOrEqual(0);
      expect(m.optimalTiltDeg).toBeLessThanOrEqual(90);
      share += m.shareOfAnnualPct;
    }
    expect(share).toBeCloseTo(100, 0);
    expect(Math.max(...r.monthly.map((m) => m.relativeOutputPct))).toBe(100);
    // The year-round tilt is nearly ideal at the equinoxes and weakest at the solstices.
    expect(byLabel.Mar.fixedCapturePct).toBeGreaterThan(byLabel.Dec.fixedCapturePct);
    expect(byLabel.Sep.fixedCapturePct).toBeGreaterThan(byLabel.Jun.fixedCapturePct);
  });
});

describe("Ground-mount inter-row spacing", () => {
  it("matches the textbook winter-solstice noon formula gap = L·sin(tilt) / tan(elevation)", () => {
    const r = calculateRowSpacing({ latitudeDeg: 40, tiltDeg: 30, panelLengthM: 2 });
    const noon = r.cases[0];
    expect(r.panelHeightM).toBeCloseTo(1, 2);
    expect(r.panelFootprintM).toBeCloseTo(1.73, 2);
    expect(r.winterSolsticeNoonElevationDeg).toBeCloseTo(26.6, 1);
    expect(noon.id).toBe("noon");
    expect(noon.sunElevationDeg).toBeCloseTo(26.6, 1);
    const expectedGap = (2 * Math.sin(30 * DEG)) / Math.tan(26.55 * DEG);
    expect(noon.gapM).toBeCloseTo(expectedGap, 2);
    expect(noon.rowPitchM).toBeCloseTo(2 * Math.cos(30 * DEG) + expectedGap, 2);
    expect(noon.groundCoverageRatio).toBeCloseTo(2 / (2 * Math.cos(30 * DEG) + expectedGap), 2);
  });

  it("widens the gap for longer shade-free windows using the sun's azimuth", () => {
    const r = calculateRowSpacing({ latitudeDeg: 35, tiltDeg: 25, panelLengthM: 2 });
    const [noon, fourHour, sixHour] = r.cases;
    expect(fourHour.gapM!).toBeGreaterThan(noon.gapM!);
    expect(sixHour.gapM!).toBeGreaterThan(fourHour.gapM!);
    expect(sixHour.groundCoverageRatio!).toBeLessThan(noon.groundCoverageRatio!);

    // Independent check at 9 am / 3 pm solar time (hour angle 45°) via elevation and azimuth.
    const elevation = sunElevationDeg(35, -23.45, 45);
    const sinAz = (Math.cos(-23.45 * DEG) * Math.sin(45 * DEG)) / Math.cos(elevation * DEG);
    const cosAz = Math.sqrt(1 - sinAz * sinAz);
    const expected = (2 * Math.sin(25 * DEG) * cosAz) / Math.tan(elevation * DEG);
    expect(sixHour.sunElevationDeg).toBeCloseTo(elevation, 1);
    expect(sixHour.gapM).toBeCloseTo(expected, 2);

    // Mirrored hemisphere, same spacing
    expect(calculateRowSpacing({ latitudeDeg: -35, tiltDeg: 25, panelLengthM: 2 }).cases).toEqual(r.cases);
  });

  it("handles flat arrays, scaling, and polar-winter sun that is too low to design for", () => {
    const flat = calculateRowSpacing({ latitudeDeg: 40, tiltDeg: 0, panelLengthM: 2 });
    expect(flat.cases[0]).toMatchObject({ gapM: 0, rowPitchM: 2, groundCoverageRatio: 1 });

    const one = calculateRowSpacing({ latitudeDeg: 40, tiltDeg: 30, panelLengthM: 1 });
    const three = calculateRowSpacing({ latitudeDeg: 40, tiltDeg: 30, panelLengthM: 3 });
    expect(three.cases[0].gapM! / one.cases[0].gapM!).toBeCloseTo(3, 1);

    const arctic = calculateRowSpacing({ latitudeDeg: 65, tiltDeg: 45, panelLengthM: 2 });
    expect(arctic.winterSolsticeNoonElevationDeg).toBeCloseTo(1.6, 1);
    for (const c of arctic.cases) {
      expect(c).toMatchObject({ gapM: null, rowPitchM: null, groundCoverageRatio: null });
    }
    const nordic = calculateRowSpacing({ latitudeDeg: 60, tiltDeg: 45, panelLengthM: 2 });
    expect(nordic.cases[0].gapM).toBeGreaterThan(10);
    expect(nordic.cases[2].gapM).toBeNull();
  });

  it("uses the optimal tilt for rows unless a row tilt is supplied", () => {
    const auto = calculateSolarTilt(inputAt(40));
    expect(auto.rowSpacing.tiltDeg).toBe(auto.fixed.tiltDeg);
    const manual = calculateSolarTilt(inputAt(40, { rowTiltDeg: 20, panelLengthM: 2.3 }));
    expect(manual.rowSpacing.tiltDeg).toBe(20);
    expect(manual.rowSpacing.panelLengthM).toBe(2.3);
    expect(manual.rowSpacing.cases[0].gapM!).toBeLessThan(
      calculateRowSpacing({ latitudeDeg: 40, tiltDeg: 33.5, panelLengthM: 2.3 }).cases[0].gapM!,
    );
  });
});

describe("Clear-sky irradiance model", () => {
  it("attenuates the beam with air mass and goes dark below the horizon", () => {
    expect(clearSkyBeamKwM2(1)).toBeCloseTo(1.353 * 0.7, 2); // sun overhead, air mass 1
    expect(clearSkyBeamKwM2(0.5)).toBeLessThan(clearSkyBeamKwM2(1));
    expect(clearSkyBeamKwM2(0.05)).toBeLessThan(0.4);
    expect(clearSkyBeamKwM2(0)).toBe(0);
    expect(clearSkyBeamKwM2(-0.2)).toBe(0);
  });
});

describe("City presets", () => {
  it("ships 50+ unique US and international cities inside the supported latitude band", () => {
    expect(TILT_CITIES.length).toBeGreaterThanOrEqual(100);
    expect(new Set(TILT_CITIES.map((c) => c.id)).size).toBe(TILT_CITIES.length);
    for (const city of TILT_CITIES) {
      expect(city.id).toMatch(/^[a-z0-9-]{3,40}$/);
      expect(Math.abs(city.latitudeDeg)).toBeLessThanOrEqual(65);
      expect(city.region === "us").toBe(Boolean(city.stateCode));
    }
    expect(TILT_CITIES.filter((c) => c.region !== "us").length).toBeGreaterThanOrEqual(50);
    expect(TILT_CITIES.filter((c) => c.latitudeDeg < 0).length).toBeGreaterThanOrEqual(12);
    expect(findTiltCity(DEFAULT_TILT_CITY_ID)).toMatchObject({ name: "Los Angeles", stateCode: "CA", latitudeDeg: 34.05 });
    expect(findTiltCity("sydney")).toMatchObject({ latitudeDeg: -33.87, region: "oceania" });
    expect(findTiltCity("atlantis")).toBeNull();
    expect(findTiltCity(null)).toBeNull();
    expect(formatLatitude(-33.87)).toBe("33.87° S");
    expect(formatLatitude(40.71)).toBe("40.71° N");
    expect(formatLatitude(0)).toBe("0.00°");
  });

  it("maps every US state and DC to a preset city for home-profile handoffs", () => {
    for (const state of ALL_STATES) {
      const city = findTiltCityForState(state.code);
      expect(city, state.code).not.toBeNull();
      expect(city!.stateCode).toBe(state.code);
    }
    expect(findTiltCityForState("tx")!.name).toBe("Houston");
    expect(findTiltCityForState("ZZ")).toBeNull();
    expect(findTiltCityForState(undefined)).toBeNull();
  });
});

describe("Tilt studio state, shareable URLs & handoff parsing", () => {
  it("defaults to Los Angeles with California's EIA rate and NREL sun hours", () => {
    const ca = getStateBenchmark("CA");
    expect(buildDefaultSolarTiltState()).toMatchObject({
      cityId: "los-angeles-ca",
      latitudeDeg: 34.05,
      mount: "roof",
      azimuthDeg: 180,
      electricityRateCentsKwh: ca.electricityCentsKwh,
      peakSunHours: ca.peakSunHours,
      rowTiltDeg: null,
      lengthUnit: "m",
    });
    expect(buildDefaultSolarTiltState("sydney")).toMatchObject({
      latitudeDeg: -33.87,
      azimuthDeg: 0,
      electricityRateCentsKwh: GENERIC_RATE_CENTS_KWH,
      peakSunHours: GENERIC_PEAK_SUN_HOURS,
    });
    expect(buildDefaultSolarTiltState("not-a-city").cityId).toBe("los-angeles-ca");
  });

  it("loads state benchmarks for US cities and never carries them abroad untouched", () => {
    const base = buildDefaultSolarTiltState();
    const tx = getStateBenchmark("TX");
    const houston = applyTiltCity(base, "houston-tx");
    expect(houston).toMatchObject({
      cityId: "houston-tx",
      latitudeDeg: 29.76,
      electricityRateCentsKwh: tx.electricityCentsKwh,
      peakSunHours: tx.peakSunHours,
      azimuthDeg: 180,
    });

    const london = applyTiltCity(houston, "london");
    expect(london).toMatchObject({
      latitudeDeg: 51.51,
      electricityRateCentsKwh: GENERIC_RATE_CENTS_KWH,
      peakSunHours: GENERIC_PEAK_SUN_HOURS,
    });

    // Values the homeowner typed themselves survive a move abroad
    const custom = applyTiltCity({ ...houston, electricityRateCentsKwh: 31.5, peakSunHours: 3.1 }, "berlin");
    expect(custom).toMatchObject({ electricityRateCentsKwh: 31.5, peakSunHours: 3.1 });
    expect(applyTiltCity(base, "nowhere")).toBe(base);
  });

  it("mirrors the roof's bearing when the hemisphere flips and drops the city on manual latitude", () => {
    const southWest = { ...buildDefaultSolarTiltState(), azimuthDeg: 225 };
    const sydney = applyTiltCity(southWest, "sydney");
    expect(sydney.azimuthDeg).toBe(315); // still 45° west of the equator-facing ideal
    expect(azimuthOffsetDeg(sydney.azimuthDeg, sydney.latitudeDeg)).toBe(45);

    const manual = applyTiltLatitude(southWest, 47.123456);
    expect(manual).toMatchObject({ cityId: null, latitudeDeg: 47.12, azimuthDeg: 225 });
    expect(applyTiltLatitude(southWest, -200).latitudeDeg).toBe(-65);
    expect(applyTiltLatitude(southWest, Number.NaN).latitudeDeg).toBe(34.05);
  });

  it("round-trips shareable URL state and clamps fuzzed params", () => {
    const state = {
      ...applyTiltCity(buildDefaultSolarTiltState(), "melbourne"),
      mount: "ground" as const,
      roofPitchDeg: 33.7,
      azimuthDeg: 45,
      systemSizeKw: 9.6,
      electricityRateCentsKwh: 28.5,
      peakSunHours: 4.4,
      panelLengthM: 2.28,
      lengthUnit: "ft" as const,
      rowTiltDeg: 25,
    };
    const params = serializeSolarTiltToParams(state);
    expect(params.get("city")).toBe("melbourne");
    expect(params.get("lat")).toBe("-37.81");
    expect(parseSolarTiltFromParams(params)).toEqual(state);

    // Standard pitches survive a share link exactly, so the pitch picker still shows 6/12
    const sixTwelve = serializeSolarTiltToParams(buildDefaultSolarTiltState());
    expect(sixTwelve.get("pitch")).toBe("26.57");
    expect(parseSolarTiltFromParams(sixTwelve)).toEqual(buildDefaultSolarTiltState());

    const manual = applyTiltLatitude(state, -12.5);
    const manualParams = serializeSolarTiltToParams(manual);
    expect(manualParams.has("city")).toBe(false);
    expect(parseSolarTiltFromParams(manualParams)).toEqual(manual);

    // A city param with a different latitude keeps the explicit latitude and drops the preset
    const overridden = parseSolarTiltFromParams(new URLSearchParams("city=melbourne&lat=10"));
    expect(overridden).toMatchObject({ cityId: null, latitudeDeg: 10, azimuthDeg: 180 });

    // A bare southern latitude still faces the equator
    expect(parseSolarTiltFromParams(new URLSearchParams("lat=-30"))).toMatchObject({ latitudeDeg: -30, azimuthDeg: 0 });

    const fuzzed = parseSolarTiltFromParams(
      new URLSearchParams("lat=999&pitch=-40&az=725&kw=1e9&rate=abc&psh=-1&len=99&mount=<script>&unit=yd&rtilt=400&city=%00"),
    );
    expect(fuzzed).toMatchObject({
      cityId: null,
      latitudeDeg: 65,
      mount: "roof",
      roofPitchDeg: 0,
      azimuthDeg: 5,
      systemSizeKw: 100,
      electricityRateCentsKwh: getStateBenchmark("CA").electricityCentsKwh,
      peakSunHours: 1,
      panelLengthM: 6,
      lengthUnit: "m",
      rowTiltDeg: 80,
    });
  });

  it("merges a Solar Payback → Tilt handoff without touching the roof geometry", () => {
    const current = { ...buildDefaultSolarTiltState(), roofPitchDeg: 33.69, azimuthDeg: 225 };
    const next = applySolarTiltHandoffParams(current, new URLSearchParams("st=tx&kw=9.84&rate=15.91&from=solar"));
    expect(next).toMatchObject({
      cityId: "houston-tx",
      latitudeDeg: 29.76,
      systemSizeKw: 9.84,
      electricityRateCentsKwh: 15.91,
      peakSunHours: getStateBenchmark("TX").peakSunHours,
      roofPitchDeg: 33.69,
      azimuthDeg: 225,
    });

    // Same state: keep the homeowner's chosen city rather than snapping to the state's primary one
    const sanDiego = applyTiltCity(buildDefaultSolarTiltState(), "san-diego-ca");
    expect(applySolarTiltHandoffParams(sanDiego, new URLSearchParams("st=CA&kw=6")).cityId).toBe("san-diego-ca");

    const guarded = applySolarTiltHandoffParams(current, new URLSearchParams("st=ZZ&kw=-4&rate=NaN"));
    expect(guarded).toMatchObject({
      cityId: "los-angeles-ca",
      systemSizeKw: 0.5,
      electricityRateCentsKwh: current.electricityRateCentsKwh,
    });
  });
});

describe("Review hardening: typed latitude, URL keys and diagram bounds", () => {
  it("flips to the Southern Hemisphere when a negative latitude is typed", () => {
    expect(resolveTypedLatitudeDeg(34.05, "-33.87")).toBe(-33.87);
    expect(resolveTypedLatitudeDeg(-33.87, "-12")).toBe(-12);
    // Unsigned entries keep whichever hemisphere is selected
    expect(resolveTypedLatitudeDeg(34.05, "41.9")).toBe(41.9);
    expect(resolveTypedLatitudeDeg(-33.87, "41.9")).toBe(-41.9);
    expect(resolveTypedLatitudeDeg(34.05, " 12.5 ")).toBe(12.5);
    // Blank or unfinished text leaves the latitude (and hemisphere) alone
    for (const midEdit of ["", "   ", "-", ".", "abc"]) {
      expect(resolveTypedLatitudeDeg(-33.87, midEdit), JSON.stringify(midEdit)).toBeNull();
      expect(resolveTypedLatitudeDeg(34.05, midEdit), JSON.stringify(midEdit)).toBeNull();
    }
    // "0" on the way to "0.5" must not bounce a southern roof to 0° N
    expect(resolveTypedLatitudeDeg(-33.87, "0")).toBeNull();
    expect(resolveTypedLatitudeDeg(-33.87, "0.")).toBeNull();
    expect(resolveTypedLatitudeDeg(-33.87, "-0")).toBeNull();
    expect(resolveTypedLatitudeDeg(-33.87, "0.5")).toBe(-0.5);
    expect(resolveTypedLatitudeDeg(34.05, "0")).toBe(0);

    // End to end through the state reducer: the roof keeps its bearing relative to the equator
    const northWest = { ...buildDefaultSolarTiltState(), azimuthDeg: 225 };
    const typed = resolveTypedLatitudeDeg(northWest.latitudeDeg, "-37.81");
    const south = applyTiltLatitude(northWest, typed!);
    expect(south).toMatchObject({ cityId: null, latitudeDeg: -37.81, azimuthDeg: 315 });
    expect(calculateSolarTilt(south)).toMatchObject({ hemisphere: "S", idealFacing: "North" });
    // Out-of-range entries are still clamped by the reducer
    expect(applyTiltLatitude(northWest, resolveTypedLatitudeDeg(34.05, "-88")!).latitudeDeg).toBe(-65);
  });

  it("lists every shareable URL key, including unit, so any share link hydrates", () => {
    expect(SOLAR_TILT_URL_KEYS).toContain("unit");
    const full = serializeSolarTiltToParams({
      ...buildDefaultSolarTiltState("melbourne"),
      lengthUnit: "ft",
      rowTiltDeg: 20,
    });
    for (const key of full.keys()) {
      expect(SOLAR_TILT_URL_KEYS as readonly string[], key).toContain(key);
    }
    expect(parseSolarTiltFromParams(new URLSearchParams("unit=ft")).lengthUnit).toBe("ft");
  });

  it("keeps every sun glyph and label inside the diagram viewBox for any tilt, including 90°", () => {
    const cases: Array<{ summer: number; equinox: number; winter: number; poleward: boolean }> = [];
    for (let lat = 0; lat <= 65; lat += 2.5) {
      cases.push({
        summer: 90 - Math.abs(lat - 23.45),
        equinox: 90 - lat,
        winter: 90 - lat - 23.45,
        poleward: lat < 23.45,
      });
    }
    // Direct renders outside the calculator: every sun overhead, on the horizon, or garbage
    cases.push({ summer: 90, equinox: 90, winter: 90, poleward: false });
    cases.push({ summer: 90, equinox: 90, winter: 90, poleward: true });
    cases.push({ summer: 0, equinox: 0, winter: 0, poleward: true });
    cases.push({ summer: 400, equinox: -50, winter: Number.NaN, poleward: false });

    let checked = 0;
    for (const compact of [true, false]) {
      for (const sunCase of cases) {
        for (const tilt of [0, 10, 25, 33.5, 45, 60, 75, 85, 90, 120, -20, Number.NaN]) {
          const g = computeTiltDiagramGeometry(
            {
              panelTiltDeg: tilt,
              summerNoonElevationDeg: sunCase.summer,
              equinoxNoonElevationDeg: sunCase.equinox,
              winterNoonElevationDeg: sunCase.winter,
              summerSunPolewardOfZenith: sunCase.poleward,
            },
            compact,
          );
          const { width, height, smallFont, fontSize } = g.layout;
          const halo = g.glyphRadius + 4;
          const where = `compact=${compact} tilt=${tilt} ${JSON.stringify(sunCase)}`;
          expect(g.tiltDeg, where).toBeGreaterThanOrEqual(0);
          expect(g.tiltDeg, where).toBeLessThanOrEqual(90);
          expect(g.sunRadius, where).toBeGreaterThan(g.layout.panelLength / 2);
          expect(g.suns.map((sun) => sun.id)).toEqual(["summer", "equinox", "winter"]);
          for (const sun of g.suns) {
            for (const value of [sun.x, sun.y, sun.labelX, sun.labelY]) expect(Number.isFinite(value), where).toBe(true);
            // glyph and halo
            expect(sun.x - halo, where).toBeGreaterThanOrEqual(0);
            expect(sun.x + halo, where).toBeLessThanOrEqual(width);
            expect(sun.y - halo, where).toBeGreaterThanOrEqual(0);
            expect(sun.y, where).toBeLessThanOrEqual(g.layout.groundY);
            // two-line label box: caption above the baseline, value one line below it
            expect(sun.labelX - g.labelHalfWidth, where).toBeGreaterThanOrEqual(0);
            expect(sun.labelX + g.labelHalfWidth, where).toBeLessThanOrEqual(width);
            expect(sun.labelY - smallFont, where).toBeGreaterThanOrEqual(0);
            expect(sun.labelY + fontSize + 1, where).toBeLessThanOrEqual(height);
            checked += 1;
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(1500);

    // Ordinary roofs are untouched by the clamp: suns sit at the full design radius
    const regular = computeTiltDiagramGeometry(
      { panelTiltDeg: 29, summerNoonElevationDeg: 79.4, equinoxNoonElevationDeg: 56, winterNoonElevationDeg: 32.5, summerSunPolewardOfZenith: false },
      false,
    );
    expect(regular.sunRadius).toBe(regular.layout.sunRadius);
    const summer = regular.suns[0];
    expect(summer.labelX).toBeCloseTo(summer.x, 6);
    // A vertical panel under an overhead sun pulls the suns in instead of clipping the label
    const vertical = computeTiltDiagramGeometry(
      { panelTiltDeg: 90, summerNoonElevationDeg: 90, equinoxNoonElevationDeg: 66.55, winterNoonElevationDeg: 43.1, summerSunPolewardOfZenith: false },
      false,
    );
    expect(vertical.sunRadius).toBeLessThan(vertical.layout.sunRadius);
  });
});
