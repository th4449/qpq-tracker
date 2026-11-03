// src/lib/dc-map/review-draft.ts
//
// Builds a proposal part for a split or merge on the review map, from the
// units the reviewer picked and the rows already on the page. The server
// checks that the parts hold exactly the original units
// (review-actions.ts); this fills in the rest: the place to draw it, the
// links and applications that still hold, the county cases, the OSM
// operator tags, the county building statuses and the review flags.

import { geoCentroid } from "d3";
import { rewindForD3 } from "./basemap";
import type { ProposalLink, ReviewApplication, ReviewCountyBuilding, ReviewCountyCampus, ReviewProject, ReviewSite } from "./data";
import type { ProposalDraft } from "./review-actions";

export type DraftContext = {
  sitesByKey: Map<string, ReviewSite>;
  buildingsByKey: Map<string, ReviewCountyBuilding>;
  campusesByKey: Map<string, ReviewCountyCampus>;
  appsByKey: Map<string, ReviewApplication>;
};

export function draftFor(units: string[], from: ReviewProject[], name: string, ctx: DraftContext, extraLinks: ProposalLink[] = []): ProposalDraft {
  const set = new Set(units);
  const sites = units.map((k) => ctx.sitesByKey.get(k)).filter((s): s is ReviewSite => Boolean(s));
  const buildings = units.map((k) => ctx.buildingsByKey.get(k)).filter((b): b is ReviewCountyBuilding => Boolean(b));
  const campuses = units.map((k) => ctx.campusesByKey.get(k)).filter((c): c is ReviewCountyCampus => Boolean(c));

  const campusShape = campuses.find((c) => c.geojson);
  const pnnlCampus = sites.find((s) => s.layer === "campus");
  const points: [number, number][] = [...sites.map((s) => [s.lon, s.lat] as [number, number]), ...buildings.map((b) => [b.lon, b.lat] as [number, number])];
  const [lon, lat] = campusShape?.geojson ? geoCentroid(rewindForD3(campusShape.geojson))
    : pnnlCampus ? [pnnlCampus.lon, pnnlCampus.lat]
    : [points.reduce((a, p) => a + p[0], 0) / points.length, points.reduce((a, p) => a + p[1], 0) / points.length];

  const lineage = [...new Set(from.flatMap((p) => p.lineage_applications))]
    .filter((k) => (ctx.appsByKey.get(k)?.site_keys ?? []).some((u) => set.has(u))).sort();
  // The grouping script joins an application's units in a star from its
  // first unit; a part rebuilds the star from the units it still holds.
  const applicationLinks: ProposalLink[] = lineage.flatMap((k) => {
    const held = (ctx.appsByKey.get(k)?.site_keys ?? []).filter((u) => set.has(u));
    return held.slice(1).map((u) => ({ a: held[0], b: u, basis: "data_center_application" as const, via: k }));
  });
  const cases = [...new Set([...campuses.map((c) => c.case_number), ...buildings.map((b) => b.planning_case)].filter((c): c is string => Boolean(c)))].sort();
  const operators = [...new Set(sites.map((s) => s.operator).filter((o): o is string => Boolean(o)))].sort();
  const status: Record<string, number> = {};
  for (const b of buildings) status[b.status ?? "none"] = (status[b.status ?? "none"] ?? 0) + 1;
  const original = from.length === 1 ? from[0] : null;
  const trimmed = name.trim();

  return {
    county: from[0].county,
    name: trimmed || null,
    name_source: !trimmed ? null : original && trimmed === original.name ? original.name_source : "reviewer",
    lat,
    lon,
    pnnl_keys: sites.map((s) => s.key),
    county_building_keys: buildings.map((b) => b.key),
    county_campus_keys: campuses.map((c) => c.key),
    lineage_applications: lineage,
    county_case_numbers: cases,
    links: [...from.flatMap((p) => p.links).filter((l) => l.basis !== "data_center_application" && set.has(l.a) && set.has(l.b)), ...applicationLinks, ...extraLinks],
    operators_osm: operators,
    county_building_status: status,
    flags: [
      ...(operators.length > 1 ? ["operators_differ" as const] : []),
      ...(!lineage.length && !cases.length ? ["no_data_center_application_found" as const] : []),
      ...(!trimmed ? ["no_name" as const] : []),
    ],
  };
}
