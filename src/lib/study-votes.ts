// src/lib/study-votes.ts
// A politician's votes on the data center study's measures, grouped for the
// card: each measure with its rolls, oldest first. Same-day rolls run by roll
// number, so two members who voted the same way read the same.

import type { StudyVote } from "@/lib/data-centers";

export type VoteRoll = { position: string; date: string | null; question: string | null };

export type VoteGroup = {
  outcome_id: string;
  title: string;
  status: string | null;
  rolls: VoteRoll[];
  last: string | null;
};

/** The record's wording, except a question it prints in capitals ("PASSAGE"). */
export function plainQuestion(q: string | null | undefined): string | null {
  if (!q) return null;
  return q === q.toUpperCase() && /[A-Z]/.test(q) ? q[0] + q.slice(1).toLowerCase() : q;
}

export function groupVotes(votes: StudyVote[]): VoteGroup[] {
  const m = new Map<string, VoteGroup>();
  const ordered = [...votes].sort(
    (a, b) =>
      (a.date ?? "").localeCompare(b.date ?? "") ||
      (a.roll ?? 0) - (b.roll ?? 0) ||
      (a.question ?? "").localeCompare(b.question ?? ""),
  );
  for (const v of ordered) {
    const g = m.get(v.outcome_id) ?? { outcome_id: v.outcome_id, title: v.title, status: v.status, rolls: [], last: null };
    g.rolls.push({ position: v.position, date: v.date, question: plainQuestion(v.question) });
    g.last = v.date;
    m.set(v.outcome_id, g);
  }
  return Array.from(m.values()).sort((a, b) => (b.last ?? "").localeCompare(a.last ?? ""));
}
