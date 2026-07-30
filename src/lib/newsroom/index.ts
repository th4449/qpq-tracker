// src/lib/newsroom/index.ts
// Newsroom registry — republished third-party journalism plus QPQ
// Tracker companion analysis. Articles are maintained as code (like
// curated investigations in src/lib/investigations.ts) because each
// republication is an editorial decision with license obligations
// attached: verbatim body, attribution, canonical link back to the
// original, and no photo reuse unless we hold the rights.

import type { ComponentType } from "react";
import {
  michiganSuperPacPrimaryMeta,
  MichiganSuperPacPrimaryBody,
  MichiganSuperPacPrimaryAnalysis,
} from "./michigan-super-pac-primary";
import { rulesCameFirstMeta, RulesCameFirstBody } from "./rules-came-first";
import { twentyTwoMinutesMeta, TwentyTwoMinutesBody } from "./twenty-two-minutes";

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
  {
    meta: twentyTwoMinutesMeta,
    Body: TwentyTwoMinutesBody,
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
