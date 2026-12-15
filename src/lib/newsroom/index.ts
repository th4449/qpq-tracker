// src/lib/newsroom/index.ts
// Newsroom registry — original Anti-Corruption Action case studies
// (marked `original: true` on their meta) plus republished third-party
// journalism and QPQ Tracker companion analysis. Articles are maintained
// as code (like curated investigations in src/lib/investigations.ts)
// because each republication is an editorial decision with license
// obligations attached: verbatim body, attribution, canonical link back
// to the original, and no photo reuse unless we hold the rights. Pages
// that render the registry must branch on `meta.original` so an original
// never reads as republished.

import type { ComponentType } from "react";
import {
  michiganSuperPacPrimaryMeta,
  MichiganSuperPacPrimaryBody,
  MichiganSuperPacPrimaryAnalysis,
} from "./michigan-super-pac-primary";
import { rulesCameFirstMeta, RulesCameFirstBody } from "./rules-came-first";
import {
  whoPaidForTheDataCentersMeta,
  WhoPaidForTheDataCentersBody,
} from "./who-paid-for-the-data-centers";
// "Twenty-Two Minutes" is temporarily unpublished — pulled from ARTICLES
// below but the source in ./twenty-two-minutes.tsx is kept as-is.

export type NewsroomArticleMeta = {
  slug: string;
  /** Headline as published by the original outlet */
  title: string;
  /** Original outlet name, e.g. "OpenSecrets" */
  source: string;
  /** Byline as published */
  author: string;
  /** Original publication date (ISO) */
  publishedAt: string;
  /** Date we republished (ISO) */
  republishedAt: string;
  /** Date our companion analysis was last updated (ISO), when it has been */
  updatedAt?: string;
  /** Canonical URL of the original article */
  originalUrl: string;
  /** One-paragraph summary for the index page + meta description */
  summary: string;
  /** Short license/republication note rendered under the article */
  licenseNote: string;
  /** Optional 1x1 tracking pixel the outlet asks republishers to keep */
  trackingPixelUrl?: string;
  /** Whether we ship a companion QPQ Tracker analysis */
  hasAnalysis: boolean;
  /** Headline for the companion analysis section */
  analysisTitle?: string;
  /**
   * True for original Anti-Corruption Action work (case studies) rather than
   * republished third-party journalism. Changes the badge and footer wording
   * on the article page — an original piece must not read "Republished from".
   */
  original?: boolean;
};

export type NewsroomArticle = {
  meta: NewsroomArticleMeta;
  Body: ComponentType;
  Analysis?: ComponentType;
};

const ARTICLES: NewsroomArticle[] = [
  // The data center case study leads: it is the site's current investigation
  // (/data-centers) and the study behind it is the largest on the site.
  {
    meta: whoPaidForTheDataCentersMeta,
    Body: WhoPaidForTheDataCentersBody,
  },
  {
    meta: rulesCameFirstMeta,
    Body: RulesCameFirstBody,
  },
  {
    meta: michiganSuperPacPrimaryMeta,
    Body: MichiganSuperPacPrimaryBody,
    Analysis: MichiganSuperPacPrimaryAnalysis,
  },
];

export function getAllNewsroomArticles(): NewsroomArticle[] {
  return ARTICLES;
}

export function getNewsroomArticle(slug: string): NewsroomArticle | null {
  return ARTICLES.find((a) => a.meta.slug === slug) ?? null;
}
