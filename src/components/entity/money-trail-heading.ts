// src/components/entity/money-trail-heading.ts
//
// The Money Trail heading used to take its direction from the single
// highest-scoring row: `rows[0].direction`. Trail strength rewards a
// policy-outcome match far more than dollars, so on Marc Andreessen's page
// three small PAC rows that (wrongly, see migration 150) named him as the
// recipient outscored $42M of his own giving, and the page announced
// "How money flowed to Marc Andreessen" above paragraphs that all read
// "Marc Andreessen directed ... to ...". A heading must describe every
// trail under it, so it is derived from the whole set of directions.
//
// Outside spending (independent expenditures, electioneering ads) that
// names the entity as the candidate has the direction "named". It is not
// money the entity received, so it takes no part in the given/received
// reading and is totalled apart (see trailTotals).

import type { DonationBucket } from "@/lib/queries/donations";
import type { Direction } from "@/lib/queries/money-trail";

export type TrailScope = "given" | "received" | "mixed" | "named" | "via_relation";

/** What the set of trails says about the entity's role. */
export function trailScope(directions: readonly Direction[]): TrailScope {
  const set = new Set(directions);
  if (set.size === 0) return "mixed";
  // Indirect trails are reached through a relationship hop and say nothing
  // about the entity's own giving or receiving.
  if (set.has("via_relation")) return "via_relation";
  // Outside spending that names the entity is neither its giving nor its
  // receiving. The reading comes from the money trails alone.
  const money = directions.filter((d) => d !== "named");
  if (money.length === 0) return "named";
  const moneySet = new Set(money);
  if (moneySet.size === 1) return money[0] === "given" ? "given" : "received";
  return "mixed";
}

export function trailHeading(scope: TrailScope, name: string): string {
  switch (scope) {
    case "given":
      return `How money flowed from ${name}`;
    case "received":
      return `How money flowed to ${name}`;
    case "mixed":
      return `How money associated with ${name} flowed`;
    case "named":
      return `Outside spending that names ${name}`;
    case "via_relation":
      return `Money connected to ${name}`;
  }
}

/** One line under the heading when the heading alone could mislead. */
export function trailSubtitle(scope: TrailScope, name: string, hasOutsideSpending = false): string | null {
  const outside = `Independent expenditures and electioneering ads are paid by outside groups to vendors. None of that money reached ${name}, and none of it is counted as received.`;
  switch (scope) {
    case "mixed":
      return `${name} is the giver in some of these trails and the recipient in others. Each sentence names who gave and who received.${hasOutsideSpending ? " " + outside : ""}`;
    case "named":
      return outside;
    case "via_relation":
      return `These trails are from entities directly connected to ${name} through ownership, employment, or organizational ties.`;
    default:
      return hasOutsideSpending ? outside : null;
  }
}

/** Verb phrase for "<name> also <phrase> N other entities". */
export function remainderPhrase(scope: TrailScope): string {
  switch (scope) {
    case "given":
      return "gave to";
    case "received":
      return "received from";
    case "named":
      return "is named in outside spending by";
    default:
      return "is connected by money to";
  }
}

/**
 * The header figure is the sum of the rows the query returned, and the query
 * reads the largest `limit` donations by amount (money-trail.ts step 1). When
 * the entity has at least that many donations the sum is a slice, not a
 * total, and the label must say so (audit finding 8).
 */
export function trailSliceLabel(
  rowCount: number,
  transactionCount: number,
  limit: number,
): string {
  const n = transactionCount;
  const plural = n === 1 ? "" : "s";
  if (rowCount >= limit) {
    return `sum of the ${n} largest tracked donation${plural} shown, not a total`;
  }
  return `sum of ${n} tracked donation${plural} shown`;
}

export type TrailTotals = {
  received: number;
  given: number;
  // Outside spending that names the entity, by direction of the spending.
  outsideSupport: number;
  outsideOppose: number;
  outsideOther: number;
  electioneering: number;
  other: number;
};

/**
 * Money in and money out, kept apart. The header used to print one figure:
 * the sum of every trail whichever way it ran. For a committee that passes
 * money on, that adds a dollar when it arrives and again when it leaves.
 * Leading the Future's page read "$107.1M" for $75.1M received and $32M sent
 * to its own two arms. A mixed set of trails therefore reports two figures
 * and never their sum. Outside spending that names the entity is a third
 * thing again: it is reported for and against, and never as received.
 */
export function trailTotals(
  groups: readonly { direction: Direction; totalAmount: number; moneyType?: DonationBucket; supportOppose?: "S" | "O" | null }[],
): TrailTotals {
  const t: TrailTotals = { received: 0, given: 0, outsideSupport: 0, outsideOppose: 0, outsideOther: 0, electioneering: 0, other: 0 };
  for (const g of groups) {
    if (g.direction === "received") t.received += g.totalAmount;
    else if (g.direction === "given") t.given += g.totalAmount;
    else if (g.direction === "named") {
      if (g.moneyType === "ec") t.electioneering += g.totalAmount;
      else if (g.supportOppose === "S") t.outsideSupport += g.totalAmount;
      else if (g.supportOppose === "O") t.outsideOppose += g.totalAmount;
      else t.outsideOther += g.totalAmount;
    } else t.other += g.totalAmount;
  }
  return t;
}
