import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { POST as localInstallersPost } from "@/app/api/ai/local-installers/route";
import {
  buildDefaultBatteryUrlState,
  calculateBatterySizing,
  parseBatteryInputFromParams,
  serializeBatteryInputToParams,
} from "@/lib/energy/battery-backup";
import {
  buildDefaultBatteryRuntimeInput,
  computeBankConfiguration,
  parseBatteryRuntimeParams,
  serializeBatteryRuntimeParams,
} from "@/lib/energy/battery-runtime";
import { calculateHeatPumpComparison } from "@/lib/energy/heat-pump";
import { calculatePropaneMetrics } from "@/lib/energy/propane";
import {
  applySolarHandoffParams,
  buildDefaultSolarInput,
  calculateSolarPayback,
  DEFAULT_BATTERY_ADDON_USD,
  parseSolarInputFromParams,
  toStorableSolarInput,
} from "@/lib/energy/solar-payback";
import {
  parseVpJobJson,
  readVpJob,
  saveBatteryJobSnapshot,
  saveSolarJobSnapshot,
} from "@/lib/job";
import { buildDeterministicSolarAudit } from "@/lib/quote-audit";
import { buildPageMetadata, SITE_URL } from "@/lib/seo";

function installMemoryWindow() {
  const store = new Map<string, string>();
  const localStorage: Storage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return [...store.keys()][index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
  vi.stubGlobal("window", { localStorage });
  return { localStorage };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Public API source labels and body size limits", () => {
  it("emits only neutral non-vendor audit source labels", () => {
    const audit = buildDeterministicSolarAudit({
      stateCode: "CA",
      quoteText: "8.5 kW solar system. Total $26,500 cash.",
    });
    expect(["vision-audit", "text-audit", "benchmark-fallback"]).toContain(audit.source);
    expect(audit.source).toBe("benchmark-fallback");
  });

  it("rejects oversized payloads on /api/ai/local-installers with HTTP 413", async () => {
    const oversizedText = "x".repeat(20_000);
    const req = new Request("https://voltpayback.com/api/ai/local-installers", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "https://voltpayback.com",
        host: "voltpayback.com",
        "sec-fetch-site": "same-origin",
      },
      body: JSON.stringify({
        trade: "solar",
        location: "Austin",
        stateCode: "TX",
        projectContext: oversizedText,
      }),
    });
    const res = await localInstallersPost(req);
    expect(res.status).toBe(413);
  });
});

