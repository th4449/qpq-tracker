// src/app/sitemap.ts
// The editorial and navigational surface, which robots.ts already advertises
// at /sitemap.xml. The 542,000 entity pages are left out on purpose: they are
// reachable by link from every case study and leaderboard, and a sitemap that
// listed them would invite the crawl storm robots.ts exists to prevent. Routes
// robots.ts disallows (/compare, /money-flow, /israel-lobby, /sectors, /api)
// are left out too.

import type { MetadataRoute } from "next";
import { SITE_URL, DATA_CENTER_STUDY } from "@/lib/seo";
import { STATE_SLUGS } from "@/lib/data-centers";
import { getAllNewsroomArticles } from "@/lib/newsroom";

type Entry = MetadataRoute.Sitemap[number];

const studyModified = new Date(DATA_CENTER_STUDY.modified);

function page(
  path: string,
  priority: number,
  changeFrequency: Entry["changeFrequency"],
  lastModified?: Date,
): Entry {
  return { url: `${SITE_URL}${path}`, priority, changeFrequency, lastModified };
}

export default function sitemap(): MetadataRoute.Sitemap {
  const studyPages: Entry[] = [
    page("/data-centers", 0.9, "daily", studyModified),
    page("/data-centers/findings", 0.9, "weekly", studyModified),
    page("/data-centers/report", 0.9, "weekly", studyModified),
    ...Object.values(STATE_SLUGS).map((slug) => page(`/data-centers/${slug}`, 0.8, "weekly", studyModified)),
  ];

  const newsroom: Entry[] = getAllNewsroomArticles()
    // Republished third-party pieces carry a canonical to the original
    // publisher, so only original case studies belong in our sitemap.
    .filter((a) => a.meta.original)
    .map((a) => page(`/newsroom/${a.meta.slug}`, 0.8, "monthly", new Date(a.meta.republishedAt)));

  const editorial: Entry[] = [
    page("/", 1.0, "daily"),
    page("/newsroom", 0.7, "weekly"),
    page("/about", 0.6, "monthly"),
    page("/methodology", 0.6, "monthly"),
    page("/methodology/chain-attribution", 0.5, "monthly"),
    page("/methodology/policy-spending", 0.5, "monthly"),
    page("/pages", 0.5, "monthly"),
    page("/investigations", 0.6, "weekly"),
    page("/donate", 0.4, "yearly"),
  ];

  const trackers: Entry[] = [
    "/leaderboard",
    "/explore",
    "/timeline",
    "/votes",
    "/elections",
    "/lobbying",
    "/lobbying/revolving-door",
    "/fara",
    "/insider-trading",
    "/insider-trading/congressional",
    "/insider-trading/corporate",
    "/insider-trading/co-trading",
    "/insider-trading/crypto-policy",
    "/think-tanks",
    "/trump-inc",
    "/deregulation",
    "/regulations",
    "/regulatory",
    "/policy",
    "/committees",
    "/geography",
  ].map((p) => page(p, 0.5, "weekly"));

  return [...editorial, ...studyPages, ...newsroom, ...trackers];
}
