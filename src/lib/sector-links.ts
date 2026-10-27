// src/lib/sector-links.ts
// Where a sector tag links to. Most sectors have an influence map at
// /industries/[slug], but a few tags are trackers with their own page, and
// some rule tags (housing, immigration) have no page at all. Linking every
// tag to /industries/[tag] sent readers to 404s.

// Keep aligned with SECTOR_DEFS in src/app/industries/[slug]/page.tsx.
const INDUSTRY_SLUGS = new Set([
  "crypto",
  "israel_lobby",
  "energy_fossil_fuels",
  "defense",
  "pharmaceuticals",
  "tech_ai",
  "finance_banking",
  "insurance",
  "utilities",
  "sugar",
  "corn",
  "agriculture",
  "labor",
  "environment",
]);

const TRACKER_PAGES: Record<string, string> = {
  fara: "/fara",
  insider_trading: "/insider-trading",
  think_tanks: "/think-tanks",
  trump_inc: "/trump-inc",
};

// Rule tags that name the same sector as an industry map under another slug.
const ALIASES: Record<string, string> = {
  energy: "energy_fossil_fuels",
};

export function sectorHref(slug: string): string | null {
  if (TRACKER_PAGES[slug]) return TRACKER_PAGES[slug];
  const industry = ALIASES[slug] ?? slug;
  return INDUSTRY_SLUGS.has(industry) ? `/industries/${industry}` : null;
}
