import type { Metadata } from "next";

export const SITE_NAME = "VoltPayback";
export const SITE_URL = "https://voltpayback.com";
export const SITE_EMAIL = "hello@voltpayback.com";

export function buildPageMetadata(params: {
  title: string;
  description: string;
  path: string;
  keywords?: string[];
}): Metadata {
  const canonical = params.path === "/" ? SITE_URL : `${SITE_URL}${params.path}`;
  return {
    title: params.title,
    description: params.description,
    keywords: params.keywords,
    alternates: { canonical },
    openGraph: {
      type: "website",
      siteName: SITE_NAME,
      title: params.title,
      description: params.description,
      url: canonical,
      locale: "en_US",
      images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: params.title }],
    },
    twitter: {
      card: "summary_large_image",
      title: params.title,
      description: params.description,
      images: ["/twitter-image"],
    },
  };
}

export function buildConnectedGraph(params: {
  path: string;
  pageTitle: string;
  pageDescription: string;
  breadcrumbs: Array<{ name: string; path: string }>;
  appName?: string;
  appCategory?: string;
  faqs?: Array<{ question: string; answer: string }>;
}) {
  const pageUrl = params.path === "/" ? SITE_URL : `${SITE_URL}${params.path}`;

  const graph: Array<Record<string, unknown>> = [
    {
      "@type": "Organization",
      "@id": `${SITE_URL}/#organization`,
      name: SITE_NAME,
      url: SITE_URL,
      email: SITE_EMAIL,
      logo: {
        "@type": "ImageObject",
        url: `${SITE_URL}/apple-icon`,
      },
    },
    {
      "@type": "WebSite",
      "@id": `${SITE_URL}/#website`,
      url: SITE_URL,
      name: SITE_NAME,
      publisher: { "@id": `${SITE_URL}/#organization` },
      inLanguage: "en-US",
    },
    {
      "@type": "WebPage",
      "@id": `${pageUrl}#webpage`,
      url: pageUrl,
      name: params.pageTitle,
      description: params.pageDescription,
      isPartOf: { "@id": `${SITE_URL}/#website` },
      about: { "@id": `${SITE_URL}/#organization` },
      inLanguage: "en-US",
    },
    {
      "@type": "BreadcrumbList",
      "@id": `${pageUrl}#breadcrumb`,
      itemListElement: params.breadcrumbs.map((b, idx) => ({
        "@type": "ListItem",
        position: idx + 1,
        name: b.name,
        item: b.path === "/" ? SITE_URL : `${SITE_URL}${b.path}`,
      })),
    },
  ];

  if (params.appName) {
    graph.push({
      "@type": "WebApplication",
      "@id": `${pageUrl}#app`,
      name: params.appName,
      url: pageUrl,
      applicationCategory: params.appCategory ?? "FinanceApplication",
      operatingSystem: "Any",
      offers: {
        "@type": "Offer",
        price: "0",
        priceCurrency: "USD",
      },
      publisher: { "@id": `${SITE_URL}/#organization` },
    });
  }

  if (params.faqs && params.faqs.length > 0) {
    graph.push({
      "@type": "FAQPage",
      "@id": `${pageUrl}#faq`,
      mainEntity: params.faqs.map((f) => ({
        "@type": "Question",
        name: f.question,
        acceptedAnswer: {
          "@type": "Answer",
          text: f.answer,
        },
      })),
    });
  }

  return {
    "@context": "https://schema.org",
    "@graph": graph,
  };
}
