// src/app/entity/[id]/page.tsx
// Entity profile page, all-cycles view. The renderer lives in
// entity-profile.tsx, shared with /entity/[id]/cycle/[cycle].
//
// This page deliberately does NOT read searchParams: doing so forced
// dynamic rendering on every request, so `revalidate` never applied and
// crawlers sweeping the ~100k-entity long tail triggered a full SSR per
// hit — the source of the July 2026 /entity/[id] 504 alerts. Cycle
// filtering is a path segment instead (see the cycle/[cycle] route), so
// both variants stay ISR-cacheable.

import type { Metadata } from "next";
import { EntityProfile, entityProfileMetadata } from "./entity-profile";

// One hour, like every other public page. At 300 almost every profile a
// visitor or crawler reached was already stale, so each request started a
// rebuild of about 30 Supabase calls (the 2026-12-31 5xx alert).
export const revalidate = 3600;
// 60s ceiling (was 15): a cold data-heavy entity can legitimately need
// more than 15s; with ISR in front this only applies to cache-miss renders.
export const maxDuration = 60;

// Empty list + dynamicParams (default true) = on-demand ISR: nothing is
// prerendered at build, each entity page renders on first request and is
// then cached for `revalidate` seconds. Without this, Next treats the
// route as fully dynamic and never caches it.
export async function generateStaticParams(): Promise<{ id: string }[]> {
  return [];
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  return entityProfileMetadata(id);
}

export default async function EntityProfilePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <EntityProfile id={id} cycle={null} />;
}
