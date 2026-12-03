import { ImageResponse } from "next/og";
import { FEED_METADATA } from "@/lib/energy/benchmarks";

export const alt = "VoltPayback — 50-State Home Solar Payback, Battery Storage & Weekly EIA Energy Studio";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: "#14181F",
          color: "#F7F5F0",
          padding: "56px 64px",
          fontFamily: "system-ui, sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <div
              style={{
                width: 48,
                height: 48,
                borderRadius: 10,
                background: "#1E2530",
                border: "2px solid #D97706",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "#F59E0B",
                fontSize: 26,
                fontWeight: 700,
              }}
            >
              V
            </div>
            <div style={{ display: "flex", flexDirection: "column" }}>
              <span style={{ fontSize: 28, fontWeight: 700, letterSpacing: "-0.02em" }}>VoltPayback</span>
              <span style={{ fontSize: 13, color: "#9CA3AF", letterSpacing: "0.14em", textTransform: "uppercase" }}>
                VOLTPAYBACK.COM · HOME ENERGY TELEMETRY
              </span>
            </div>
          </div>
          <div
            style={{
              padding: "8px 16px",
              borderRadius: 999,
              border: "1px solid #374151",
              color: "#10B981",
              fontSize: 16,
              fontWeight: 600,
            }}
          >
            LIVE EIA + NREL BENCHMARKS
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 16, maxWidth: 960 }}>
          <div style={{ fontSize: 56, fontWeight: 700, lineHeight: 1.08, letterSpacing: "-0.03em" }}>
            50-State Solar Cost, Payback &amp; Home Electrification Studio
          </div>
          <div style={{ fontSize: 24, color: "#CBD5E1", lineHeight: 1.4 }}>
            Model 25-year solar break-even curves, detect hidden 15–35% loan dealer fees, size home batteries,
            track weekly EIA propane prices, and audit installer quotes.
          </div>
        </div>

        <div style={{ display: "flex", gap: 24 }}>
          <div
            style={{
              flex: 1,
              background: "#1C232E",
              border: "1px solid #2D3748",
              borderRadius: 12,
              padding: "18px 22px",
              display: "flex",
              flexDirection: "column",
            }}
          >
            <span style={{ fontSize: 13, color: "#94A3B8", textTransform: "uppercase" }}>U.S. EIA Electricity</span>
            <span style={{ fontSize: 30, fontWeight: 700, color: "#F59E0B", marginTop: 4 }}>
              {FEED_METADATA.electricity.usAverageCentsKwh}¢/kWh
            </span>
          </div>
          <div
            style={{
              flex: 1,
              background: "#1C232E",
              border: "1px solid #2D3748",
              borderRadius: 12,
              padding: "18px 22px",
              display: "flex",
              flexDirection: "column",
            }}
          >
            <span style={{ fontSize: 13, color: "#94A3B8", textTransform: "uppercase" }}>U.S. Weekly Propane</span>
            <span style={{ fontSize: 30, fontWeight: 700, color: "#10B981", marginTop: 4 }}>
              ${FEED_METADATA.propane.usAverageUsdGal.toFixed(3)}/gal
            </span>
          </div>
          <div
            style={{
              flex: 1,
              background: "#1C232E",
              border: "1px solid #2D3748",
              borderRadius: 12,
              padding: "18px 22px",
              display: "flex",
              flexDirection: "column",
            }}
          >
            <span style={{ fontSize: 13, color: "#94A3B8", textTransform: "uppercase" }}>U.S. Natural Gas</span>
            <span style={{ fontSize: 30, fontWeight: 700, color: "#F8FAFC", marginTop: 4 }}>
              ${FEED_METADATA.natGas.usAverageUsdTherm.toFixed(2)}/therm
            </span>
          </div>
        </div>
      </div>
    ),
    { ...size },
  );
}