describe("Client job store CSP safety and validation", () => {
  it("does not import zod in client-side job store", () => {
    const storeSource = readFileSync(resolve(process.cwd(), "src/lib/job/store.ts"), "utf8");
    expect(storeSource).not.toMatch(/from\s+["']zod["']/);
  });

  it("normalizes lowercase state codes and rejects invalid payloads", () => {
    const valid = parseVpJobJson(
      JSON.stringify({
        version: 1,
        updatedAt: "2026-12-08T00:00:00.000Z",
        homeProfile: { stateCode: "tx", updatedFrom: "solar", updatedAt: "2026-12-08T00:00:00.000Z" },
      }),
    );
    expect(valid?.homeProfile?.stateCode).toBe("TX");

    expect(
      parseVpJobJson(
        JSON.stringify({
          version: 1,
          updatedAt: "2026-12-08T00:00:00.000Z",
          solarInput: { ...buildDefaultSolarInput("CA"), cashPricePerWatt: 99 },
        }),
      ),
    ).toBeNull();
  });
});

describe("Battery Runtime custom device URL round-trip and bank clamping", () => {
  it("preserves custom-only and mixed preset + custom devices across Share URL round-trips", () => {
    const customOnly = {
      ...buildDefaultBatteryRuntimeInput(),
      activeDevices: [
        {
          id: "custom-1",
          label: "Camp Cooler: 12V, Eco",
          watts: 48,
          qty: 2,
          powerType: "dc" as const,
          dutyCyclePct: 60,
        },
      ],
    };
    const qsCustom = serializeBatteryRuntimeParams(customOnly);
    expect(qsCustom.has("devs")).toBe(true);
    const parsedCustom = parseBatteryRuntimeParams(qsCustom);
    expect(parsedCustom.activeDevices).toHaveLength(1);
    expect(parsedCustom.activeDevices?.[0]).toMatchObject({
      id: "custom-1",
      label: "Camp Cooler: 12V, Eco",
      watts: 48,
      qty: 2,
      powerType: "dc",
      dutyCyclePct: 60,
    });

    const mixed = {
      ...buildDefaultBatteryRuntimeInput(),
      activeDevices: [
        { id: "rv-fridge", label: "12V RV fridge", watts: 50, qty: 1, powerType: "dc" as const, dutyCyclePct: 35 },
        { id: "starlink-mini", label: "Starlink Mini", watts: 30, qty: 1, powerType: "dc" as const, dutyCyclePct: 100 },
        { id: "led-lights", label: "LED lights", watts: 18, qty: 1, powerType: "dc" as const, dutyCyclePct: 100 },
        { id: "custom-1", label: "Custom Load 1", watts: 75, qty: 1, powerType: "ac" as const, dutyCyclePct: 100 },
      ],
    };
    const parsedMixed = parseBatteryRuntimeParams(serializeBatteryRuntimeParams(mixed));
    expect(parsedMixed.activeDevices).toHaveLength(4);
    expect(parsedMixed.activeDevices?.[3]).toMatchObject({
      id: "custom-1",
      label: "Custom Load 1",
      watts: 75,
      powerType: "ac",
    });
  });

  it("exposes clamped seriesCount and parallelCount on computeBankConfiguration", () => {
    const bank = computeBankConfiguration({
      unitVoltage: 12,
      unitAh: 100,
      seriesCount: 0,
      parallelCount: 0,
    });
    expect(bank.seriesCount).toBe(1);
    expect(bank.parallelCount).toBe(1);
    expect(bank.totalBatteries).toBe(1);
    expect(bank.bankWh).toBe(1200);
  });
});

describe("Clamped effective outputs and vp_job_v1 persistence resilience", () => {
  it("clamps all bounded SolarPaybackInput fields before saving to vp_job_v1", () => {
    installMemoryWindow();

    const outOfRange = {
      ...buildDefaultSolarInput("CA"),
      cashPricePerWatt: 9.0,
      utilityRateCentsKwh: 0,
      monthlyElectricBillUsd: 450,
    };
    const res = calculateSolarPayback(outOfRange);
    const storable = toStorableSolarInput(outOfRange, res);
    expect(storable.cashPricePerWatt).toBe(8.0);
    expect(storable.utilityRateCentsKwh).toBe(5);
    expect(storable.monthlyElectricBillUsd).toBe(450);

    saveSolarJobSnapshot(storable, {
      stateCode: res.state.code,
      stateName: res.state.name,
      recommendedSystemKw: res.recommendedSystemKw,
      annualUsageKwh: res.annualUsageKwh,
      wholeHomeDailyKwh: Math.max(8, Math.round(res.annualUsageKwh / 365)),
      utilityRateCentsKwh: res.effectiveInputs.utilityRateCentsKwh,
      netMeteringTier: res.state.netMeteringTier,
      paybackYears: res.paybackYears,
      netSavings25YrUsd: res.netSavings25YrUsd,
    });

    const saved = readVpJob();
    expect(saved?.solarInput?.cashPricePerWatt).toBe(8.0);
    expect(saved?.solarInput?.monthlyElectricBillUsd).toBe(450);
  });

  it("exposes clamped display fields on Propane, Heat Pump, and Battery Backup engines", () => {
    const propane = calculatePropaneMetrics({
      pricePerGallonUsd: 3.0,
      tankSizeGallons: 500,
      currentGaugePct: 90,
      targetFillPct: 80,
      homeSqft: 2000,
      climateZone: "cold",
      furnaceAfuePct: 85,
      electricityCentsKwh: 18,
      comparisonHeatPumpCop: 2.7,
    });
    expect(propane.effectiveCurrentPct).toBe(80);
    expect(propane.effectiveTargetPct).toBe(80);
    expect(propane.gallonsNeeded).toBe(0);

    const hp = calculateHeatPumpComparison({
      stateCode: "ME",
      homeSqft: 2100,
      climateZone: "cold",
      insulation: "average",
      electricityCentsKwh: 22,
      natGasUsdTherm: 1.8,
      propaneUsdGal: 3.4,
      heatPumpHspf2: 20,
      gasFurnaceAfuePct: 200,
      propaneFurnaceAfuePct: 10,
      heatPumpUpgradeCostUsd: 14_500,
      stateUtilityRebateUsd: 3000,
    });
    expect(hp.effectiveInputs.gasFurnaceAfuePct).toBe(98);
    expect(hp.effectiveInputs.propaneFurnaceAfuePct).toBe(65);
    expect(hp.effectiveInputs.heatPumpHspf2).toBe(13);

    const bat = calculateBatterySizing({
      scope: "critical-loads",
      selectedLoadIds: ["fridge"],
      autonomyDays: 1.5,
      pairedSolarKw: 7.5,
      wholeHomeDailyKwh: 24,
      usableDodPct: 90,
      roundTripEfficiencyPct: 90,
      touPeakCentsKwh: 999,
      touOffPeakCentsKwh: 22,
      installedCostPerKwhUsd: 1050,
      utilityBatteryRebateUsd: 0,
    });
    expect(bat.effectiveInputs.touPeakCentsKwh).toBe(100);
  });
});

describe("Blank param coercion and Battery Backup 0-load edge case", () => {
  it("does not coerce blank batc/batkwh/add fragment or query params to 0 or 5 kWh", () => {
    const base = buildDefaultSolarInput("CA");
    const fromHash = applySolarHandoffParams(base, new URLSearchParams("bat=1&batc=&batkwh=&add="));
    expect(fromHash.pairedWithBatterySelfConsumption).toBe(true);
    expect(fromHash.batteryAddOnCostUsd).toBe(DEFAULT_BATTERY_ADDON_USD);
    expect(fromHash.batteryNameplateKwh).toBeUndefined();
    expect(fromHash.plannedLoadKwh).toBeUndefined();

    const fromQuery = parseSolarInputFromParams(new URLSearchParams("bat=1&batc=&batkwh=&add="));
    expect(fromQuery.pairedWithBatterySelfConsumption).toBe(true);
    expect(fromQuery.batteryAddOnCostUsd).toBe(DEFAULT_BATTERY_ADDON_USD);
    expect(fromQuery.batteryNameplateKwh).toBeUndefined();
    expect(fromQuery.plannedLoadKwh).toBeUndefined();
  });

  it("sizes 0 units for 0 selected backup loads and preserves empty loads across URL and vp_job_v1", () => {
    installMemoryWindow();

    const zeroLoadResult = calculateBatterySizing({
      scope: "critical-loads",
      selectedLoadIds: [],
      autonomyDays: 1.5,
      pairedSolarKw: 7.5,
      wholeHomeDailyKwh: 24,
      usableDodPct: 90,
      roundTripEfficiencyPct: 90,
      touPeakCentsKwh: 52,
      touOffPeakCentsKwh: 22,
      installedCostPerKwhUsd: 1050,
      utilityBatteryRebateUsd: 0,
    });
    expect(zeroLoadResult.recommendedUnitCount).toBe(0);
    expect(zeroLoadResult.recommendedNameplateKwh).toBe(0);
    expect(zeroLoadResult.netInstalledCostUsd).toBe(0);
    expect(zeroLoadResult.touAnnualSavingsUsd).toBe(0);
    expect(zeroLoadResult.touPaybackYears).toBeNull();

    const emptyState = { ...buildDefaultBatteryUrlState("CA"), selectedLoadIds: [] };
    const qs = serializeBatteryInputToParams(emptyState);
    expect(qs.get("loads")).toBe("none");
    expect(parseBatteryInputFromParams(qs).selectedLoadIds).toEqual([]);
    expect(parseBatteryInputFromParams(new URLSearchParams("st=CA&sc=c&loads=")).selectedLoadIds).toEqual([]);

    saveBatteryJobSnapshot({
      stateCode: "CA",
      scope: "critical-loads",
      selectedLoadIds: [],
      autonomyDays: zeroLoadResult.effectiveInputs.autonomyDays,
      pairedSolarKw: zeroLoadResult.effectiveInputs.pairedSolarKw,
      wholeHomeDailyKwh: zeroLoadResult.effectiveInputs.wholeHomeDailyKwh,
      recommendedUnitCount: zeroLoadResult.recommendedUnitCount,
      recommendedNameplateKwh: zeroLoadResult.recommendedNameplateKwh,
      continuousInverterKw: zeroLoadResult.continuousInverterKw,
      peakSurgeKw: zeroLoadResult.peakSurgeKw,
      estimatedInstalledCostUsd: zeroLoadResult.estimatedInstalledCostUsd,
      netInstalledCostUsd: zeroLoadResult.netInstalledCostUsd,
      touAnnualSavingsUsd: zeroLoadResult.touAnnualSavingsUsd,
      touPeakCentsKwh: zeroLoadResult.effectiveInputs.touPeakCentsKwh,
      touOffPeakCentsKwh: zeroLoadResult.effectiveInputs.touOffPeakCentsKwh,
      touPaybackYears: zeroLoadResult.touPaybackYears,
    });
    const saved = readVpJob();
    expect(saved?.battery?.selectedLoadIds).toEqual([]);
    expect(saved?.battery?.recommendedUnitCount).toBe(0);
    expect(saved?.battery?.recommendedNameplateKwh).toBe(0);
  });
});

describe("SEO page metadata social images and canonical URLs", () => {
  it("emits openGraph and twitter images while preserving https://voltpayback.com canonical URLs", () => {
    const subpage = buildPageMetadata({
      title: "Home Battery Backup & TOU Sizing Calculator",
      description: "Size home battery storage and estimate TOU savings.",
      path: "/battery-backup-calculator",
    });

    expect(SITE_URL).toBe("https://voltpayback.com");
    expect(subpage.alternates?.canonical).toBe("https://voltpayback.com/battery-backup-calculator");
    expect(subpage.openGraph?.url).toBe("https://voltpayback.com/battery-backup-calculator");
    expect(subpage.openGraph?.images).toEqual([
      {
        url: "/opengraph-image",
        width: 1200,
        height: 630,
        alt: "Home Battery Backup & TOU Sizing Calculator",
      },
    ]);
    expect(subpage.twitter?.images).toEqual(["/twitter-image"]);

    const rootMeta = buildPageMetadata({
      title: "VoltPayback Home",
      description: "Solar payback studio.",
      path: "/",
    });
    expect(rootMeta.alternates?.canonical).toBe("https://voltpayback.com");
    expect(rootMeta.openGraph?.url).toBe("https://voltpayback.com");
    expect(rootMeta.openGraph?.images).toEqual([
      {
        url: "/opengraph-image",
        width: 1200,
        height: 630,
        alt: "VoltPayback Home",
      },
    ]);
    expect(rootMeta.twitter?.images).toEqual(["/twitter-image"]);
  });
});
