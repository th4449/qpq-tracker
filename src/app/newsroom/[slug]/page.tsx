// src/app/newsroom/[slug]/page.tsx
// Newsroom article page. Renders either an original Anti-Corruption Action
// case study (meta.original) or a republished third-party article verbatim
// (with attribution, canonical link to the original, and the outlet's
// republication tracking pixel), followed by the clearly separated QPQ
// Tracker companion analysis when one exists.

import type { Metadata, ResolvingMetadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getAllNewsroomArticles, getNewsroomArticle } from "@/lib/newsroom";
import { JsonLd } from "@/components/seo/JsonLd";
import { DATA_CENTER_STUDY_ID, ORG_ID, SITE_URL, breadcrumbs, graph, openGraphArticle } from "@/lib/seo";

/** ISO date as "December 15, 2026"; noon UTC keeps the day in every US zone */
function longDate(iso: string) {
  return new Date(iso + "T12:00:00Z").toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

export function generateStaticParams() {
  return getAllNewsroomArticles().map((a) => ({ slug: a.meta.slug }));
}

export async function generateMetadata(
  props: {
    params: Promise<{ slug: string }>;
  },
  parent: ResolvingMetadata,
): Promise<Metadata> {
  const params = await props.params;
  const article = getNewsroomArticle(params.slug);
  if (!article) return {};
  const { meta } = article;
  // The site's card image is defined in the root segment and would be lost
  // by this page's own openGraph, so it is passed through from the parent.
  const images = (await parent).openGraph?.images;
  return {
    title: meta.title,
    description: meta.summary,
    // For republished pieces the canonical points at the original
    // publisher, who search engines should treat as the source. An
    // original case study is its own source and keeps the root layout's
    // self-referencing canonical, so the key is left out rather than set
    // to undefined, which would erase the inherited value.
    ...(meta.original ? {} : { alternates: { canonical: meta.originalUrl } }),
    openGraph: openGraphArticle({
      title: meta.title,
      description: meta.summary,
      publishedTime: meta.publishedAt,
      modifiedTime: meta.updatedAt ?? meta.republishedAt,
      authors: [meta.author],
      section: meta.original ? "Case studies" : "Newsroom",
      images,
    }),
  };
}

// Structured data for original case studies only. A republished article is
// the original outlet's work; its canonical already says so, and we do not
// describe it as ours.
function articleJsonLd(meta: NonNullable<ReturnType<typeof getNewsroomArticle>>["meta"]) {
  const url = `${SITE_URL}/newsroom/${meta.slug}`;
  const isDataCenterStudy = meta.slug === "who-paid-for-the-data-centers";
  return graph(
    {
      "@type": "AnalysisNewsArticle",
      "@id": `${url}#article`,
      headline: meta.title,
      description: meta.summary,
      url,
      mainEntityOfPage: url,
      datePublished: meta.publishedAt,
      dateModified: meta.updatedAt ?? meta.republishedAt,
      author: { "@id": ORG_ID },
      publisher: { "@id": ORG_ID },
      inLanguage: "en-US",
      isAccessibleForFree: true,
      articleSection: "Case studies",
      ...(isDataCenterStudy ? { isBasedOn: { "@id": DATA_CENTER_STUDY_ID } } : {}),
    },
    breadcrumbs([
      ["QPQ Tracker", "/"],
      ["Newsroom", "/newsroom"],
      [meta.title, `/newsroom/${meta.slug}`],
    ]),
  );
}

export default async function NewsroomArticlePage(
  props: {
    params: Promise<{ slug: string }>;
  }
) {
  const params = await props.params;
  const article = getNewsroomArticle(params.slug);
  if (!article) notFound();
  const { meta, Body, Analysis } = article;

  const publishedDisplay = longDate(meta.publishedAt);

  return (
    <div className="max-w-3xl mx-auto">
      {meta.original && <JsonLd data={articleJsonLd(meta)} />}
      <div className="mb-6">
        <Link
          href="/newsroom"
          className="text-[11px] text-[#64748B] hover:text-[#2563EB]"
        >
          &larr; Newsroom
        </Link>
      </div>

      {/* ── Republished article ─────────────────────────────────── */}
      <article className="bg-white border border-[#D9DEE4] rounded-lg p-6 sm:p-8">
        <div className="flex items-center gap-2 mb-4">
          {meta.original ? (
            <span className="text-[10px] px-2 py-0.5 rounded uppercase tracking-wide font-medium bg-[#FDF6EC] text-[#8a6d3b] border border-[#E5D5B8]">
              QPQ Tracker case study
            </span>
          ) : (
            <span className="text-[10px] px-2 py-0.5 rounded uppercase tracking-wide font-medium bg-[#E0F2FE] text-[#0369A1]">
              Republished from {meta.source}
            </span>
          )}
        </div>

        <h1 className="text-[24px] leading-[1.25] font-semibold tracking-[-0.02em] text-[#10132A] mb-3">
          {meta.title}
        </h1>
        <p className="text-[12px] text-[#64748B] mb-6 pb-6 border-b border-[#E2E8F0]">
          {meta.original
            ? <>By {meta.author} &middot; {publishedDisplay}</>
            : <>By {meta.author} &middot; {meta.source} &middot; {publishedDisplay}</>}
        </p>

        <Body />

        <footer className="mt-8 pt-5 border-t border-[#E2E8F0]">
          <p className="text-[12px] text-[#64748B] leading-relaxed">
            {meta.licenseNote}
            {!meta.original && (
              <>
                {" "}
                <a
                  href={meta.originalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#2563EB] underline"
                >
                  View the original article
                </a>
                .
              </>
            )}
          </p>
          {meta.trackingPixelUrl && (
            // Republication tracking pixel requested by the original
            // outlet — lets them count republished reads.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={meta.trackingPixelUrl}
              width={1}
              height={1}
              alt=""
              style={{ display: "none" }}
              referrerPolicy="unsafe-url"
            />
          )}
        </footer>
      </article>

      {/* ── QPQ Tracker companion analysis ──────────────────────── */}
      {Analysis && (
        <section
          id="qpq-analysis"
          className="mt-8 bg-white border border-[#D9DEE4] rounded-lg overflow-hidden"
        >
          <div className="h-1.5 bg-[#4F46E5]" />
          <div className="p-6 sm:p-8">
            <div className="flex items-center gap-2 mb-4">
              <span className="text-[10px] px-2 py-0.5 rounded uppercase tracking-wide font-medium bg-[#EEF2FF] text-[#4F46E5]">
                QPQ Tracker analysis
              </span>
            </div>
            <h2 className="text-[20px] leading-[1.3] font-semibold tracking-[-0.02em] text-[#10132A] mb-2">
              {meta.analysisTitle ?? "What our data adds"}
            </h2>
            <p className="text-[12px] text-[#64748B] mb-6 pb-6 border-b border-[#E2E8F0]">
              By the QPQ Tracker team &middot; This analysis is ours, not the
              original publisher&rsquo;s. Every linked name opens its full
              profile in our database.
              {meta.updatedAt && <> Updated {longDate(meta.updatedAt)}.</>}
            </p>
            <Analysis />
          </div>
        </section>
      )}
    </div>
  );
}
