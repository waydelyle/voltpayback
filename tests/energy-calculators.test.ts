import { describe, expect, it } from "vitest";
import { calculateBatterySizing, DEFAULT_BACKUP_LOADS } from "@/lib/energy/battery-backup";
import { calculateEvChargerCost } from "@/lib/energy/ev-charger";
import { calculateHeatPumpComparison } from "@/lib/energy/heat-pump";
import { getPropaneRegion, getStateBenchmark } from "@/lib/energy/benchmarks";
import { calculatePropaneMetrics, NFPA_SAFE_FILL_MAX_PCT, PROPANE_BTU_PER_GALLON } from "@/lib/energy/propane";

describe("Battery backup sizing engine", () => {
  it("sizes whole-home larger than critical loads and accounts for RTE in TOU spread", () => {
    const critical = calculateBatterySizing({
      scope: "critical-loads",
      selectedLoadIds: DEFAULT_BACKUP_LOADS.filter((l) => l.defaultCritical).map((l) => l.id),
      autonomyDays: 1,
      pairedSolarKw: 0,
      usableDodPct: 90,
      roundTripEfficiencyPct: 90,
      touPeakCentsKwh: 50,
      touOffPeakCentsKwh: 18,
      installedCostPerKwhUsd: 1050,
      utilityBatteryRebateUsd: 0,
    });
    const whole = calculateBatterySizing({
      scope: "whole-home",
      selectedLoadIds: DEFAULT_BACKUP_LOADS.filter((l) => l.defaultWholeHome).map((l) => l.id),
      autonomyDays: 1.5,
      pairedSolarKw: 0,
      usableDodPct: 90,
      roundTripEfficiencyPct: 90,
      touPeakCentsKwh: 50,
      touOffPeakCentsKwh: 18,
      installedCostPerKwhUsd: 1050,
      utilityBatteryRebateUsd: 0,
    });

    expect(whole.recommendedNameplateKwh).toBeGreaterThan(critical.recommendedNameplateKwh);
    expect(whole.peakSurgeKw).toBeGreaterThan(critical.peakSurgeKw);
    // 50 - (18 / 0.90) = 30.0c/kWh exact RTE-adjusted arbitrage spread
    expect(critical.touEffectiveSpreadCents).toBeCloseTo(30.0, 2);
    expect(critical.touHourlyProfile).toHaveLength(24);
    // P1-1: TOU arbitrage is capped by 4-9 PM peak window load (35% of whole-home daily kWh)
    expect(critical.dailyArbitrageKwh).toBeLessThanOrEqual(critical.peakWindowLoadKwh);
    expect(whole.dailyArbitrageKwh).toBeLessThanOrEqual(whole.peakWindowLoadKwh);
    const chartDischarged = critical.touHourlyProfile.reduce((sum, h) => sum + Math.max(0, h.batteryKw), 0);
    expect(chartDischarged).toBeCloseTo(critical.dailyArbitrageKwh, 1);
  });
});

describe("Propane 80% safe-fill & BTU engine", () => {
  it("enforces NFPA 58 80% max fill even if caller requests 100%", () => {
    const res = calculatePropaneMetrics({
      pricePerGallonUsd: 3.0,
      tankSizeGallons: 500,
      currentGaugePct: 20,
      targetFillPct: 100,
      homeSqft: 2000,
      climateZone: "cold",
      furnaceAfuePct: 85,
      electricityCentsKwh: 18,
      comparisonHeatPumpCop: 2.7,
    });
    expect(res.effectiveTargetPct).toBe(NFPA_SAFE_FILL_MAX_PCT);
    expect(res.safeFillCapacityGallons).toBe(400);
    expect(res.gallonsNeeded).toBe(300); // (80% - 20%) of 500 gal
    expect(res.fillCostUsd).toBe(900);
    // Exact $/MMBtu: 3.00 / (91500 * 0.85) * 1,000,000 = 38.57
    const expectedMmbtu = (3.0 / (PROPANE_BTU_PER_GALLON * 0.85)) * 1_000_000;
    expect(res.deliveredCostPerMmbtuUsd).toBeCloseTo(expectedMmbtu, 1);

    // P1-4: West Coast PADD 5 is transparently marked as an estimate
    expect(getPropaneRegion("PADD_5").isEstimate).toBe(true);
    expect(getStateBenchmark("CA").propaneSource).toBe("baseline-estimate");
    expect(getStateBenchmark("HI").propaneUsdGal).toBeGreaterThan(4.0);
  });
});

describe("Level 2 EV charger cost & gas comparison engine", () => {
  it("applies NEC 625.41 80% continuous rule and computes EV vs gas savings", () => {
    const res = calculateEvChargerCost({
      stateCode: "TX",
      electricityCentsKwh: 16.0,
      touOffPeakDiscountPct: 25,
      circuitTier: "60a-48a",
      wireRunFeet: 40,
      needsTrenching: false,
      trenchFeet: 0,
      panelUpgrade: "load-management",
      hardwareTier: "mid",
      utilityRebateUsd: 250,
      annualMiles: 12_000,
      evEfficiencyMiPerKwh: 3.4,
      gasMpg: 28,
      gasPricePerGalUsd: 3.5,
    });
    expect(res.powerKw).toBeCloseTo(11.52, 2);
    expect(res.effectiveEvRateCentsKwh).toBeCloseTo(12.0, 2);
    expect(res.breakdown.panelWorkUsd).toBe(950);
    expect(res.evCostPerMileCents).toBeLessThan(res.gasCostPerMileCents);
    expect(res.annualFuelSavingsUsd).toBeGreaterThan(800);
  });
});

describe("Heat pump COP vs gas & propane AFUE engine", () => {
  it("converts HSPF2 to seasonal COP and computes exact delivered $/MMBtu", () => {
    const res = calculateHeatPumpComparison({
      stateCode: "OH",
      homeSqft: 2000,
      climateZone: "moderate",
      insulation: "average",
      electricityCentsKwh: 18.0,
      natGasUsdTherm: 1.5,
      propaneUsdGal: 3.2,
      heatPumpHspf2: 10.236, // 10.236 / 3.412 = 3.00 exact COP in moderate zone
      gasFurnaceAfuePct: 80,
      propaneFurnaceAfuePct: 85,
      heatPumpUpgradeCostUsd: 14_000,
      stateUtilityRebateUsd: 2000,
    });
    expect(res.seasonalCop).toBeCloseTo(3.0, 2);
    // HP $/MMBtu = 0.18 / (3412 * 3) * 1e6 = 17.58
    expect(res.costPerMmbtuUsd.heatPump).toBeCloseTo(17.58, 1);
    // Gas $/MMBtu = 1.50 / (100000 * 0.80) * 1e6 = 18.75
    expect(res.costPerMmbtuUsd.natGas).toBeCloseTo(18.75, 1);
    expect(res.lowestOperatingCostFuel).toBe("heat-pump");
    expect(res.annualSavingsVsPropaneUsd).toBeGreaterThan(1000);
  });
});
