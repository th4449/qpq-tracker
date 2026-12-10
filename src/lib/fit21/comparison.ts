import data from "./data.json";

export const fit21Bill = "/bill/209284b2-41b2-473b-a8c8-30be59248797";
export const fit21Comparison = "/compare/fit21";
export const rollCall = "https://clerk.house.gov/Votes/2024226";
export const earlierRoll = "https://clerk.house.gov/Votes/2024189";
export const roster = "https://www.govinfo.gov/content/pkg/CDIR-2024-04-25/pdf/CDIR-2024-04-25.pdf#page=569";
export const committeeReport = "https://www.govinfo.gov/app/details/CRPT-118hrpt484/context";
export type Member = {
  id: string;
  entity: string;
  name: string;
  state: string;
  party: string;
  vote: string;
  prior: string | null;
  committees: string[];
  roles: string[];
};
export type Spending = (typeof data.spending)[number];
export const study: Omit<typeof data, "members"> & { members: Member[] } = data;
export type LedgerRow = {
  id: string;
  date: string;
  cents: number;
  schedule: string;
  cycle: number;
  eligible: boolean;
  transaction: string | null;
  aggregate: boolean;
};
export type Period = "Before" | "Vote day" | "After";
export const periods: Period[] = ["Before", "Vote day", "After"];
export const windowSizes = [30, 60, 90];
export const period = (days: number): Period => (days < 0 ? "Before" : days > 0 ? "After" : "Vote day");
export const entryKey = (committee: string, r: { transaction: string | null; date: string; cents: number }) =>
  JSON.stringify([committee, r.transaction, r.date, r.cents]);

export function matchTracker(rows: Record<string, LedgerRow[]>) {
  const counts = new Map<string, number>();
  for (const [committee, entries] of Object.entries(rows)) {
    for (const row of entries) {
      if (row.cycle !== 2024 || row.schedule !== "E" || !row.eligible || row.aggregate || !row.transaction)
        continue;
      const key = entryKey(committee, row);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  return study.spending
    .filter((r) => counts.get(entryKey(r.committee, r)) === 1)
    .map((r) => entryKey(r.committee, r));
}

export function votes(members: Member[]) {
  const yea = members.filter((m) => m.vote === "Yea").length;
  const nay = members.filter((m) => m.vote === "Nay").length;
  return {
    yea,
    nay,
    other: members.length - yea - nay,
    n: members.length,
    rate: yea + nay ? yea / (yea + nay) : null,
  };
}

export function compareMembers(members: Member[], spending: Spending[]) {
  const amounts = new Map<
    string,
    { beforeSupport: number; beforeOppose: number; afterSupport: number; afterOppose: number }
  >();
  for (const row of spending) {
    if (!row.member || !row.days) continue;
    const current = amounts.get(row.member) ?? {
      beforeSupport: 0,
      beforeOppose: 0,
      afterSupport: 0,
      afterOppose: 0,
    };
    const column =
      row.days < 0
        ? row.direction === "S"
          ? "beforeSupport"
          : "beforeOppose"
        : row.direction === "S"
          ? "afterSupport"
          : "afterOppose";
    current[column] += row.cents;
    amounts.set(row.member, current);
  }
  const groups = [
    "Support only",
    "Opposition only",
    "Support and opposition",
    "No linked pre-vote line",
  ] as const;
  const exposure = new Map<string, (typeof groups)[number]>();
  for (const m of members) {
    const pre = spending.filter((r) => r.days < 0 && r.member === m.id);
    const support = pre.some((r) => r.direction === "S"),
      oppose = pre.some((r) => r.direction === "O");
    exposure.set(m.id, support ? (oppose ? groups[2] : groups[0]) : oppose ? groups[1] : groups[3]);
  }
  return { amounts, groups, exposure };
}
export const money = (cents: number) =>
  (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
export function dates(days: number) {
  const nth = (offset: number) => {
    const date = new Date(study.vote + "T00:00:00Z");
    date.setUTCDate(date.getUTCDate() + offset);
    return date.toISOString().slice(0, 10);
  };
  return {
    Before: nth(-days) + " to " + nth(-1),
    "Vote day": study.vote,
    After: nth(1) + " to " + nth(days),
  };
}
