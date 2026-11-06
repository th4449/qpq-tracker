// src/lib/dc-map/money-chains.ts
//
// The money view (PLAN.md section 10): chains from a payer, to the
// officials it gave to, to the decisions those officials voted on, to the
// data center sites each decision covers. Every step is a record: a filing
// line, a signed vote, an application, a mapped site. The chain shows the
// records in date order and says nothing about why anyone voted.
//
// A gift joins a decision when the official it went to cast a recorded
// position on that decision (yes, no, abstain, absent, recused) and the
// gift falls in the primary window of one of the official's votes on it: 730
// days before the vote to 365 days after (PLAN.md section 3, "Windows"). A
// state bill can hold many votes per member, each with its own question, and
// none stands for the rest. Officials are matched within one county by
// surname, which is unique on each board in the years read.

import type { ReviewApplication, ReviewCopyTeste, ReviewMoneyLine, ReviewStateDecision, ReviewVoteRecord, VoteTally } from "./data";
import type { Seat } from "./seats";
import { displayName } from "./names";

// A board member's vote, a legislator's recorded position on a roll call, or
// a governor's action on a bill.
export type Position = keyof VoteTally | "not_voting" | "signed" | "vetoed";
export const POSITIONS: Position[] = ["signed", "vetoed", "yes", "no", "abstain", "recused", "not_voting", "absent"];
export const POSITION_LABEL: Record<Position, string> = {
  signed: "Signed", vetoed: "Vetoed", yes: "Yes", no: "No", abstain: "Abstained", recused: "Recused", not_voting: "Not voting", absent: "Absent",
};
export const WINDOW = { before: 730, after: 365 };

// One recorded vote by one official. `question` is set for a governor's
// action; a roll's question is on the decision's `rolls`.
export type OfficialVote = { position: Position; date: string; body?: string; roll?: string | null; member?: string | null; question?: string | null };

export type Decision = {
  key: string;
  county: string;
  title: string;
  date: string | null;
  // A site approval, a county rule, or a state law that reaches data
  // centers across Virginia.
  scope: "site" | "area" | "state";
  // Applications whose sites the decision covers (none for a state law).
  application_keys: string[];
  document: string;
  document_url: string | null;
  page: number | null;
  ocr: boolean;
  motion: string | null;
  vote_line: string | null;
  // By official key: the official's last vote on the decision. A state
  // decision gives it its own date, body, roll and LIS member number.
  positions: Map<string, { name: string; position: Position; date?: string; body?: string; roll?: string | null; member?: string | null }>;
  // State decisions: every vote by each official, oldest first.
  votes?: Map<string, OfficialVote[]>;
  outcome: { text: string; url: string | null } | null;
  source: "copy_teste" | "vote_record" | "state";
  // State decisions only.
  status?: string;
  reach?: string;
  rolls?: { roll: string; chamber: string; date: string; question: string; url: string }[];
};

const TITLES = /^(?:Vice[ -]Chair(?:man|woman)?|Chair(?:man|woman)?|Supervisors?|Mrs?\.|Ms\.)\s+/i;

export function surname(name: string): string {
  const parts = name.replace(TITLES, "").replace(/,?\s+(?:Jr|Sr|II|III|IV)\.?$/i, "").trim().split(/\s+/);
  return parts[parts.length - 1] ?? name;
}

export const officialKey = (county: string, name: string) => `${county}:${surname(name).toLowerCase()}`;

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

// "September 14, 2022" to "2022-09-14".
export function isoDate(s: string | null): string | null {
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const m = s.match(/^([A-Za-z]+) (\d{1,2}), (\d{4})$/);
  const mo = m ? MONTHS.indexOf(m[1].toLowerCase()) : -1;
  return m && mo >= 0 ? `${m[3]}-${String(mo + 1).padStart(2, "0")}-${m[2].padStart(2, "0")}` : null;
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);
}

function positionsOf(county: string, tally: VoteTally, names: Record<string, string> = {}) {
  const m = new Map<string, { name: string; position: Position }>();
  for (const p of POSITIONS) for (const n of tally[p as keyof VoteTally] ?? []) m.set(officialKey(county, n), { name: displayName(names[n] ?? n), position: p });
  return m;
}

