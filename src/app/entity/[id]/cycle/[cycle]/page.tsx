// src/app/entity/[id]/cycle/[cycle]/page.tsx
// Entity profile scoped to a single election cycle. The cycle used to be
// a ?cycle= search param, which forced dynamic rendering on EVERY
// /entity/[id] request (search params opt the whole route out of ISR).
// As a path segment, each (entity, cycle) pair is ISR-cached like the
// base page. The CycleSelector component links between the two routes.

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EntityProfile, entityProfileMetadata } from "../../entity-profile";

export const revalidate = 3600;
export const maxDuration = 60;

// Empty list + dynamicParams (default true) = on-demand ISR, same as the
// base /entity/[id] route.
export async function generateStaticParams(): Promise<{ id: string; cycle: string }[]> {
  return [];
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string; cycle: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const meta = await entityProfileMetadata(id);
  // Cycle views duplicate the base profile's content; keep crawlers on
  // the canonical all-cycles page.
  return { ...meta, robots: { index: false } };
}

export default async function EntityProfileCyclePage({
  params,
}: {
  params: Promise<{ id: string; cycle: string }>;
}) {
  const { id, cycle } = await params;
  const parsed = parseInt(cycle, 10);
  if (isNaN(parsed)) notFound();
  return <EntityProfile id={id} cycle={parsed} />;
}
