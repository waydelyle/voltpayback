"use client";

import { useEffect, useRef } from "react";
import type { ModelContext, WebMcpToolDefinition } from "@/types/webmcp";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyWebMcpTool = WebMcpToolDefinition<any, any>;

const VALID_TOOL_NAME = /^[A-Za-z0-9_.-]{1,128}$/;
/** Chrome best-practice budget for a tool's serialized output. */
export const WEBMCP_MAX_OUTPUT_CHARS = 1500;

/** Returns `document.modelContext` when the browser exposes WebMCP, else null (SSR, Safari, Firefox, non-trial Chrome). */
export function getModelContext(): ModelContext | null {
  if (typeof document === "undefined") return null;
  const mc = document.modelContext;
  return mc && typeof mc.registerTool === "function" ? mc : null;
}

/** Runs a tool and guarantees a compact, plain-JSON result with no internal error details. */
async function runToolSafely(
  tool: AnyWebMcpTool | undefined,
  input: unknown,
  options: { signal: AbortSignal },
): Promise<unknown> {
  if (!tool) return { error: "Tool is no longer active on this page." };
  try {
    const safeInput = input && typeof input === "object" && !Array.isArray(input) ? input : {};
    const result = await tool.execute(safeInput as Record<string, unknown>, options);
    const serialized = JSON.stringify(result);
    if (serialized === undefined) return { error: "Tool produced no result." };
    if (serialized.length > WEBMCP_MAX_OUTPUT_CHARS) {
      return { error: "Result too large. Reduce the size of the input and try again." };
    }
    return JSON.parse(serialized) as unknown;
  } catch {
    return { error: "Invalid input. Check the parameters and try again." };
  }
}

export interface WebMcpRegistration {
  controller: AbortController;
  ready: Promise<void>;
}

/**
 * Registers pure client-side tools on `document.modelContext`.
 * Returns null when WebMCP is unsupported. Abort the returned controller to unregister every tool.
 * `resolveLatest` lets React callers swap in fresh closures without re-registering.
 */
export function registerWebMcpTools(
  tools: readonly AnyWebMcpTool[],
  resolveLatest: (name: string) => AnyWebMcpTool | undefined = (name) =>
    tools.find((t) => t.name === name),
): WebMcpRegistration | null {
  const mc = getModelContext();
  if (!mc) return null;

  const controller = new AbortController();
  const ready = (async () => {
    try {
      for (const tool of tools) {
        if (controller.signal.aborted) return;
        if (!VALID_TOOL_NAME.test(tool.name) || !tool.description.trim()) continue;

        await mc.registerTool(
          {
            ...tool,
            annotations: {
              readOnlyHint: true,
              consequentialHint: false,
              untrustedContentHint: false,
              ...tool.annotations,
            },
            execute: (input: Record<string, unknown>, opts: { signal: AbortSignal }) =>
              runToolSafely(resolveLatest(tool.name), input, opts),
          },
          { signal: controller.signal },
        );
      }
    } catch (err) {
      // Expected when StrictMode unmounts mid-registration; otherwise roll back the partial batch.
      if (!controller.signal.aborted) {
        controller.abort();
        if (process.env.NODE_ENV === "development") {
          console.warn("[WebMCP] Tool batch registration rolled back:", err);
        }
      }
    }
  })();

  try {
    mc.waitForToolsUntil?.(ready);
  } catch {
    // Optional readiness hint; ignore if unsupported.
  }
  return { controller, ready };
}

/**
 * Progressively registers pure client-side WebMCP tools for as long as the component is mounted.
 * Zero work and zero errors on SSR or browsers without WebMCP; StrictMode-safe via AbortController.
 */
export function useWebMcpTools(tools: readonly AnyWebMcpTool[]): void {
  const toolsRef = useRef(tools);

  useEffect(() => {
    toolsRef.current = tools;
  });

  // Re-register only when names/descriptions/schemas change, not on every render.
  const signature = tools
    .map((t) => `${t.name}:${t.description}:${JSON.stringify(t.inputSchema ?? null)}`)
    .join("|");

  useEffect(() => {
    const registration = registerWebMcpTools(toolsRef.current, (name) =>
      toolsRef.current.find((t) => t.name === name),
    );
    return () => registration?.controller.abort();
  }, [signature]);
}
