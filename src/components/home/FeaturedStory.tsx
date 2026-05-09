// src/components/home/FeaturedStory.tsx
//
// Editorial 3-act featured story for the homepage (Phase 1 P1-T2).
// Each visit to the homepage shows one detailed QPQ case study above
// the pattern grid. Designed to read like a newspaper feature: serif
// display type for headlines, generous whitespace, warm cream paper.

import Link from "next/link";
import type { FeaturedStory } from "@/lib/queries/featured-story";

type Props = {
  story: FeaturedStory;
};

export function FeaturedStory({ story }: Props) {
  return (
    <section
      aria-label="Featured investigation"
      className="relative px-4 sm:px-6 lg:px-8 py-16 sm:py-24"
      style={{
        // Warm cream paper background, slight gradient for depth.
        background:
          "linear-gradient(180deg, #F5EFE6 0%, #EFE7D9 100%)",
      }}
    >
      <div className="max-w-[860px] mx-auto">
        {/* Kicker / section label */}
        <div className="mb-6 flex items-center gap-3">
          <span className="text-[10px] uppercase tracking-[0.18em] font-semibold text-[#8B2D1B]">
            Featured Investigation
          </span>
          <span className="h-px flex-1 bg-[#8B2D1B]/30" />
        </div>

        {/* Hero line — serif display */}
        <h2
          className="text-[34px] sm:text-[44px] md:text-[52px] leading-[1.05] tracking-[-0.02em] text-[#1F1A17] mb-12 sm:mb-16"
          style={{ fontFamily: "'Instrument Serif', Georgia, serif" }}
        >
          {story.hero}
        </h2>

        {/* Act 1 */}
        <Act
          number="I"
          headline={story.act1Headline}
          body={story.act1Body}
        />

        {/* Act 2 — with big number callout */}
        <Act
          number="II"
          headline={story.act2Headline}
          body={story.act2Body}
          bigNumber={story.act2BigNumber}
          bigNumberLabel={story.act2BigNumberLabel}
        />

        {/* Act 3 — with bulleted outcomes */}
        <Act
          number="III"
          headline={story.act3Headline}
          body={story.act3Body}
          bullets={story.act3Bullets}
        />

        {/* CTA to the entity profile */}
        <div className="mt-12 pt-8 border-t border-[#8B2D1B]/20">
          <Link
            href={`/entity/${story.subjectId}`}
            className="group inline-flex items-baseline gap-3"
          >
            <span
              className="text-[18px] sm:text-[20px] tracking-[-0.01em] text-[#6B1A1A] group-hover:text-[#8B2D1B] transition-colors"
              style={{ fontFamily: "'Instrument Serif', Georgia, serif" }}
            >
              See the full {story.subjectName} trail
            </span>
            <span className="text-[14px] text-[#6B1A1A] group-hover:translate-x-0.5 transition-transform">
              →
            </span>
          </Link>
        </div>
      </div>
    </section>
  );
}

type ActProps = {
  number: string;
  headline: string;
  body: string;
  bigNumber?: string;
  bigNumberLabel?: string;
  bullets?: string[];
};

function Act({ number, headline, body, bigNumber, bigNumberLabel, bullets }: ActProps) {
  return (
    <div className="mb-14 sm:mb-16 last:mb-0">
      {/* Roman numeral marker */}
      <div className="flex items-baseline gap-4 mb-3">
        <span
          className="text-[11px] uppercase tracking-[0.16em] text-[#8B2D1B]/70 font-medium"
          style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}
        >
          Act {number}
        </span>
        <span className="h-px flex-1 bg-[#8B2D1B]/15" />
      </div>

      {/* Headline */}
      <h3
        className="text-[24px] sm:text-[30px] md:text-[34px] leading-[1.15] tracking-[-0.015em] text-[#1F1A17] mb-5"
        style={{ fontFamily: "'Instrument Serif', Georgia, serif" }}
      >
        {headline}
      </h3>

      {/* Body */}
      <p className="text-[15px] sm:text-[17px] leading-[1.65] text-[#3A3530] max-w-[680px]">
        {body}
      </p>

      {/* Big number callout (Act 2) */}
      {bigNumber && (
        <div className="mt-8 pl-6 border-l-2 border-[#8B2D1B]/40">
          <div
            className="text-[56px] sm:text-[72px] leading-[0.95] tracking-[-0.04em] text-[#6B1A1A] tabular-nums"
            style={{ fontFamily: "'Instrument Serif', Georgia, serif" }}
          >
            {bigNumber}
          </div>
          {bigNumberLabel && (
            <div className="mt-2 text-[12px] uppercase tracking-[0.14em] text-[#6B1A1A]/70 font-medium">
              {bigNumberLabel}
            </div>
          )}
        </div>
      )}

      {/* Bullet list (Act 3) */}
      {bullets && bullets.length > 0 && (
        <ul className="mt-7 space-y-3 max-w-[640px]">
          {bullets.map((b, i) => (
            <li key={i} className="flex items-baseline gap-3 text-[15px] sm:text-[16px] text-[#1F1A17]">
              <span className="text-[#8B2D1B] mt-1 flex-shrink-0" aria-hidden="true">
                ✓
              </span>
              <span>{b}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
