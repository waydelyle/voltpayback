import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildDefaultBatteryUrlState,
  calculateBatterySizing,
  deriveStateTouRates,
  parseBatteryInputFromParams,
  serializeBatteryInputToParams,
} from "@/lib/energy/battery-backup";
import { calculateEvChargerCost } from "@/lib/energy/ev-charger";
import { calculateHeatPumpComparison } from "@/lib/energy/heat-pump";
import {
  applyAuditedQuoteToSolarInput,
  applySolarHandoffParams,
  buildDefaultSolarInput,
  calculateSolarPayback,
  parseSolarInputFromParams,
  serializeSolarInputToParams,
  toStorableSolarInput,
} from "@/lib/energy/solar-payback";
import {
  applySolarTiltHandoffParams,
  buildDefaultSolarTiltState,
  calculateSolarTilt,
  roofPitchToDegrees,
} from "@/lib/energy/solar-tilt";
import {
  clearHandoffHash,
  clearTiltJobSnapshot,
  clearVpJob,
  handoffHref,
  parseVpJobJson,
  readHandoffParams,
  readVpJob,
  saveAuditedQuoteSnapshot,
  saveBatteryJobSnapshot,
  saveHomeState,
  saveSolarJobSnapshot,
  saveTiltJobSnapshot,
  VP_JOB_STORAGE_KEY,
} from "@/lib/job";
import { buildDeterministicSolarAudit } from "@/lib/quote-audit";

