"use client";

import { Analytics } from "@vercel/analytics/next";
import { stripUrlForAnalytics } from "@/lib/analytics";

/** Vercel Analytics with calculator inputs stripped from every reported page URL. */
export function SiteAnalytics() {
  return <Analytics beforeSend={(event) => ({ ...event, url: stripUrlForAnalytics(event.url) })} />;
}
