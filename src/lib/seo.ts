// src/lib/seo.ts
// The site's identity for search engines, social cards and AI crawlers:
// the canonical origin, the publisher, and the schema.org nodes that every
// page's JSON-LD refers back to by @id. Page files add their own nodes
// (Dataset, Report, Article) and point at these rather than restating them.

import type { Metadata } from "next";

export const SITE_URL = "https://www.purchasingpolicy.org";
export const SITE_NAME = "Quid Pro Quo (QPQ) Tracker";
export const SITE_ALT_NAME = "PurchasingPolicy.org";
export const SITE_DESCRIPTION =
  "The Quid Pro Quo (QPQ) Tracker is a free, nonpartisan public database from Anti-Corruption Action, a 501(c)(3), that shows where political money comes from and which votes, rules and contracts follow.";

export const ORG_ID = `${SITE_URL}/#organization`;
export const WEBSITE_ID = `${SITE_URL}/#website`;

export function absoluteUrl(path: string): string {
  return new URL(path, SITE_URL).toString();
}

/**
 * Open Graph for an article-type page. A page's openGraph replaces the
 * parent's rather than merging with it, so the site name, locale and the
 * self-referencing url are restated here, and the card image has to be
 * passed in: a page below the segment that defines opengraph-image.tsx
 * otherwise loses it. Callers read it from generateMetadata's parent:
 * `(await parent).openGraph?.images`. The key is set only when an image is
 * given: Next checks hasOwnProperty("images") before adding a segment's own
 * opengraph-image.tsx, so an undefined key would suppress it.
 */
export function openGraphArticle(fields: {
  title: string;
  description: string;
  publishedTime: string;
  modifiedTime?: string;
  authors?: string[];
  section?: string;
  images?: NonNullable<Metadata["openGraph"]>["images"];
}) {
  return {
    ...(fields.images ? { images: fields.images } : {}),
    type: "article" as const,
    siteName: SITE_NAME,
    locale: "en_US",
    url: "./",
    title: fields.title,
    description: fields.description,
    publishedTime: `${fields.publishedTime}T12:00:00Z`,
    modifiedTime: fields.modifiedTime ? `${fields.modifiedTime}T12:00:00Z` : undefined,
    authors: fields.authors ?? ["Anti-Corruption Action"],
    section: fields.section ?? "Investigations",
  };
}

/** Anti-Corruption Action, the publisher. */
export const organizationNode = {
  "@type": ["Organization", "NGO"],
  "@id": ORG_ID,
  name: "Anti-Corruption Action",
  alternateName: "The Dekleptocracy Project",
  url: "https://anticorruptionaction.org",
  logo: {
    "@type": "ImageObject",
    url: `${SITE_URL}/qpq_mark.svg`,
  },
  nonprofitStatus: "Nonprofit501c3",
  taxID: "85-3315551",
  email: "info@anticorruptionaction.org",
  address: {
    "@type": "PostalAddress",
    streetAddress: "2611 S Clark St, Suite 600",
    addressLocality: "Arlington",
    addressRegion: "VA",
    postalCode: "22202",
    addressCountry: "US",
  },
};

/** The site itself, with a search action so engines can offer a site search box. */
export const websiteNode = {
  "@type": "WebSite",
  "@id": WEBSITE_ID,
  name: SITE_NAME,
  alternateName: [SITE_ALT_NAME, "QPQ Tracker"],
  url: SITE_URL,
  description: SITE_DESCRIPTION,
  inLanguage: "en-US",
  publisher: { "@id": ORG_ID },
  potentialAction: {
    "@type": "SearchAction",
    target: {
      "@type": "EntryPoint",
      urlTemplate: `${SITE_URL}/search?q={search_term_string}`,
    },
    "query-input": "required name=search_term_string",
  },
};

/** A BreadcrumbList from [label, path] pairs, home first. */
export function breadcrumbs(items: [string, string][]) {
  return {
    "@type": "BreadcrumbList",
    itemListElement: items.map(([name, path], i) => ({
      "@type": "ListItem",
      position: i + 1,
      name,
      item: absoluteUrl(path),
    })),
  };
}

/** Wraps nodes in one @graph document. */
export function graph(...nodes: Record<string, unknown>[]) {
  return { "@context": "https://schema.org", "@graph": nodes };
}

// ---------------------------------------------------------------------------
// The data center study. One set of facts, used by the four pages that
// present it (/data-centers, /findings, /report, the case study) so the
// structured data agrees with itself.
// ---------------------------------------------------------------------------

