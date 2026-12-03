import type { NextConfig } from "next";
import path from "node:path";

/** The apex is canonical: www and production *.vercel.app hosts 308 permanently to it. */
const CANONICAL_ORIGIN = "https://voltpayback.com";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  turbopack: { root: path.resolve(process.cwd()) },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
          {
            key: "Content-Security-Policy",
            value:
              "default-src 'self'; script-src 'self' 'unsafe-inline' https://va.vercel-scripts.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; frame-ancestors 'self'; base-uri 'self'; object-src 'none'; form-action 'self'",
          },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=(), usb=(), payment=()",
          },
        ],
      },
    ];
  },
  async redirects() {
    const toApex = { destination: `${CANONICAL_ORIGIN}/:path*`, permanent: true } as const;
    return [
      { source: "/:path*", has: [{ type: "host", value: "www\\.voltpayback\\.com" }], ...toApex },
      ...(process.env.VERCEL_ENV === "production"
        ? [
            {
              source: "/:path*",
              has: [{ type: "host" as const, value: "voltpayback(?:-[a-z0-9-]+)?\\.vercel\\.app" }],
              ...toApex,
            },
          ]
        : []),
    ];
  },
};

export default nextConfig;
