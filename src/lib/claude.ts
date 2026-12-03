import "server-only";
import Anthropic from "@anthropic-ai/sdk";

const clients = new Map<string, Anthropic>();

export type CreditsTier = "paid" | "free" | "anonymous";

/**
 * Server-side Claude client routed through claude-credits-router.
 * Hardened defaults: maxRetries: 0 and 22s timeout so routes always stay well under Vercel maxDuration (30s).
 */
export function claude(feature: string, { tier }: { tier?: CreditsTier } = {}): Anthropic {
  const cacheKey = tier ? `${feature}|${tier}` : feature;
  let client = clients.get(cacheKey);
  if (!client) {
    const apiKey = process.env.CREDITS_ROUTER_API_KEY?.trim();
    if (!apiKey) {
      throw new Error(
        "CREDITS_ROUTER_API_KEY is not set. Run: node ~/Dev/claude-credits-router/bin/credits.mjs dev-key voltpayback",
      );
    }
    const baseURL = (
      process.env.CREDITS_ROUTER_BASE_URL || "https://claude-credits-router.vercel.app/api"
    )
      .replace(/\/+$/, "")
      .replace(/\/v1$/, "");

    client = new Anthropic({
      apiKey,
      baseURL,
      maxRetries: 0,
      timeout: 22_000,
      defaultHeaders: {
        "x-credits-feature": feature,
        ...(tier ? { "x-credits-tier": tier } : {}),
      },
    });
    clients.set(cacheKey, client);
  }
  return client;
}

export function textOf(message: Anthropic.Message): string {
  return message.content.flatMap((block) => (block.type === "text" ? [block.text] : [])).join("");
}

export function isTemporarilyUnavailable(error: unknown): boolean {
  return error instanceof Anthropic.APIError && (error.status === 503 || error.status === 402 || error.status === 429 || error.status === 529);
}
