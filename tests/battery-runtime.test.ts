import { describe, expect, it } from "vitest";
import {
  BATTERY_CHEMISTRIES,
  buildCommonBatteryReferenceTable,
  buildDefaultBatteryRuntimeInput,
  calculateBatteryRuntime,
  computeBankConfiguration,
  computePeukertFactor,
  DEVICE_LOAD_PRESETS,
  formatCRate,
  formatRuntime,
  parseBatteryRuntimeParams,
  serializeBatteryRuntimeParams,
} from "@/lib/energy/battery-runtime";

describe("Peukert battery runtime & amp-hour engine", () => {
  it("defines exact chemistry presets for LiFePO4, AGM, Flooded, and NMC", () => {
    expect(BATTERY_CHEMISTRIES.lifepo4.peukertExponent).toBe(1.03);
    expect(BATTERY_CHEMISTRIES.lifepo4.defaultDodPct).toBeGreaterThanOrEqual(80);
    expect(BATTERY_CHEMISTRIES.lifepo4.defaultDodPct).toBeLessThanOrEqual(90);

    expect(BATTERY_CHEMISTRIES.agm.defaultDodPct).toBe(50);
    expect(BATTERY_CHEMISTRIES.agm.peukertExponent).toBe(1.15);

    expect(BATTERY_CHEMISTRIES.flooded.defaultDodPct).toBe(50);
    expect(BATTERY_CHEMISTRIES.flooded.peukertExponent).toBe(1.2);

    expect(BATTERY_CHEMISTRIES.nmc.defaultDodPct).toBe(80);
    expect(BATTERY_CHEMISTRIES.nmc.peukertExponent).toBe(1.05);
  });

  it("returns Peukert factor 1.0 at or below the C20 reference current and derates strictly above it", () => {
    // 100Ah @ C20 => I_ref = 5A
    expect(computePeukertFactor(100, 5, 1.2, 20)).toBeCloseTo(1.0, 6);
    expect(computePeukertFactor(100, 2, 1.2, 20)).toBeCloseTo(1.0, 6); // capped at nominal capacity

    // At 50A (0.5C = 10x I_ref) with k=1.20: (5/50)^0.20 = 0.1^0.20 = 0.630957...
    expect(computePeukertFactor(100, 50, 1.2, 20)).toBeCloseTo(Math.pow(0.1, 0.2), 5);
    // LiFePO4 (k=1.03) retains far more capacity than Flooded (k=1.20) at the same 50A draw
    expect(computePeukertFactor(100, 50, 1.03, 20)).toBeGreaterThan(
      computePeukertFactor(100, 50, 1.2, 20),
    );
  });

  it("matches exact direct DC runtime math in both Watts and Amps modes", () => {
    // 12V 100Ah LiFePO4 (85% DoD => 85Ah / 1020Wh usable) at exactly C20 (5A / 60W DC)
    const byWatts = calculateBatteryRuntime({
      ...buildDefaultBatteryRuntimeInput(),
      chemistry: "lifepo4",
      dodPct: 85,
      systemVoltage: 12,
      capacityUnit: "ah",
      capacityAh: 100,
      loadMode: "dc",
      dcInputUnit: "watts",
      dcLoadWatts: 60,
    });
    const byAmps = calculateBatteryRuntime({
      ...buildDefaultBatteryRuntimeInput(),
      chemistry: "lifepo4",
      dodPct: 85,
      systemVoltage: 12,
      capacityUnit: "ah",
      capacityAh: 100,
      loadMode: "dc",
      dcInputUnit: "amps",
      dcLoadAmps: 5,
    });

    expect(byWatts.totalBatteryDcAmps).toBeCloseTo(5.0, 4);
    expect(byWatts.peukertFactor).toBeCloseTo(1.0, 4);
    expect(byWatts.peukertUsableWh).toBeCloseTo(1020, 1);
    expect(byWatts.runtimeHours).toBeCloseTo(17.0, 2); // 85Ah / 5A = 17h exact
    expect(byWatts.runtimeFormatted).toBe("17h 00m");
    expect(byWatts.cRate).toBeCloseTo(0.05, 3);

    expect(byAmps.runtimeHours).toBeCloseTo(byWatts.runtimeHours, 4);
    expect(byAmps.totalBatteryDcWatts).toBeCloseTo(60, 2);
  });

  it("computes AC inverter conversion loss and standby idle draw accurately", () => {
    // 12V 100Ah LiFePO4 (85% DoD), 180W AC load at 90% inverter eff + 20W idle
    // DC draw = (180 / 0.90) + 20 = 200 + 20 = 220W => 18.333A
    const res = calculateBatteryRuntime({
      ...buildDefaultBatteryRuntimeInput(),
      chemistry: "lifepo4",
      dodPct: 85,
      systemVoltage: 12,
      capacityUnit: "ah",
      capacityAh: 100,
      loadMode: "ac-inverter",
      acLoadWatts: 180,
      inverterEfficiencyPct: 90,
      inverterIdleWatts: 20,
    });

    expect(res.inverterActive).toBe(true);
    expect(res.inverterConversionLossWatts).toBeCloseTo(20, 1);
    expect(res.inverterIdleWattsApplied).toBeCloseTo(20, 1);
    expect(res.totalBatteryDcWatts).toBeCloseTo(220, 1);
    expect(res.totalBatteryDcAmps).toBeCloseTo(220 / 12, 2);
    expect(res.peukertCapacityLossPct).toBeGreaterThan(0);
    expect(res.runtimeHours).toBeLessThan(res.linearRuntimeHours);
  });

  it("still accounts for inverter standby draw when AC load is 0W in AC inverter mode", () => {
    const idleOnly = calculateBatteryRuntime({
      ...buildDefaultBatteryRuntimeInput(),
      chemistry: "lifepo4",
      dodPct: 85,
      systemVoltage: 12,
      capacityUnit: "ah",
      capacityAh: 100,
      loadMode: "ac-inverter",
      acLoadWatts: 0,
      inverterEfficiencyPct: 90,
      inverterIdleWatts: 15,
    });

    expect(idleOnly.totalBatteryDcWatts).toBeCloseTo(15, 1);
    // 1020 Wh usable / 15 W = 68.0 hours (below C20 so Peukert factor = 1.0)
    expect(idleOnly.runtimeHours).toBeCloseTo(68.0, 2);
  });

  it("converts Wh and Ah identically across 12V, 24V, 36V, 48V, and custom voltages", () => {
    for (const voltage of [12, 24, 36, 48, 51.2]) {
      const fromAh = calculateBatteryRuntime({
        ...buildDefaultBatteryRuntimeInput(),
        systemVoltage: voltage,
        capacityUnit: "ah",
        capacityAh: 100,
        loadMode: "dc",
        dcInputUnit: "watts",
        dcLoadWatts: 240,
      });
      const fromWh = calculateBatteryRuntime({
        ...buildDefaultBatteryRuntimeInput(),
        systemVoltage: voltage,
        capacityUnit: "wh",
        capacityWh: 100 * voltage,
        loadMode: "dc",
        dcInputUnit: "watts",
        dcLoadWatts: 240,
      });
      expect(fromWh.nominalAh).toBeCloseTo(fromAh.nominalAh, 2);
      expect(fromWh.nominalWh).toBeCloseTo(fromAh.nominalWh, 1);
      expect(fromWh.runtimeHours).toBeCloseTo(fromAh.runtimeHours, 2);
    }
  });

  it("calculates series/parallel bank configurations accurately", () => {
    const bank = computeBankConfiguration({
      unitVoltage: 12,
      unitAh: 100,
      seriesCount: 2,
      parallelCount: 3,
    });
    expect(bank.bankVoltage).toBe(24);
    expect(bank.bankAh).toBe(300);
    expect(bank.bankWh).toBe(7200);
    expect(bank.totalBatteries).toBe(6);

    const res = calculateBatteryRuntime({
      ...buildDefaultBatteryRuntimeInput(),
      bankConfig: {
        enabled: true,
        unitVoltage: 12,
        unitAh: 100,
        seriesCount: 2,
        parallelCount: 2,
      },
      loadMode: "dc",
      dcInputUnit: "watts",
      dcLoadWatts: 240,
    });
    expect(res.effectiveVoltage).toBe(24);
    expect(res.nominalAh).toBe(200);
    expect(res.nominalWh).toBe(4800);
    expect(res.totalBatteryCount).toBe(4);
    expect(res.totalBatteryDcAmps).toBeCloseTo(10, 2); // 240W / 24V = 10A (exact C20 for 200Ah)
    expect(res.peukertFactor).toBeCloseTo(1.0, 4);
  });

  it("computes mixed DC + AC Multi-Device Load Builder with duty cycles and peak draw", () => {
    const res = calculateBatteryRuntime({
      ...buildDefaultBatteryRuntimeInput(),
      chemistry: "lifepo4",
      dodPct: 85,
      systemVoltage: 12,
      capacityAh: 200,
      inverterEfficiencyPct: 90,
      inverterIdleWatts: 15,
      activeDevices: [
        { id: "cpap", label: "CPAP machine", watts: 45, qty: 1, powerType: "dc", dutyCyclePct: 100 },
        { id: "rv-fridge", label: "12V RV fridge", watts: 50, qty: 1, powerType: "dc", dutyCyclePct: 40 },
        { id: "sump-pump", label: "Sump pump", watts: 600, qty: 1, powerType: "ac", dutyCyclePct: 20 },
      ],
    });

    expect(res.usesMultiDevice).toBe(true);
    expect(res.inverterActive).toBe(true);
    // DC average = 45 + (50 * 0.40) = 65W
    expect(res.directDcLoadWatts).toBeCloseTo(65, 1);
    // AC average = 600 * 0.20 = 120W => inverter DC = 120/0.9 + 15 = 148.33W
    expect(res.acLoadWatts).toBeCloseTo(120, 1);
    expect(res.totalBatteryDcWatts).toBeCloseTo(65 + 120 / 0.9 + 15, 1);
    // Peak simultaneous DC watts = 45 + 50 + (600 / 0.9 + 15) = 776.67W
    expect(res.peakSimultaneousDcWatts).toBeCloseTo(95 + 600 / 0.9 + 15, 1);
    expect(res.peakSimultaneousDcAmps).toBeGreaterThan(res.totalBatteryDcAmps);
  });

  it("keeps inverter OFF when all multi-device loads are direct DC", () => {
    const res = calculateBatteryRuntime({
      ...buildDefaultBatteryRuntimeInput(),
      inverterIdleWatts: 25,
      activeDevices: [
        { id: "cpap", label: "CPAP machine", watts: 45, qty: 1, powerType: "dc", dutyCyclePct: 100 },
        { id: "starlink-mini", label: "Starlink Mini", watts: 30, qty: 1, powerType: "dc", dutyCyclePct: 100 },
      ],
    });

    expect(res.inverterActive).toBe(false);
    expect(res.inverterIdleWattsApplied).toBe(0);
    expect(res.inverterConversionLossWatts).toBe(0);
    expect(res.totalBatteryDcWatts).toBeCloseTo(75, 1);
  });

  it("includes all 7 required multi-device presets", () => {
    const ids = DEVICE_LOAD_PRESETS.map((d) => d.id);
    expect(ids).toEqual(
      expect.arrayContaining([
        "cpap",
        "rv-fridge",
        "starlink-mini",
        "trolling-motor",
        "laptop-router",
        "sump-pump",
        "led-lights",
      ]),
    );
  });

  it("generates a strictly decreasing runtime-vs-load curve and chemistry comparison", () => {
    const res = calculateBatteryRuntime({
      ...buildDefaultBatteryRuntimeInput(),
      chemistry: "flooded",
      systemVoltage: 12,
      capacityAh: 100,
      loadMode: "ac-inverter",
      acLoadWatts: 300,
    });

    expect(res.curvePoints.length).toBeGreaterThanOrEqual(15);
    for (let i = 1; i < res.curvePoints.length; i++) {
      expect(res.curvePoints[i].loadWatts).toBeGreaterThan(res.curvePoints[i - 1].loadWatts);
      expect(res.curvePoints[i].peukertRuntimeHours).toBeLessThan(
        res.curvePoints[i - 1].peukertRuntimeHours,
      );
    }

    expect(res.chemistryComparison).toHaveLength(4);
    const lfp = res.chemistryComparison.find((c) => c.chemistry === "lifepo4")!;
    const agm = res.chemistryComparison.find((c) => c.chemistry === "agm")!;
    const fla = res.chemistryComparison.find((c) => c.chemistry === "flooded")!;
    expect(lfp.runtimeHours).toBeGreaterThan(agm.runtimeHours);
    expect(agm.runtimeHours).toBeGreaterThan(fla.runtimeHours);
  });

  it("builds a deterministic SSR reference table for 12V 100Ah and 200Ah batteries", () => {
    const rows = buildCommonBatteryReferenceTable();
    expect(rows.length).toBe(6);
    expect(rows[0].loadWatts).toBe(25);
    expect(rows[rows.length - 1].loadWatts).toBe(1000);
    for (const row of rows) {
      expect(row.ah100Lifepo4).toMatch(/h \d{2}m|m$/);
      expect(row.ah200Lifepo4).toMatch(/h \d{2}m|m$/);
    }
  });

  it("formats runtimes and C-rates cleanly", () => {
    expect(formatRuntime(0)).toBe("0h 00m");
    expect(formatRuntime(0.005)).toBe("< 1m");
    expect(formatRuntime(0.5)).toBe("30m");
    expect(formatRuntime(2.25)).toBe("2h 15m");
    expect(formatRuntime(17)).toBe("17h 00m");
    expect(formatCRate(0.25)).toBe("0.25C (C/4.0)");
    expect(formatCRate(1.25)).toBe("1.25C");
  });

  it("round-trips shareable URL parameters and ignores blank numeric params", () => {
    const original = {
      ...buildDefaultBatteryRuntimeInput(),
      chemistry: "agm" as const,
      dodPct: 50,
      peukertExponent: 1.15,
      systemVoltage: 24,
      capacityUnit: "ah" as const,
      capacityAh: 200,
      capacityWh: 4800,
      loadMode: "ac-inverter" as const,
      acLoadWatts: 450,
      inverterEfficiencyPct: 92,
      inverterIdleWatts: 18,
      activeDevices: [
        { id: "cpap", label: "CPAP machine", watts: 50, qty: 1, powerType: "dc" as const, dutyCyclePct: 100 },
        { id: "sump-pump", label: "Sump pump", watts: 600, qty: 1, powerType: "ac" as const, dutyCyclePct: 25 },
      ],
    };

    const params = serializeBatteryRuntimeParams(original);
    const parsed = parseBatteryRuntimeParams(params);

    expect(parsed.chemistry).toBe("agm");
    expect(parsed.systemVoltage).toBe(24);
    expect(parsed.capacityAh).toBe(200);
    expect(parsed.inverterEfficiencyPct).toBe(92);
    expect(parsed.inverterIdleWatts).toBe(18);
    expect(parsed.activeDevices).toHaveLength(2);
    expect(parsed.activeDevices?.[1].dutyCyclePct).toBe(25);

    // Blank / whitespace params should never clamp to minimum values
    const withBlanks = parseBatteryRuntimeParams(new URLSearchParams("v=&ah=%20&eff=abc&idle="));
    expect(withBlanks.systemVoltage).toBe(12);
    expect(withBlanks.capacityAh).toBe(100);
    expect(withBlanks.inverterEfficiencyPct).toBe(90);
    expect(withBlanks.inverterIdleWatts).toBe(15);
  });
});