export const DATA_CENTER_STUDY = {
  /** Published, per the report's status line. */
  published: "2026-10-22",
  /**
   * Day the latest change to the report text (docs/reports/QPQ-Data-Center-Study.md)
   * reached main. Update it when that file changes.
   */
  modified: "2026-12-10",
  /** Filing window the study reads. */
  temporalCoverage: "2023-01-01/2026-10-20",
  /**
   * States in the live figures (data_center_study_cache, totals.states). 17
   * since West Virginia joined on 2026-12-07 (migrations 381 to 383). The
   * report added West Virginia to section 6.3 the same day (section 12.5), so
   * `name` and `description` below say 17 as well. They follow the report
   * text, not the cache.
   */
  liveStates: 17,
  name: "Who Paid for the Data Centers: political money, the politicians who took it, and the policy results in 17 states and Washington, 2023 to 2026",
  shortName: "Who Paid for the Data Centers",
  description:
    "A QPQ Tracker study of the political money behind the US data center boom. It names the utilities and hyperscalers that paid, the governors, legislators and utility commissioners who took the money, and the sales-tax exemptions, gas-plant certifications, cost-allocation orders, vetoes and votes that followed in 17 states and in Washington. Every figure is checked against the filing system it came from and recorded in a verification log.",
  keywords: [
    "data centers",
    "campaign finance",
    "political contributions",
    "utilities",
    "hyperscalers",
    "Dominion Energy",
    "public service commission",
    "sales tax exemption",
    "gas plants",
    "cost allocation",
    "AI preemption",
    "super PAC",
    "Virginia",
    "Georgia",
    "Louisiana",
    "Texas",
    "Ohio",
  ],
  states: 16,
} as const;

export const DATA_CENTER_STUDY_ID = `${SITE_URL}/data-centers/report#report`;
export const DATA_CENTER_DATASET_ID = `${SITE_URL}/data-centers#dataset`;

/** The report, the document of record. */
export const dataCenterReportNode = {
  "@type": "Report",
  "@id": DATA_CENTER_STUDY_ID,
  headline: DATA_CENTER_STUDY.shortName,
  name: DATA_CENTER_STUDY.name,
  description: DATA_CENTER_STUDY.description,
  url: `${SITE_URL}/data-centers/report`,
  datePublished: DATA_CENTER_STUDY.published,
  dateModified: DATA_CENTER_STUDY.modified,
  author: { "@id": ORG_ID },
  publisher: { "@id": ORG_ID },
  inLanguage: "en-US",
  isAccessibleForFree: true,
  keywords: DATA_CENTER_STUDY.keywords.join(", "),
  about: [
    { "@type": "Thing", name: "Data center political contributions in the United States" },
    { "@type": "Thing", name: "State utility regulation and data center demand" },
    { "@type": "Thing", name: "Data center sales-tax exemptions" },
    { "@type": "Thing", name: "Federal preemption of state AI law" },
  ],
  spatialCoverage: { "@type": "Place", name: "United States" },
  temporalCoverage: DATA_CENTER_STUDY.temporalCoverage,
  hasPart: [
    {
      "@type": "WebPageElement",
      name: "Findings",
      url: `${SITE_URL}/data-centers/findings`,
    },
  ],
  mainEntityOfPage: `${SITE_URL}/data-centers/report`,
};

/** The recomputed figures behind the guided walk, as a Dataset. */
export const dataCenterDatasetNode = {
  "@type": "Dataset",
  "@id": DATA_CENTER_DATASET_ID,
  name: `QPQ data center study: payers, recipients, votes and outcomes, ${DATA_CENTER_STUDY.liveStates} states and Washington, 2023 to 2026`,
  description:
    `Direct corporate-treasury and PAC contributions from utilities, hyperscalers and their trade groups to state and federal candidates and committees, matched to the data center bills, utility-commission orders, executive actions and elections those recipients decided on. Built from ${DATA_CENTER_STUDY.liveStates} state campaign finance systems, the Virginia Public Access Project, the FEC, the Senate lobbying database and legislative roll-call records. Recomputed nightly from the loaded filings.`,
  url: `${SITE_URL}/data-centers`,
  sameAs: `${SITE_URL}/data-centers/report`,
  creator: { "@id": ORG_ID },
  publisher: { "@id": ORG_ID },
  isAccessibleForFree: true,
  license: "https://creativecommons.org/publicdomain/zero/1.0/",
  inLanguage: "en-US",
  keywords: DATA_CENTER_STUDY.keywords.join(", "),
  temporalCoverage: DATA_CENTER_STUDY.temporalCoverage,
  spatialCoverage: { "@type": "Place", name: "United States" },
  datePublished: DATA_CENTER_STUDY.published,
  dateModified: DATA_CENTER_STUDY.modified,
  isBasedOn: [
    "https://www.fec.gov/data/",
    "https://www.vpap.org/",
    "https://lda.senate.gov/",
  ],
  citation: `Anti-Corruption Action. Who Paid for the Data Centers. 2026. ${absoluteUrl("/data-centers/report")}`,
  measurementTechnique:
    "Contributions are read as filed and reported by money type (corporate treasury, PAC, executive), never summed across types. Each figure is checked against the filing system it came from.",
};