// One list of decisions from both kinds of vote record. A copy teste whose
// deciding motion is unread, and a second copy of the same vote, are left out.
export function decisionsFrom(copyTestes: ReviewCopyTeste[], voteRecords: ReviewVoteRecord[], applications: ReviewApplication[], counties: Map<string, string>,
  stateDecisions: ReviewStateDecision[] = []): Decision[] {
  const out: Decision[] = [];
  const seen = new Set<string>();
  for (const t of copyTestes) {
    if (t.decisive === null || t.status === "rejected") continue;
    const m = t.motions[t.decisive];
    const date = isoDate(t.meeting_date);
    const dedupe = `${t.application_key}|${date}|${m.vote_line}`;
    if (seen.has(dedupe) || !m.tally) continue;
    seen.add(dedupe);
    const county = counties.get(t.application_key) ?? "Loudoun";
    out.push({
      key: t.record_key, county, title: t.application_number, date, scope: "site", application_keys: [t.application_key],
      document: t.document, document_url: t.record_url, page: null, ocr: t.ocr, motion: m.text, vote_line: m.vote_line,
      positions: positionsOf(county, m.tally), outcome: null, source: "copy_teste",
    });
  }
  for (const v of voteRecords) {
    if (v.status === "rejected") continue;
    const keys = applications.filter((a) => a.county === v.county && a.number && v.covers_applications.includes(a.number)).map((a) => a.key);
    out.push({
      key: v.record_key, county: v.county, title: v.title, date: v.date, scope: v.scope, application_keys: keys,
      document: [v.document, v.document_id, v.page ? `p. ${v.page}` : null].filter(Boolean).join(", "), document_url: v.url, page: v.page, ocr: false,
      motion: v.moved_by ? `Moved by ${v.moved_by}${v.seconded_by ? `, seconded by ${v.seconded_by}` : ""}` : null, vote_line: null,
      positions: positionsOf(v.county, v.tally, v.names), outcome: v.outcome, source: "vote_record",
    });
  }
  for (const s of stateDecisions) {
    if (s.status_review === "rejected") continue;
    const actions = [...s.actions].sort((a, b) => a.date.localeCompare(b.date));
    const votes = new Map<string, OfficialVote[]>();
    for (const a of actions) votes.set(a.official_key, [...(votes.get(a.official_key) ?? []), { position: a.position, date: a.date, body: a.body, roll: a.roll, member: a.member ?? null, question: a.question ?? null }]);
    out.push({
      key: s.record_key, county: s.county, title: s.title, date: s.date, scope: "state", application_keys: [],
      document: s.bill, document_url: s.url, page: null, ocr: false, motion: null, vote_line: null,
      positions: new Map(actions.map((a) => [a.official_key, { name: displayName(a.name, a.official_key), position: a.position, date: a.date, body: a.body, roll: a.roll, member: a.member ?? null }])),
      votes,
      outcome: { text: `${s.status}. ${s.reach}`, url: s.url }, source: "state", status: s.status, reach: s.reach, rolls: s.rolls,
    });
  }
  return out;
}

// `days` runs from `vote`: the official's next vote on the decision after the
// gift, or the last one when the gift came after them all.
export type ChainLine = { line: ReviewMoneyLine; days: number; vote: OfficialVote };
// `position` through `member` describe the official's last vote; `votes` holds
// them all.
export type ChainOfficial = { key: string; name: string; position: Position; body?: string; roll?: string | null; date?: string; member?: string | null; votes: OfficialVote[]; lines: ChainLine[] };
export type Chain = { payer_group: string; decision: Decision; officials: ChainOfficial[]; party: boolean };

const norm = (s: string) => s.toLowerCase().replace(/\b(?:llc|inc|lp|ltd|corp|corporation|company|co|pc|llp|lc|pac)\b\.?/g, "").replace(/[^a-z0-9]+/g, " ").trim();

// The vote a gift is timed from, or null when it falls in no vote's window.
export function voteForGift(votes: OfficialVote[], date: string): { vote: OfficialVote; days: number } | null {
  const inWindow = votes.map((vote) => ({ vote, days: daysBetween(vote.date, date) })).filter((x) => x.days >= -WINDOW.before && x.days <= WINDOW.after);
  if (!inWindow.length) return null;
  const ahead = inWindow.filter((x) => x.days <= 0);
  return ahead.length ? ahead.reduce((a, b) => (b.days > a.days ? b : a)) : inWindow.reduce((a, b) => (b.days < a.days ? b : a));
}

