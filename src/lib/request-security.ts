/** Strict 415 guard: true ONLY when media type (ignoring parameters) is exact `application/json`. */
export function isExactJsonContentType(request: Request): boolean {
  const mediaType = (request.headers.get("content-type") ?? "").split(";")[0]?.trim().toLowerCase();
  return mediaType === "application/json";
}

/**
 * Strict 403 CSRF / credit-drain guard.
 * - Rejects `Sec-Fetch-Site: cross-site` even if Origin is absent.
 * - Rejects `Origin: null` or malformed Origin URLs.
 * - In production, strictly blocks `localhost` / `127.0.0.1` Origins.
 * - Permits same-origin requests matching Host or canonical `voltpayback.com` / `www.voltpayback.com`.
 * - Non-browser callers (curl / server tests) omitting both Origin and cross-site Sec-Fetch-Site are allowed.
 */
export function isAllowedOrigin(request: Request): boolean {
  const secFetchSite = request.headers.get("sec-fetch-site")?.trim().toLowerCase();
  if (secFetchSite === "cross-site") return false;

  const origin = request.headers.get("origin");
  if (!origin) return true;
  if (origin === "null") return false;

  let originHost: string;
  try {
    originHost = new URL(origin).host.toLowerCase();
  } catch {
    return false;
  }

  const isLocalOrigin =
    originHost === "localhost" ||
    originHost.startsWith("localhost:") ||
    originHost === "127.0.0.1" ||
    originHost.startsWith("127.0.0.1:");

  if (process.env.NODE_ENV === "production" && isLocalOrigin) {
    return false;
  }

  if (originHost === "voltpayback.com" || originHost === "www.voltpayback.com") {
    return true;
  }

  if (process.env.NODE_ENV !== "production" && isLocalOrigin) {
    return true;
  }

  const host = (request.headers.get("x-forwarded-host") || request.headers.get("host") || "")
    .split(",")[0]
    ?.trim()
    .toLowerCase();
  if (host && originHost === host) return true;

  return false;
}

/** True only for public http(s) URLs (no private IPv4, IPv6 literals, localhost, credentials, javascript:, data:). */
export function isSafeHttpUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase().replace(/\.$/, "");
    if (!host || !host.includes(".")) return false;
    if (
      host === "localhost" ||
      host.endsWith(".localhost") ||
      host.endsWith(".local") ||
      host.endsWith(".internal")
    ) {
      return false;
    }
    if (host.startsWith("[") || host.includes(":")) return false;
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
      const [a, b] = host.split(".").map(Number);
      if (
        a === 0 ||
        a === 10 ||
        a === 127 ||
        a >= 224 ||
        (a === 169 && b === 254) ||
        (a === 172 && b >= 16 && b <= 31) ||
        (a === 192 && b === 168) ||
        (a === 100 && b >= 64 && b <= 127)
      ) {
        return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}

export type SupportedImageMime = "image/jpeg" | "image/png" | "image/webp";

/** Verifies decoded image bytes via magic headers so spoofed MIME types are rejected. */
export function detectImageMagicMime(buf: Buffer): SupportedImageMime | null {
  if (buf.length < 12) return null;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return "image/png";
  }
  // WebP: RIFF....WEBP
  if (
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return "image/webp";
  }
  return null;
}

export function sanitizeUntrustedText(raw: string, maxLen = 6000): string {
  return raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, " ")
    .replace(/<\/?untrusted_[a-z0-9_]+>/gi, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

export function stripPhoneNumbers(text: string): string {
  return text
    .replace(/(?:\+?1[-.\s]?)?(?:\(\d{3}\)|\d{3})[-.\s]\d{3}[-.\s]\d{4}/g, "[phone omitted]")
    .replace(/\s+/g, " ")
    .trim();
}
