import { afterEach, describe, expect, it, vi } from "vitest";
import { registerWebMcpTools, WEBMCP_MAX_OUTPUT_CHARS } from "@/hooks/useWebMcpTools";
import type { WebMcpRegisterToolOptions, WebMcpToolDefinition } from "@/types/webmcp";
import { solarPaybackWebMcpTools } from "@/lib/webmcp/solar-payback-tool";
import { calculateSolarTiltForAgent, solarTiltWebMcpTools } from "@/lib/webmcp/solar-tilt-tool";

function installFakeModelContext() {
  const registered = new Map<string, WebMcpToolDefinition>();
  const registerTool = vi.fn(async (tool: WebMcpToolDefinition, options: WebMcpRegisterToolOptions = {}) => {
    if (options.signal?.aborted) throw options.signal.reason;
    if (registered.has(tool.name)) throw new DOMException("Duplicate tool name", "InvalidStateError");
    registered.set(tool.name, tool);
    options.signal?.addEventListener("abort", () => registered.delete(tool.name), { once: true });
    return undefined;
  });
  vi.stubGlobal("document", { modelContext: { registerTool, waitForToolsUntil: vi.fn() } });
  return { registered, registerTool };
}

async function call(tool: WebMcpToolDefinition | undefined, input: Record<string, unknown>) {
  expect(tool).toBeDefined();
  const result = await tool!.execute(input, { signal: new AbortController().signal });
  const json = JSON.stringify(result);
  expect(json.length).toBeLessThanOrEqual(WEBMCP_MAX_OUTPUT_CHARS);
  expect(result).not.toHaveProperty("content");
  return JSON.parse(json) as Record<string, unknown>;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("WebMCP tools (document.modelContext)", () => {
  it("is a silent no-op when the browser has no document.modelContext", () => {
    vi.stubGlobal("document", {});
    expect(registerWebMcpTools(solarPaybackWebMcpTools)).toBeNull();
  });

  it("registers read-only tools, returns compact plain JSON, and unregisters via AbortSignal", async () => {
    const { registered, registerTool } = installFakeModelContext();
    const registration = registerWebMcpTools(solarPaybackWebMcpTools);
    expect(registration).not.toBeNull();
    await registration!.ready;

    expect(registerTool).toHaveBeenCalledTimes(solarPaybackWebMcpTools.length);
    for (const [tool, options] of registerTool.mock.calls) {
      expect(tool.name).toMatch(/^[A-Za-z0-9_.-]{1,30}$/);
      expect(tool.description.length).toBeLessThanOrEqual(500);
      expect(tool.inputSchema).toMatchObject({ type: "object" });
      expect(tool.annotations).toMatchObject({ readOnlyHint: true, consequentialHint: false });
      expect(options?.signal).toBeInstanceOf(AbortSignal);
    }
    expect([...registered.keys()]).toEqual(solarPaybackWebMcpTools.map((t) => t.name));

    const tool = registered.get("calculate_solar_payback");
    const auto = await call(tool, { state: "ca", monthly_electric_bill_usd: 250 });
    expect(auto).toMatchObject({ state: "CA" });
    expect(auto.net_cash_cost_usd as number).toBeGreaterThan(0);
    expect(auto.payback_years === null || (auto.payback_years as number) > 0).toBe(true);

    const fixed = await call(tool, { state: "Texas", monthly_electric_bill_usd: 180, system_size_kw: 8 });
    expect(fixed).toMatchObject({ state: "TX" });
    expect(Math.abs((fixed.system_size_kw as number) - 8)).toBeLessThan(0.5);

    expect(await call(tool, { state: "Atlantis", monthly_electric_bill_usd: 200 })).toHaveProperty("error");
    expect(await call(tool, { state: "CA", monthly_electric_bill_usd: Number.POSITIVE_INFINITY })).toHaveProperty("error");
    expect(await call(tool, { state: "CA", monthly_electric_bill_usd: 200, system_size_kw: 500 })).toHaveProperty("error");

    registration!.controller.abort();
    expect(registered.size).toBe(0);
  });

  it("registers the read-only solar panel tilt tool for both hemispheres with guarded inputs", async () => {
    const { registered, registerTool } = installFakeModelContext();
    const registration = registerWebMcpTools(solarTiltWebMcpTools);
    expect(registration).not.toBeNull();
    await registration!.ready;

    expect(registerTool).toHaveBeenCalledTimes(solarTiltWebMcpTools.length);
    for (const [tool] of registerTool.mock.calls) {
      expect(tool.name).toMatch(/^[A-Za-z0-9_.-]{1,30}$/);
      expect(tool.description.length).toBeLessThanOrEqual(500);
      expect(tool.inputSchema).toMatchObject({ type: "object", required: ["latitude_deg"] });
      expect(tool.annotations).toMatchObject({ readOnlyHint: true, consequentialHint: false });
    }
    // Tool names must not collide with the Solar Payback studio's tools
    const names = [...solarPaybackWebMcpTools, ...solarTiltWebMcpTools].map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);

    const tool = registered.get("calculate_solar_panel_tilt");
    const north = await call(tool, { latitude_deg: 40 });
    expect(north).toMatchObject({
      latitude_deg: 40,
      hemisphere: "N",
      ideal_facing: "South (180 deg)",
      optimal_fixed_tilt_deg: 33.5,
      latitude_rule_tilt_deg: 40,
      summer_solstice_noon_sun_deg: 73.5,
      winter_solstice_noon_sun_deg: 26.6,
    });
    expect(north).not.toHaveProperty("array");
    const twoSeason = north.two_season as Record<string, number | string>;
    expect(twoSeason.summer_tilt_deg as number).toBeLessThan(33.5);
    expect(twoSeason.winter_tilt_deg as number).toBeGreaterThan(33.5);
    expect(twoSeason.switch_to_summer).toMatch(/^(Mar|Apr) /);

    const roof = await call(tool, { latitude_deg: -33.87, roof_pitch_rise_per_12: 5, azimuth_deg: 45 });
    expect(roof).toMatchObject({ hemisphere: "S", ideal_facing: "North (0 deg)" });
    const array = roof.array as Record<string, number | string>;
    expect(array.tilt_deg).toBe(22.6);
    expect(array.facing).toBe("Northeast (45 deg)");
    expect(array.capture_pct_of_optimal as number).toBeGreaterThan(85);
    expect(array.capture_pct_of_optimal as number).toBeLessThan(100);
    expect(array.azimuth_loss_pct as number).toBeGreaterThan(0);

    const byDegrees = await call(tool, { latitude_deg: 51.5, roof_pitch_deg: 35, roof_pitch_rise_per_12: 2 });
    expect((byDegrees.array as Record<string, number>).tilt_deg).toBe(35);

    expect(await call(tool, {})).toHaveProperty("error");
    expect(await call(tool, { latitude_deg: null })).toHaveProperty("error");
    expect(await call(tool, { latitude_deg: 80 })).toHaveProperty("error");
    expect(await call(tool, { latitude_deg: "north" })).toHaveProperty("error");
    expect(await call(tool, { latitude_deg: 40, roof_pitch_deg: 75 })).toHaveProperty("error");
    expect(await call(tool, { latitude_deg: 40, roof_pitch_rise_per_12: Number.POSITIVE_INFINITY })).toHaveProperty("error");
    expect(await call(tool, { latitude_deg: 40, azimuth_deg: 400 })).toHaveProperty("error");

    registration!.controller.abort();
    expect(registered.size).toBe(0);
  });

  it("rejects non-numeric tilt tool input instead of coercing it to 0", () => {
    // Non-object input returns an error rather than throwing
    const nonObjects: unknown[] = [null, undefined, "40", 40, true, [], [40]];
    for (const bad of nonObjects) {
      expect(() => calculateSolarTiltForAgent(bad)).not.toThrow();
      expect(calculateSolarTiltForAgent(bad)).toHaveProperty("error");
    }

    // latitude_deg: only finite numbers or non-empty decimal strings
    const badLatitudes: unknown[] = ["", "   ", "\t\n", true, false, [], [40], {}, { valueOf: () => 40 }, "abc", "40deg", "0x10", "Infinity", Number.NaN, Number.NEGATIVE_INFINITY];
    for (const latitude_deg of badLatitudes) {
      const result = calculateSolarTiltForAgent({ latitude_deg });
      expect(result, JSON.stringify(latitude_deg) ?? String(latitude_deg)).toHaveProperty("error");
    }
    expect(calculateSolarTiltForAgent({ latitude_deg: "40" })).toMatchObject({ latitude_deg: 40, optimal_fixed_tilt_deg: 33.5 });
    expect(calculateSolarTiltForAgent({ latitude_deg: " -33.87 " })).toMatchObject({ latitude_deg: -33.87, hemisphere: "S" });
    expect(calculateSolarTiltForAgent({ latitude_deg: 0 })).toMatchObject({ latitude_deg: 0, optimal_fixed_tilt_deg: 0 });
    expect(calculateSolarTiltForAgent({ latitude_deg: "4e1" })).toMatchObject({ latitude_deg: 40 });

    // Optional fields: empty strings, whitespace, booleans, arrays and objects are errors, never a 0° roof
    const optionalKeys = ["roof_pitch_rise_per_12", "roof_pitch_deg", "azimuth_deg"] as const;
    for (const key of optionalKeys) {
      const badValues: unknown[] = ["", "   ", true, false, [], [6], {}, "six", Number.NaN];
      for (const bad of badValues) {
        const result = calculateSolarTiltForAgent({ latitude_deg: 40, [key]: bad });
        expect(result, `${key}=${JSON.stringify(bad)}`).toHaveProperty("error");
        expect(result).not.toHaveProperty("array");
      }
      // undefined and null mean "omitted", not zero
      for (const omitted of [undefined, null]) {
        const result = calculateSolarTiltForAgent({ latitude_deg: 40, [key]: omitted });
        expect(result).not.toHaveProperty("error");
        expect(result).not.toHaveProperty("array");
      }
    }

    // Numeric strings are still accepted, and an explicit 0 is a real flat roof
    expect(calculateSolarTiltForAgent({ latitude_deg: 40, roof_pitch_deg: "30", azimuth_deg: " 225 " })).toMatchObject({
      array: { tilt_deg: 30, facing: "Southwest (225 deg)" },
    });
    expect(calculateSolarTiltForAgent({ latitude_deg: 40, roof_pitch_rise_per_12: "6" })).toMatchObject({
      array: { tilt_deg: 26.6 },
    });
    expect(calculateSolarTiltForAgent({ latitude_deg: 40, roof_pitch_deg: 0 })).toMatchObject({ array: { tilt_deg: 0 } });
  });
});