// Chains, one per payer group and decision, each with the officials who
// voted on the decision and received money from the payer in the window.
// `parties` lists, by application key, the names of the organizations with
// a documented role on it, so a payer that is a party can be told apart.
export function buildChains(lines: ReviewMoneyLine[], decisions: Decision[], parties: Map<string, string[]>): Chain[] {
  const chains: Chain[] = [];
  const groups = [...new Set(lines.filter((l) => l.status !== "rejected").map((l) => l.payer_group))];
  for (const d of decisions) {
    if (!d.date) continue;
    for (const g of groups) {
      const officials: ChainOfficial[] = [];
      for (const [key, pos] of d.positions) {
        // Days run from the official's own action: a roll call, or the
        // governor's veto or signature.
        const votes = d.votes?.get(key) ?? [{ position: pos.position, date: pos.date ?? d.date!, body: pos.body, roll: pos.roll, member: pos.member }];
        const mine: ChainLine[] = [];
        for (const line of lines) {
          if (line.status === "rejected" || line.payer_group !== g || line.official_key !== key || line.county !== d.county) continue;
          const hit = voteForGift(votes, line.date);
          if (hit) mine.push({ line, ...hit });
        }
        mine.sort((a, b) => a.line.date.localeCompare(b.line.date));
        if (mine.length) officials.push({ key, name: displayName(mine[0].line.official_name || pos.name, key), position: pos.position, body: pos.body, roll: pos.roll, date: pos.date, member: pos.member, votes, lines: mine });
      }
      if (!officials.length) continue;
      const names = d.application_keys.flatMap((k) => parties.get(k) ?? []).map(norm).filter((n) => n.length >= 4);
      const payers = lines.filter((l) => l.payer_group === g).flatMap((l) => [l.payer, l.payer_group]).map(norm);
      const party = names.some((n) => payers.some((p) => p.length >= 4 && (n.startsWith(p) || p.startsWith(n))));
      // State bills have dozens of members: within each position, the largest
      // recipients first (a sort key only; no sum is shown across kinds).
      const total = (o: ChainOfficial) => o.lines.reduce((n, l) => n + l.line.amount, 0);
      officials.sort((a, b) => POSITIONS.indexOf(a.position) - POSITIONS.indexOf(b.position)
        || (d.scope === "state" ? total(b) - total(a) : 0) || surname(a.name).localeCompare(surname(b.name)));
      chains.push({ payer_group: g, decision: d, officials, party });
    }
  }
  return chains.sort((a, b) => (a.decision.date ?? "").localeCompare(b.decision.date ?? "") || a.decision.title.localeCompare(b.decision.title));
}

// Votes a board took the same day with the same roll call and outcome (the
// three Digital Gateway rezonings) read as one card.
export function groupChains(chains: Chain[]): Chain[][] {
  const groups = new Map<string, Chain[]>();
  for (const c of chains) {
    // Each state bill keeps its own card.
    const k = c.decision.scope === "state" ? c.decision.key
      : [c.payer_group, c.decision.county, c.decision.scope, c.decision.date, rollCall(c.decision), c.decision.outcome?.text ?? "", c.party].join("|");
    groups.set(k, [...(groups.get(k) ?? []), c]);
  }
  return [...groups.values()];
}

// "261 days before the vote", "169 days after"; a governor's row says
// "before the veto" or "before the signature". With `on`, it names the day:
// "61 days before the vote of Feb. 22, 2025".
export function timing(days: number, act = "vote", on?: string): string {
  const of = on ? ` of ${on}` : "";
  if (days === 0) return `the day of the ${act}${of}`;
  const n = Math.abs(days);
  if (days < 0) return `${n} day${n === 1 ? "" : "s"} before the ${act}${of}`;
  return `${n} day${n === 1 ? "" : "s"} after${on ? ` the ${act}${of}` : ""}`;
}

export const actOf = (p: Position) => (p === "vetoed" ? "veto" : p === "signed" ? "signature" : "vote");

