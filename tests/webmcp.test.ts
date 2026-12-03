import { afterEach, describe, expect, it, vi } from "vitest";
import { registerWebMcpTools, WEBMCP_MAX_OUTPUT_CHARS } from "@/hooks/useWebMcpTools";
import type { WebMcpRegisterToolOptions, WebMcpToolDefinition } from "@/types/webmcp";
import { solarPaybackWebMcpTools } from "@/lib/webmcp/solar-payback-tool";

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
});