function installMemoryWindow(initialUrl = "https://voltpayback.com/") {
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

  let currentUrl = new URL(initialUrl);
  const location = {
    get origin() {
      return currentUrl.origin;
    },
    get pathname() {
      return currentUrl.pathname;
    },
    get search() {
      return currentUrl.search;
    },
    get hash() {
      return currentUrl.hash;
    },
  };
  const history = {
    replaceState: vi.fn((_data: unknown, _unused: string, url?: string | URL | null) => {
      if (typeof url === "string") {
        currentUrl = new URL(url, currentUrl.origin);
      }
    }),
  };

  vi.stubGlobal("window", { localStorage, location, history });
  return {
    localStorage,
    history,
    setUrl(next: string) {
      currentUrl = new URL(next);
    },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("vp_job_v1 localStorage store & fragment handoffs", () => {
  it("handles missing window (SSR) and corrupt JSON safely without throwing", () => {
    expect(readVpJob()).toBeNull();
    expect(readHandoffParams()).toBeNull();
    expect(parseVpJobJson("{corrupt json")).toBeNull();
    expect(parseVpJobJson(JSON.stringify({ version: 99, updatedAt: "now" }))).toBeNull();
    expect(
      parseVpJobJson(
        JSON.stringify({
          version: 1,
          updatedAt: new Date().toISOString(),
          homeProfile: { stateCode: "ZZ", updatedFrom: "solar", updatedAt: "2026-12-01" },
        }),
      ),
    ).toBeNull();
  });

  it("persists and merges homeProfile, solarInput, battery, and auditedQuote under vp_job_v1", () => {
    const { localStorage } = installMemoryWindow();

    saveHomeState("nj", "ev");
    expect(readVpJob()?.homeProfile?.stateCode).toBe("NJ");
    expect(readVpJob()?.homeProfile?.updatedFrom).toBe("ev");

    const solarIn = {
      ...buildDefaultSolarInput("NJ"),
      monthlyElectricBillUsd: 280,
      systemSizeKwOverride: 9.6,
    };
    const solarRes = calculateSolarPayback(solarIn);
    saveSolarJobSnapshot(solarIn, {
      stateCode: solarRes.state.code,
      stateName: solarRes.state.name,
      recommendedSystemKw: solarRes.recommendedSystemKw,
      annualUsageKwh: solarRes.annualUsageKwh,
      wholeHomeDailyKwh: Math.round(solarRes.annualUsageKwh / 365),
      utilityRateCentsKwh: solarRes.effectiveInputs.utilityRateCentsKwh,
      netMeteringTier: solarRes.state.netMeteringTier,
      paybackYears: solarRes.paybackYears,
      netSavings25YrUsd: solarRes.netSavings25YrUsd,
    });

    saveBatteryJobSnapshot({
      stateCode: "NJ",
      scope: "whole-home",
      selectedLoadIds: ["fridge", "wifi", "central-ac"],
      autonomyDays: 1.5,
      pairedSolarKw: solarRes.recommendedSystemKw,
      wholeHomeDailyKwh: 32,
      recommendedUnitCount: 2,
      recommendedNameplateKwh: 27,
      continuousInverterKw: 4.5,
      peakSurgeKw: 8.2,
      estimatedInstalledCostUsd: 28_350,
      netInstalledCostUsd: 25_850,
      touAnnualSavingsUsd: 920,
      touPeakCentsKwh: 35,
      touOffPeakCentsKwh: 18,
      touPaybackYears: 28.1,
    });

    const audit = buildDeterministicSolarAudit({
      stateCode: "NJ",
      quoteText:
        "9.6 kW DC solar quote, total financed price $38,400 at 3.99% APR, cash price $28,800, 12,400 kWh/yr.",
    });
    saveAuditedQuoteSnapshot(audit);

    const raw = localStorage.getItem(VP_JOB_STORAGE_KEY);
    expect(raw).not.toBeNull();
    const job = readVpJob();
    expect(job?.homeProfile?.stateCode).toBe("NJ");
    expect(job?.solarInput?.systemSizeKwOverride).toBe(9.6);
    expect(job?.battery?.recommendedNameplateKwh).toBe(27);
    expect(job?.auditedQuote?.systemSizeKw).toBe(9.6);

    clearVpJob();
    expect(readVpJob()).toBeNull();
  });

  it("builds # fragment handoff URLs, prefers hash over search, and clears hash after read", () => {
    const href = handoffHref(
      "/battery-backup-calculator",
      { st: "NJ", skw: 9.4, dkwh: 32, peak: 35, off: 18, unused: undefined },
      "solar",
    );
    expect(href).toBe("/battery-backup-calculator#st=NJ&skw=9.4&dkwh=32&peak=35&off=18&from=solar");

    const env = installMemoryWindow(`https://voltpayback.com${href}`);
    const first = readHandoffParams();
    expect(first?.source).toBe("hash");
    expect(first?.params.get("st")).toBe("NJ");
    expect(first?.params.get("skw")).toBe("9.4");

    clearHandoffHash();
    expect(env.history.replaceState).toHaveBeenCalledWith(null, "", "/battery-backup-calculator");
    expect(readHandoffParams()).toBeNull();

    env.setUrl("https://voltpayback.com/?st=TX&bill=260&kw=10.2");
    const searchRead = readHandoffParams();
    expect(searchRead?.source).toBe("search");
    expect(searchRead?.params.get("kw")).toBe("10.2");
  });
});

describe("kw, batkwh, add param serialization & quote audit handoff", () => {
  it("round-trips kw, batkwh, and add params with clamping guards", () => {
    const orig = {
      ...buildDefaultSolarInput("CA"),
      systemSizeKwOverride: 9.2,
      pairedWithBatterySelfConsumption: true,
      batteryAddOnCostUsd: 24_800,
      batteryNameplateKwh: 27,
      plannedLoadKwh: 3530,
    };
    const qs = serializeSolarInputToParams(orig);
    expect(qs.get("kw")).toBe("9.2");
    expect(qs.get("bat")).toBe("1");
    expect(qs.get("batc")).toBe("24800");
    expect(qs.get("batkwh")).toBe("27");
    expect(qs.get("add")).toBe("3530");

    const parsed = parseSolarInputFromParams(qs);
    expect(parsed.systemSizeKwOverride).toBe(9.2);
    expect(parsed.batteryAddOnCostUsd).toBe(24_800);
    expect(parsed.batteryNameplateKwh).toBe(27);
    expect(parsed.plannedLoadKwh).toBe(3530);

    // Fuzz/bounds guard
    const fuzzed = parseSolarInputFromParams(
      new URLSearchParams("st=CA&kw=9999&bat=1&batc=999999&batkwh=999&add=500000"),
    );
    expect(fuzzed.systemSizeKwOverride).toBe(28);
    expect(fuzzed.batteryAddOnCostUsd).toBe(45_000);
    expect(fuzzed.batteryNameplateKwh).toBe(81);
    expect(fuzzed.plannedLoadKwh).toBe(30_000);

    // Planned load adder increases annual usage & recommended kW
    const baseRes = calculateSolarPayback(buildDefaultSolarInput("NJ"));
    const withEvLoad = calculateSolarPayback({
      ...buildDefaultSolarInput("NJ"),
      plannedLoadKwh: 3530,
    });
    expect(withEvLoad.annualUsageKwh).toBe(baseRes.annualUsageKwh + 3530);
    expect(withEvLoad.recommendedSystemKw).toBeGreaterThan(baseRes.recommendedSystemKw);
  });

  it("loads an audited dealer-fee quote into SolarPaybackInput without double-counting dealer fee", () => {
    const audit = buildDeterministicSolarAudit({
      stateCode: "CA",
      quoteText:
        "9.2 kW DC Solar Proposal. Total financed contract price: $38,600 at 3.99% APR. Cash option: $28,500. Estimated Year 1 production: 16,400 kWh/yr.",
    });
    expect(audit.extracted.systemSizeKw).toBe(9.2);
    expect(audit.extracted.estimatedDealerFeePct).toBeGreaterThan(20);

    const updated = applyAuditedQuoteToSolarInput(buildDefaultSolarInput("TX"), audit);
    expect(updated.stateCode).toBe("CA");
    expect(updated.systemSizeKwOverride).toBe(9.2);
    expect(updated.financingMode).toBe("solar-loan");
    expect(updated.loanAprPct).toBe(3.99);
    expect(updated.dealerFeePct).toBeCloseTo(audit.extracted.estimatedDealerFeePct!, 1);
    // True cash price per watt = $28,500 / 9,200 W = $3.10/W (NOT $4.20/W financed)
    expect(updated.cashPricePerWatt).toBeCloseTo(3.1, 2);
    expect(updated.usageMode).toBe("annual-kwh");
    expect(updated.annualKwhOverride).toBe(16_400);

    const payback = calculateSolarPayback(updated);
    expect(payback.recommendedSystemKw).toBeCloseTo(9.02, 1);
    expect(payback.dealerFeeWarning).not.toBeNull();
  });
});

describe("Closed-loop Solar <-> Battery round-trip & cohesion guard", () => {
  it("completes Solar -> Battery -> Solar round-trip cleanly even in 1:1 net-metering states", () => {
    // 1. User configures Solar Payback in NJ (1:1 full-retail net metering)
    const njSolarInput = {
      ...buildDefaultSolarInput("NJ"),
      monthlyElectricBillUsd: 260,
    };
    const njSolarBefore = calculateSolarPayback(njSolarInput);
    expect(njSolarBefore.state.exportCreditRatio).toBe(1.0);
    expect(njSolarBefore.batteryAddOnCostUsd).toBe(0);

    // 2. Solar -> Battery handoff via # fragment
    const tou = deriveStateTouRates("NJ", njSolarInput.utilityRateCentsKwh);
    const dailyKwh = Math.max(8, Math.round(njSolarBefore.annualUsageKwh / 365));
    const toBatteryHref = handoffHref(
      "/battery-backup-calculator",
      {
        st: "NJ",
        skw: njSolarBefore.recommendedSystemKw,
        dkwh: dailyKwh,
        peak: tou.peakCents,
        off: tou.offPeakCents,
      },
      "solar",
    );
    const batHashParams = new URLSearchParams(toBatteryHref.split("#")[1]);
    const batState = parseBatteryInputFromParams(batHashParams);
    expect(batState.stateCode).toBe("NJ");
    expect(batState.pairedSolarKw).toBeCloseTo(njSolarBefore.recommendedSystemKw, 1);
    expect(batState.wholeHomeDailyKwh).toBe(dailyKwh);
    expect(batState.touPeakCentsKwh).toBe(tou.peakCents);
    expect(batState.touOffPeakCentsKwh).toBe(tou.offPeakCents);

    // Share URL round-trip on Battery Backup
    const batShareParams = serializeBatteryInputToParams(batState);
    const batShareRestored = parseBatteryInputFromParams(batShareParams);
    expect(batShareRestored).toEqual(batState);

    // 3. Size battery & return to Solar Payback
    const batResult = calculateBatterySizing({
      scope: batState.scope,
      selectedLoadIds: batState.selectedLoadIds,
      autonomyDays: batState.autonomyDays,
      pairedSolarKw: batState.pairedSolarKw,
      wholeHomeDailyKwh: batState.wholeHomeDailyKwh,
      usableDodPct: 90,
      roundTripEfficiencyPct: 90,
      touPeakCentsKwh: batState.touPeakCentsKwh,
      touOffPeakCentsKwh: batState.touOffPeakCentsKwh,
      installedCostPerKwhUsd: batState.installedCostPerKwhUsd,
      utilityBatteryRebateUsd: batState.utilityBatteryRebateUsd,
    });

    const returnHref = handoffHref(
      "/",
      {
        st: batState.stateCode,
        bat: 1,
        batc: batResult.netInstalledCostUsd,
        batkwh: batResult.recommendedNameplateKwh,
      },
      "battery",
    );
    const returnParams = new URLSearchParams(returnHref.split("#")[1]);
    const njSolarAfterInput = applySolarHandoffParams(njSolarInput, returnParams);

    // Preserves homeowner's original $260/mo bill while applying sized battery cost & kWh
    expect(njSolarAfterInput.monthlyElectricBillUsd).toBe(260);
    expect(njSolarAfterInput.pairedWithBatterySelfConsumption).toBe(true);
    expect(njSolarAfterInput.batteryAddOnCostUsd).toBe(batResult.netInstalledCostUsd);
    expect(njSolarAfterInput.batteryNameplateKwh).toBe(batResult.recommendedNameplateKwh);

    const njSolarAfter = calculateSolarPayback(njSolarAfterInput);
    expect(njSolarAfter.batteryAddOnCostUsd).toBe(batResult.netInstalledCostUsd);
    expect(njSolarAfter.grossCashCostUsd).toBe(
      njSolarBefore.grossCashCostUsd + batResult.netInstalledCostUsd,
    );
    // 1:1 net-metering export credit stays 100% retail even with backup battery attached
    expect(njSolarAfter.effectiveBlendedRateCents).toBe(njSolarBefore.effectiveBlendedRateCents);
  });

  it("exposes annualEvKwh and annualHeatPumpKwh for optional kWh-only solar links", () => {
    const ev = calculateEvChargerCost({
      stateCode: "TX",
      electricityCentsKwh: 15.9,
      touOffPeakDiscountPct: 15,
      circuitTier: "60a-48a",
      wireRunFeet: 35,
      needsTrenching: false,
      trenchFeet: 0,
      panelUpgrade: "none",
      hardwareTier: "mid",
      utilityRebateUsd: 250,
      annualMiles: 12_000,
      evEfficiencyMiPerKwh: 3.4,
      gasMpg: 28,
      gasPricePerGalUsd: 3.45,
    });
    expect(ev.annualEvKwh).toBeGreaterThan(3000);

    const hp = calculateHeatPumpComparison({
      stateCode: "ME",
      homeSqft: 2100,
      climateZone: "severe",
      insulation: "average",
      electricityCentsKwh: 26,
      natGasUsdTherm: 1.9,
      propaneUsdGal: 3.6,
      heatPumpHspf2: 9.2,
      gasFurnaceAfuePct: 85,
      propaneFurnaceAfuePct: 85,
      heatPumpUpgradeCostUsd: 14_500,
      stateUtilityRebateUsd: 3000,
    });
    expect(hp.annualHeatPumpKwh).toBeGreaterThan(5000);
  });

  it("enforces cohesion guard: PropanePriceCalculator stays strictly out of the solar workflow", () => {
    const propaneSource = readFileSync(
      resolve(__dirname, "../src/components/calculators/PropanePriceCalculator.tsx"),
      "utf8",
    );
    expect(propaneSource).not.toContain("vp_job_v1");
    expect(propaneSource).not.toContain("@/lib/job");
    expect(propaneSource).not.toContain("battery-backup-calculator");
    expect(propaneSource).not.toContain("SolarPayback");

    // Default CA battery state preserves SSR baseline values
    const caDefault = buildDefaultBatteryUrlState("CA");
    expect(caDefault.touPeakCentsKwh).toBe(52);
    expect(caDefault.touOffPeakCentsKwh).toBe(22);
    expect(caDefault.pairedSolarKw).toBe(7.5);
    expect(caDefault.wholeHomeDailyKwh).toBe(24);
  });
});

describe("Tilt Angle studio <-> Solar Payback loop", () => {
  it("carries system size and an exact tilt & azimuth yield factor into the payback model", () => {
    const tilt = calculateSolarTilt({
      ...buildDefaultSolarTiltState("denver-co"),
      roofPitchDeg: roofPitchToDegrees(6),
      azimuthDeg: 270,
      systemSizeKw: 8.2,
    });
    expect(tilt.array.facing).toBe("West");
    expect(tilt.handoff.systemSizeKw).toBe(8.2);
    expect(tilt.handoff.yieldFactorPct).toBe(tilt.array.capturePct);
    expect(tilt.handoff.yieldFactorPct).toBeGreaterThan(70);
    expect(tilt.handoff.yieldFactorPct).toBeLessThan(90);

    const href = handoffHref("/", { st: "CO", kw: tilt.handoff.systemSizeKw, yf: tilt.handoff.yieldFactorPct }, "tilt");
    expect(href).toBe(`/#st=CO&kw=8.2&yf=${tilt.handoff.yieldFactorPct}&from=tilt`);

    const before = buildDefaultSolarInput("CA");
    const after = applySolarHandoffParams(before, new URLSearchParams(href.split("#")[1]));
    expect(after.stateCode).toBe("CO");
    expect(after.systemSizeKwOverride).toBe(8.2);
    expect(after.roofYieldFactorPct).toBe(tilt.handoff.yieldFactorPct);
    // Bill and financing choices are left alone
    expect(after.monthlyElectricBillUsd).toBe(before.monthlyElectricBillUsd);
    expect(after.financingMode).toBe(before.financingMode);
    expect(after.roofCondition).toBe(before.roofCondition);

    const optimal = calculateSolarPayback({ ...after, roofYieldFactorPct: undefined });
    const oriented = calculateSolarPayback(after);
    expect(optimal.effectiveInputs.roofYieldFactorPct).toBe(100);
    expect(oriented.effectiveInputs.roofYieldFactorPct).toBe(tilt.handoff.yieldFactorPct);
    expect(oriented.recommendedSystemKw).toBe(optimal.recommendedSystemKw);
    expect(oriented.year1ProductionKwh / optimal.year1ProductionKwh).toBeCloseTo(tilt.handoff.yieldFactorPct / 100, 3);
    expect(oriented.netSavings25YrUsd).toBeLessThan(optimal.netSavings25YrUsd);
  });

  it("round-trips, clamps, and persists the yield factor; presets still apply when it is absent", () => {
    const input = { ...buildDefaultSolarInput("NJ"), roofYieldFactorPct: 82.14 };
    const params = serializeSolarInputToParams(input);
    expect(params.get("yf")).toBe("82.1");
    expect(parseSolarInputFromParams(params).roofYieldFactorPct).toBe(82.1);
    expect(serializeSolarInputToParams(buildDefaultSolarInput("NJ")).has("yf")).toBe(false);
    expect(parseSolarInputFromParams(new URLSearchParams("st=NJ")).roofYieldFactorPct).toBeUndefined();

    expect(parseSolarInputFromParams(new URLSearchParams("st=NJ&yf=5")).roofYieldFactorPct).toBe(40);
    expect(parseSolarInputFromParams(new URLSearchParams("st=NJ&yf=900")).roofYieldFactorPct).toBe(100);
    expect(parseSolarInputFromParams(new URLSearchParams("st=NJ&yf=abc")).roofYieldFactorPct).toBeUndefined();
    expect(applySolarHandoffParams(input, new URLSearchParams("yf=")).roofYieldFactorPct).toBe(82.14);
    expect(applySolarHandoffParams(input, new URLSearchParams("yf=1e9")).roofYieldFactorPct).toBe(100);

    // Out-of-range values handed straight to the engine are clamped, not trusted
    const clamped = calculateSolarPayback({ ...input, roofYieldFactorPct: 5 });
    expect(clamped.effectiveInputs.roofYieldFactorPct).toBe(40);
    // Without the override the roof preset multiplier is used exactly as before
    const eastWest = calculateSolarPayback({ ...buildDefaultSolarInput("NJ"), roofCondition: "east-west" });
    expect(eastWest.effectiveInputs.roofYieldFactorPct).toBe(86);

    installMemoryWindow();
    saveSolarJobSnapshot(input, {
      stateCode: "NJ",
      stateName: "New Jersey",
      recommendedSystemKw: 7.4,
      annualUsageKwh: 9000,
      wholeHomeDailyKwh: 25,
      utilityRateCentsKwh: 24.6,
      netMeteringTier: "full-retail",
      paybackYears: 7.2,
      netSavings25YrUsd: 41_000,
    });
    expect(readVpJob()?.solarInput?.roofYieldFactorPct).toBe(82.14);
  });

  it("stores the tilt study under vp_job_v1 without disturbing the home profile or solar scenario", () => {
    const { localStorage } = installMemoryWindow();
    saveHomeState("NJ", "solar");
    const solarInput = buildDefaultSolarInput("NJ");
    saveSolarJobSnapshot(solarInput, {
      stateCode: "NJ",
      stateName: "New Jersey",
      recommendedSystemKw: 7.4,
      annualUsageKwh: 9000,
      wholeHomeDailyKwh: 25,
      utilityRateCentsKwh: 24.6,
      netMeteringTier: "full-retail",
      paybackYears: 7.2,
      netSavings25YrUsd: 41_000,
    });

    // Browsing a Southern Hemisphere city is not moving house
    const sydney = { ...buildDefaultSolarTiltState("sydney"), roofPitchDeg: 22.6, systemSizeKw: 6.6 };
    saveTiltJobSnapshot(sydney);
    let job = readVpJob();
    expect(job?.tilt).toMatchObject({ cityId: "sydney", latitudeDeg: -33.87, azimuthDeg: 0, roofPitchDeg: 22.6 });
    expect(typeof job?.tilt?.updatedAt).toBe("string");
    expect(job?.homeProfile).toMatchObject({ stateCode: "NJ", updatedFrom: "solar" });
    expect(job?.solarInput).toEqual(solarInput);
    expect(JSON.parse(localStorage.getItem(VP_JOB_STORAGE_KEY)!).tilt.cityId).toBe("sydney");

    // Out-of-range snapshots are rejected and the previous job is kept intact
    saveTiltJobSnapshot({ ...sydney, latitudeDeg: 89 });
    expect(readVpJob()?.tilt?.latitudeDeg).toBe(-33.87);
    saveTiltJobSnapshot({ ...sydney, systemSizeKw: Number.NaN });
    expect(readVpJob()?.tilt?.systemSizeKw).toBe(6.6);

    clearTiltJobSnapshot();
    job = readVpJob();
    expect(job?.tilt).toBeUndefined();
    expect(job?.solarInput).toEqual(solarInput);
    expect(job?.homeProfile?.stateCode).toBe("NJ");

    // Jobs saved before the tilt studio existed still parse
    expect(parseVpJobJson(JSON.stringify({ version: 1, updatedAt: "2026-12-01T00:00:00.000Z" }))).not.toBeNull();
    expect(
      parseVpJobJson(
        JSON.stringify({ version: 1, updatedAt: "x", tilt: { ...sydney, mount: "balcony", updatedAt: "x" } }),
      ),
    ).toBeNull();
  });

  it("opens the tilt studio from Solar Payback with the modeled array and returns the same roof", () => {
    const solar = calculateSolarPayback(buildDefaultSolarInput("AZ"));
    const href = handoffHref(
      "/solar-panel-tilt-angle-calculator",
      {
        st: "AZ",
        kw: solar.recommendedSystemKw,
        rate: solar.effectiveInputs.utilityRateCentsKwh,
      },
      "solar",
    );
    expect(href.startsWith("/solar-panel-tilt-angle-calculator#st=AZ&kw=")).toBe(true);
    const params = new URLSearchParams(href.split("#")[1]);
    expect(params.get("from")).toBe("solar");

    const tiltState = applySolarTiltHandoffParams(buildDefaultSolarTiltState(), params);
    expect(tiltState).toMatchObject({
      cityId: "phoenix-az",
      latitudeDeg: 33.45,
      systemSizeKw: solar.recommendedSystemKw,
      electricityRateCentsKwh: solar.effectiveInputs.utilityRateCentsKwh,
      peakSunHours: solar.state.peakSunHours,
    });

    // Same PSH and performance ratio on both sides: the tilt studio's optimum equals Solar Payback's production
    const tilt = calculateSolarTilt({ ...tiltState, mount: "ground" });
    expect(Math.abs(tilt.energy.optimalAnnualKwh - solar.year1ProductionKwh)).toBeLessThanOrEqual(2);
  });

  it("keeps the tilt page a first-class client of the shared job store and WebMCP hook", () => {
    const source = readFileSync(
      resolve(__dirname, "../src/components/calculators/SolarTiltCalculator.tsx"),
      "utf8",
    );
    expect(source).toContain('from "@/lib/job"');
    expect(source).toContain("handoffHref(");
    expect(source).toContain("useWebMcpTools(solarTiltWebMcpTools)");
    // Zero-backend: no network calls or API keys in the studio or its engine
    const engine = readFileSync(resolve(__dirname, "../src/lib/energy/solar-tilt.ts"), "utf8");
    for (const text of [source, engine]) {
      expect(text).not.toMatch(/fetch\(|XMLHttpRequest|process\.env|api[_-]?key/i);
    }
  });
});

describe("Review hardening: yield-factor persistence and blank handoff params", () => {
  const summaryFor = (input: ReturnType<typeof buildDefaultSolarInput>) => {
    const r = calculateSolarPayback(input);
    return {
      stateCode: r.state.code,
      stateName: r.state.name,
      recommendedSystemKw: r.recommendedSystemKw,
      annualUsageKwh: r.annualUsageKwh,
      wholeHomeDailyKwh: Math.max(8, Math.round(r.annualUsageKwh / 365)),
      utilityRateCentsKwh: r.effectiveInputs.utilityRateCentsKwh,
      netMeteringTier: r.state.netMeteringTier,
      paybackYears: r.paybackYears,
      netSavings25YrUsd: r.netSavings25YrUsd,
    };
  };

  it("keeps saving vp_job_v1 while the roof-yield field holds an out-of-range or cleared value", () => {
    installMemoryWindow();
    const valid = { ...buildDefaultSolarInput("CO"), roofYieldFactorPct: 84.6 };
    saveSolarJobSnapshot(toStorableSolarInput(valid, calculateSolarPayback(valid)), summaryFor(valid));
    expect(readVpJob()?.solarInput).toMatchObject({ roofYieldFactorPct: 84.6, monthlyElectricBillUsd: 210 });

    // The original failure: a raw out-of-range value fails SolarInputSchema and the write is dropped
    const typing = { ...valid, roofYieldFactorPct: 8, monthlyElectricBillUsd: 320 };
    saveSolarJobSnapshot(typing, summaryFor(typing));
    expect(readVpJob()?.solarInput?.monthlyElectricBillUsd).toBe(210);

    // Typing "8" on the way to "84": persisted at the clamped value the engine actually applied
    const storable = toStorableSolarInput(typing, calculateSolarPayback(typing));
    expect(storable.roofYieldFactorPct).toBe(40);
    saveSolarJobSnapshot(storable, summaryFor(typing));
    expect(readVpJob()?.solarInput).toMatchObject({ roofYieldFactorPct: 40, monthlyElectricBillUsd: 320 });
    expect(readVpJob()?.solarSummary?.annualUsageKwh).toBe(calculateSolarPayback(typing).annualUsageKwh);

    // Above range, and a cleared field (Number("") === 0)
    for (const [raw, stored] of [[250, 100], [100.4, 100], [0, 40], [-12, 40], [39.99, 40]] as const) {
      const input = { ...valid, roofYieldFactorPct: raw, monthlyElectricBillUsd: 400 + stored };
      const result = calculateSolarPayback(input);
      expect(result.effectiveInputs.roofYieldFactorPct).toBe(stored);
      saveSolarJobSnapshot(toStorableSolarInput(input, result), summaryFor(input));
      expect(readVpJob()?.solarInput, String(raw)).toMatchObject({
        roofYieldFactorPct: stored,
        monthlyElectricBillUsd: 400 + stored,
      });
    }

    // Non-finite: the override is dropped and the roof preset applies again
    for (const raw of [Number.NaN, Number.POSITIVE_INFINITY]) {
      const input = { ...valid, roofYieldFactorPct: raw, roofCondition: "east-west" as const };
      const result = calculateSolarPayback(input);
      const stored = toStorableSolarInput(input, result);
      expect("roofYieldFactorPct" in stored).toBe(false);
      saveSolarJobSnapshot(stored, summaryFor(input));
      expect(readVpJob()?.solarInput?.roofYieldFactorPct).toBeUndefined();
      expect(readVpJob()?.solarInput?.roofCondition).toBe("east-west");
    }

    // In-range values and inputs without an override pass through untouched
    expect(toStorableSolarInput(valid, calculateSolarPayback(valid))).toBe(valid);
    const precise = { ...valid, roofYieldFactorPct: 82.14 };
    expect(toStorableSolarInput(precise, calculateSolarPayback(precise)).roofYieldFactorPct).toBe(82.14);
    const plain = buildDefaultSolarInput("CO");
    expect(toStorableSolarInput(plain, calculateSolarPayback(plain))).toBe(plain);
  });

  it("ignores empty and whitespace-only numeric handoff params instead of clamping 0 up to a minimum", () => {
    // Solar Payback -> Tilt: #kw=&rate=
    const tilt = { ...buildDefaultSolarTiltState(), systemSizeKw: 7.4, electricityRateCentsKwh: 31.2 };
    for (const blank of ["kw=&rate=", "kw=%20&rate=%20%20", "kw=%09&rate=%0A", "kw=+&rate=+", "kw=abc&rate=NaN"]) {
      const next = applySolarTiltHandoffParams(tilt, new URLSearchParams(`${blank}&from=solar`));
      expect(next, blank).toMatchObject({ systemSizeKw: 7.4, electricityRateCentsKwh: 31.2 });
    }
    // An explicit number is still applied and clamped
    expect(applySolarTiltHandoffParams(tilt, new URLSearchParams("kw=0&rate=0"))).toMatchObject({
      systemSizeKw: 0.5,
      electricityRateCentsKwh: 1,
    });
    expect(applySolarTiltHandoffParams(tilt, new URLSearchParams("kw=%209.6%20&rate=18"))).toMatchObject({
      systemSizeKw: 9.6,
      electricityRateCentsKwh: 18,
    });

    // Tilt -> Solar Payback: #yf=%20 and #kw=
    const solar = buildDefaultSolarInput("NJ");
    for (const blank of ["yf=", "yf=%20", "yf=%09%20", "yf=+", "kw=", "kw=%20", "kw=&yf=%20&from=tilt"]) {
      const next = applySolarHandoffParams(solar, new URLSearchParams(blank));
      expect(next.roofYieldFactorPct, blank).toBeUndefined();
      expect(next.systemSizeKwOverride, blank).toBeUndefined();
    }
    const overridden = { ...solar, roofYieldFactorPct: 91.3, systemSizeKwOverride: 8.4 };
    expect(applySolarHandoffParams(overridden, new URLSearchParams("yf=%20&kw="))).toMatchObject({
      roofYieldFactorPct: 91.3,
      systemSizeKwOverride: 8.4,
    });
    expect(applySolarHandoffParams(solar, new URLSearchParams("yf=%2088.5%20&kw=6.2"))).toMatchObject({
      roofYieldFactorPct: 88.5,
      systemSizeKwOverride: 6.2,
    });

    // Shareable ?query state follows the same rule
    for (const blank of ["st=NJ&yf=", "st=NJ&yf=%20", "st=NJ&yf=%09", "st=NJ&kw=", "st=NJ&kw=%20"]) {
      const parsed = parseSolarInputFromParams(new URLSearchParams(blank));
      expect(parsed.roofYieldFactorPct, blank).toBeUndefined();
      expect(parsed.systemSizeKwOverride, blank).toBeUndefined();
    }
    expect(parseSolarInputFromParams(new URLSearchParams("st=NJ&yf=0")).roofYieldFactorPct).toBe(40);
    expect(parseSolarInputFromParams(new URLSearchParams("st=NJ&kw=0")).systemSizeKwOverride).toBe(2.4);
  });

  it("recognises yield-factor share links in the Solar Payback hydration guard", () => {
    const source = readFileSync(
      resolve(__dirname, "../src/components/calculators/SolarPaybackCalculator.tsx"),
      "utf8",
    );
    expect(source).toContain('params.has("yf")');
    expect(source).toContain("saveSolarJobSnapshot(toStorableSolarInput(nextInput, nextResult)");
  });
});