// The full roll, by surname as the record gives it: "Yes: Angry, Bailey; No: Lawson".
export function rollCall(d: Decision): string {
  return POSITIONS.map((p) => [p, [...d.positions.values()].filter((x) => x.position === p).map((x) => surname(x.name))] as const)
    .filter(([, names]) => names.length).map(([p, names]) => `${POSITION_LABEL[p]}: ${names.join(", ")}`).join("; ");
}

// One roll on a state card: how each side split, and who on each side
// received the payer's money in the window.
export type RollSide = { position: Position; total: number; paid: ChainOfficial[] };
export function rollSides(chain: Chain, roll: string): RollSide[] {
  const all = [...(chain.decision.votes ?? new Map<string, OfficialVote[]>()).values()].flat().filter((v) => v.roll === roll);
  return POSITIONS.map((position) => ({
    position,
    total: all.filter((v) => v.position === position).length,
    paid: chain.officials.filter((o) => o.votes.some((v) => v.roll === roll && v.position === position)),
  })).filter((s) => s.total > 0);
}

// The money view by politician: each official who received the payer's
// money in the window of a recorded action, the local seat held at each
// vote (null outside the two counties), and each gift once, though it may
// fall in more than one decision's window.
export type PoliticianVote = OfficialVote & { seat: Seat | null };
export type PoliticianAct = { decision: Decision; votes: PoliticianVote[]; lines: ChainLine[] };
export type Politician = { key: string; name: string; seats: Seat[]; acts: PoliticianAct[]; lines: ReviewMoneyLine[] };

type SeatOf = (official: { key: string; member?: string | null }, date: string | null | undefined) => Seat | null;

const SEAT_ORDER = ["Supervisors", "Senate", "House"];
const districtNo = (s: Seat) => Number(s.district.match(/\d+/)?.[0] ?? 0);

// A county supervisor, whether or not the seat table covers the term of the vote.
export const countyOf = (key: string) => key.match(/^(Loudoun|Prince William):/)?.[1] ?? null;

export function politiciansFrom(chains: Chain[], seatOf: SeatOf): Politician[] {
  const byKey = new Map<string, Politician>();
  for (const c of chains) for (const o of c.officials) {
    const p = byKey.get(o.key) ?? { key: o.key, name: o.name, seats: [], acts: [], lines: [] };
    const votes = o.votes.map((v) => ({ ...v, seat: seatOf({ key: o.key, member: v.member }, v.date) }));
    p.acts.push({ decision: c.decision, votes, lines: o.lines });
    for (const v of votes) if (v.seat && !p.seats.includes(v.seat)) p.seats.push(v.seat);
    for (const l of o.lines) if (!p.lines.some((x) => x.record_key === l.line.record_key)) p.lines.push(l.line);
    byKey.set(o.key, p);
  }
  const total = (p: Politician) => p.lines.reduce((n, l) => n + l.amount, 0);
  const out = [...byKey.values()];
  for (const p of out) {
    const last = (a: PoliticianAct) => a.votes[a.votes.length - 1]?.date ?? "";
    p.acts.sort((a, b) => last(a).localeCompare(last(b)));
    p.lines.sort((a, b) => a.date.localeCompare(b.date));
    p.seats.sort((a, b) => SEAT_ORDER.indexOf(a.body) - SEAT_ORDER.indexOf(b.body) || districtNo(a) - districtNo(b));
    // Copy testes give surnames only. The seat table has the whole name.
    if (!/\s/.test(p.name) && p.seats[0]) p.name = p.seats[0].name;
  }
  // Local seats first, by body and district; then the rest, the largest
  // recipients first (a sort key only; no sum is shown across kinds).
  return out.sort((a, b) => {
    const [sa, sb] = [a.seats[0], b.seats[0]];
    if (sa && sb) return SEAT_ORDER.indexOf(sa.body) - SEAT_ORDER.indexOf(sb.body) || districtNo(sa) - districtNo(sb) || sa.district.localeCompare(sb.district) || surname(a.name).localeCompare(surname(b.name));
    if (sa || sb) return sa ? -1 : 1;
    return total(b) - total(a) || surname(a.name).localeCompare(surname(b.name));
  });
}
