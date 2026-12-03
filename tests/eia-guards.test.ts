import { describe, expect, it } from "vitest";
import {
  checkFeedFreshness,
  FEED_BOUNDS,
  isPropaneHeatingSeason,
  isSpikeRejected,
  isWithinBounds,
} from "../scripts/eia-guards";

describe("Weekly EIA refresh data guards", () => {
  it("validates bounds and time-scaled spike rejection", () => {
    expect(isWithinBounds(18.17, FEED_BOUNDS.electricityCentsKwh)).toBe(true);
    expect(isWithinBounds(120, FEED_BOUNDS.electricityCentsKwh)).toBe(false);

    const now = Date.parse("2026-12-03T12:00:00Z");
    expect(isSpikeRejected(4.5, 2.8, "2026-11-30", now)).toBe(true); // +60% in 3 days rejected
    expect(isSpikeRejected(3.05, 2.8, "2026-11-30", now)).toBe(false); // +9% normal move accepted
  });

  it("detects heating season and flags stale feeds", () => {
    expect(isPropaneHeatingSeason(new Date("2026-12-03T00:00:00Z"))).toBe(true);
    expect(isPropaneHeatingSeason(new Date("2026-07-15T00:00:00Z"))).toBe(false);
    expect(isPropaneHeatingSeason(new Date("2026-10-10T00:00:00Z"))).toBe(false);
    expect(isPropaneHeatingSeason(new Date("2026-10-15T00:00:00Z"))).toBe(true);

    const now = Date.parse("2026-12-03T12:00:00Z");
    expect(
      checkFeedFreshness(
        {
          electricityPeriodIso: "2026-09-28",
          propaneReportIso: "2026-11-30",
          natGasPeriodIso: "2026-09-28",
        },
        now,
      ),
    ).toEqual([]);

    const stale = checkFeedFreshness(
      {
        electricityPeriodIso: "2025-01-28",
        propaneReportIso: "2026-10-01",
        natGasPeriodIso: "2026-09-28",
      },
      now,
    );
    expect(stale.length).toBeGreaterThanOrEqual(2);
  });
});
