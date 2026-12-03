import { describe, expect, it } from "vitest";
import { ALL_STATES, getStateBenchmark } from "@/lib/energy/benchmarks";
import {
  buildDefaultSolarInput,
  calculateSolarPayback,
  monthlyAmortizedPayment,
  parseSolarInputFromParams,
  serializeSolarInputToParams,
} from "@/lib/energy/solar-payback";

describe("50-state solar payback engine", () => {
  it("loads all 50 states plus DC with valid live EIA rates and NREL PSH", () => {
    expect(ALL_STATES).toHaveLength(51);
    const ca = getStateBenchmark("CA");
    const hi = getStateBenchmark("HI");
    expect(ca.electricityCentsKwh).toBeGreaterThan(20);
    expect(hi.electricityCentsKwh).toBeGreaterThan(30);
    expect(ca.exportCreditRatio).toBeLessThan(0.5);
  });

  it("defaults 2026 cash purchases to $0 federal 25D credit while honoring state credits", () => {
    const nyInput = buildDefaultSolarInput("NY");
    const res = calculateSolarPayback(nyInput);
    expect(res.legacyFederalCreditUsd).toBe(0);
    expect(res.stateTaxCreditUsd).toBeGreaterThan(0);
    expect(res.stateTaxCreditUsd).toBeLessThanOrEqual(5000);
    expect(res.schedule).toHaveLength(25);
    // Verify 0.5%/yr degradation strictly decreases output from Year 1 to Year 25
    expect(res.schedule[24].productionKwh).toBeLessThan(res.schedule[0].productionKwh);
    expect(res.schedule[24].productionKwh).toBeCloseTo(
      res.schedule[0].productionKwh * 0.995 ** 24,
      -1,
    );
  });

  it("detects solar loan dealer-fee trap and inflates principal by 1/(1 - dealerFee)", () => {
    const input = {
      ...buildDefaultSolarInput("TX"),
      financingMode: "solar-loan" as const,
      loanAprPct: 4.49,
      loanTermYears: 20,
      dealerFeePct: 25,
    };
    const res = calculateSolarPayback(input);
    expect(res.financedPrincipalUsd).toBeCloseTo(res.grossCashCostUsd / 0.75, -1);
    expect(res.dealerFeeTrapUsd).toBeGreaterThan(res.grossCashCostUsd * 0.3);
    expect(res.dealerFeeWarning).toContain("Dealer-Fee Trap Detected");
    expect(res.effectiveFinancedPricePerWatt).toBeGreaterThan(input.cashPricePerWatt);
  });

  it("improves blended kWh value in CA NEM 3.0 when battery self-consumption is enabled", () => {
    const noBat = calculateSolarPayback({
      ...buildDefaultSolarInput("CA"),
      pairedWithBatterySelfConsumption: false,
    });
    const withBat = calculateSolarPayback({
      ...buildDefaultSolarInput("CA"),
      pairedWithBatterySelfConsumption: true,
    });
    expect(withBat.effectiveBlendedRateCents).toBeGreaterThan(noBat.effectiveBlendedRateCents);
    expect(withBat.netSavings25YrUsd).toBeGreaterThan(noBat.netSavings25YrUsd);
  });

  it("computes standard loan amortization and round-trips shareable URL state", () => {
    const pmt = monthlyAmortizedPayment(25_000, 6.0, 20);
    expect(pmt).toBeCloseTo(179.11, 1);

    const orig = {
      ...buildDefaultSolarInput("NJ"),
      monthlyElectricBillUsd: 290,
      financingMode: "solar-loan" as const,
      dealerFeePct: 18,
      loanAprPct: 5.99,
      extraStateUtilityRebateUsd: 1500,
    };
    const qs = serializeSolarInputToParams(orig);
    const parsed = parseSolarInputFromParams(qs);
    expect(parsed.stateCode).toBe("NJ");
    expect(parsed.monthlyElectricBillUsd).toBe(290);
    expect(parsed.financingMode).toBe("solar-loan");
    expect(parsed.dealerFeePct).toBe(18);
    expect(parsed.extraStateUtilityRebateUsd).toBe(1500);
  });
});
