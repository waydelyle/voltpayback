import type { MetadataRoute } from "next";
import { FEED_METADATA } from "@/lib/energy/benchmarks";
import { SITE_URL } from "@/lib/seo";

const ROUTES: Array<{ path: string; priority: number; changeFrequency: "weekly" | "monthly" }> = [
  { path: "/", priority: 1.0, changeFrequency: "weekly" },
  { path: "/solar-panel-tilt-angle-calculator", priority: 0.9, changeFrequency: "monthly" },
  { path: "/battery-backup-calculator", priority: 0.9, changeFrequency: "monthly" },
  { path: "/battery-runtime-calculator", priority: 0.9, changeFrequency: "monthly" },
  { path: "/propane-price-calculator", priority: 0.95, changeFrequency: "weekly" },
  { path: "/ev-charger-cost-calculator", priority: 0.9, changeFrequency: "monthly" },
  { path: "/heat-pump-vs-gas-calculator", priority: 0.9, changeFrequency: "weekly" },
  { path: "/methodology", priority: 0.7, changeFrequency: "monthly" },
  { path: "/about", priority: 0.5, changeFrequency: "monthly" },
  { path: "/privacy", priority: 0.4, changeFrequency: "monthly" },
  { path: "/terms", priority: 0.4, changeFrequency: "monthly" },
  { path: "/contact", priority: 0.4, changeFrequency: "monthly" },
];

export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date(FEED_METADATA.propane.reportDateIso || Date.now());
  return ROUTES.map((r) => ({
    url: r.path === "/" ? SITE_URL : `${SITE_URL}${r.path}`,
    lastModified,
    changeFrequency: r.changeFrequency,
    priority: r.priority,
  }));
}
