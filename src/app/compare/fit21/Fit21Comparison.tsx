"use client";

import Link from "next/link";
import { useState } from "react";
import {
  study,
  rollCall,
  earlierRoll,
  roster,
  committeeReport,
  periods,
  period,
  windowSizes,
  dates,
  money,
  entryKey,
  compareMembers,
  votes,
  type Member,
} from "@/lib/fit21/comparison";

const link = "text-blue-800 underline underline-offset-2";
const select = "rounded border border-slate-300 bg-white px-2 py-2 text-sm";
const cell = "px-3 py-2 whitespace-nowrap";
const numeric = cell + " text-right tabular-nums";
const committees = new Map(Object.entries(study.committees));
const reports = new Map(study.reports.map((r) => [r.file, r]));
const sum = (rows: typeof study.spending) => rows.reduce((n, r) => n + r.cents, 0);
const partyName = (party: string) => (party === "R" ? "Republican" : party === "D" ? "Democratic" : party);
const rosterGroups = {
  "All lawmakers": () => true,
  "Financial Services": (m: Member) => m.committees.includes("Financial Services"),
  Agriculture: (m: Member) => m.committees.includes("Agriculture"),
  "Neither referral committee": (m: Member) => m.committees.length === 0,
};
const outcome = (vote: string | null) => vote ?? "Absent from roll";

function VoteCounts({ label, members }: { label: string; members: Member[] }) {
  const v = votes(members);
  return (
    <tr className="border-b border-slate-200">
      <th scope="row" className={cell + " text-left font-normal"}>
        {label}
      </th>
      {[v.n, v.yea, v.nay, v.other, v.rate === null ? "—" : (v.rate * 100).toFixed(1) + "%"].map(
        (value, i) => (
          <td key={i} className={numeric}>
            {value}
          </td>
        ),
      )}
    </tr>
  );
}

export function Fit21Comparison({ matched, unavailable }: { matched: string[]; unavailable: string[] }) {
  const [window, setWindow] = useState(90);
  const [pac, setPac] = useState("all");
  const [office, setOffice] = useState("all");
  const [party, setParty] = useState("all");
  const [group, setGroup] = useState<keyof typeof rosterGroups>("All lawmakers");
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(30);
  const matching = new Set(matched);
  const bounds = dates(window);
  const spending = study.spending.filter(
    (r) =>
      Math.abs(r.days) <= window &&
      (pac === "all" || r.committee === pac) &&
      (office === "all" || r.office === office),
  );
  const selectedPacs = pac === "all" ? [...committees] : [...committees].filter(([id]) => id === pac);
  const categorized = compareMembers(study.members, spending);
  const peers = study.members.filter((m) => (party === "all" || m.party === party) && rosterGroups[group](m));
  const visible = peers.filter((m) => m.name.toLowerCase().includes(query.trim().toLowerCase()));
  const cohorts = Object.entries(rosterGroups);
  return (
    <>
      <header className="my-5 space-y-2">
        <h1 className="font-display text-3xl">FIT21 vote and election spending</h1>
        <p className="text-sm">
          House passage · May 22, 2024 at 5:38 p.m. ET · 279 yea, 136 nay, 15 not voting.{" "}
          <a href={rollCall} className={link}>
            House roll call 226
          </a>
        </p>
        <p className="max-w-3xl text-sm text-slate-700">
          The spending shown is what three PACs reported in independent expenditures for or against
          candidates. Timing and voting patterns describe the records. Establishing an effect on a vote
          requires other evidence.
        </p>
      </header>
      <section
        aria-labelledby="fit21-money"
        className="space-y-3 rounded-lg border border-slate-300 bg-white p-4"
      >
        <h2 id="fit21-money" className="text-xl font-semibold">
          Spending around the vote
        </h2>
        <div className="flex flex-wrap gap-3 text-sm">
          <label className="grid">
            Date window
            <select className={select} value={window} onChange={(e) => setWindow(Number(e.target.value))}>
              {windowSizes.map((n) => (
                <option key={n} value={n}>
                  {n} days on each side
                </option>
              ))}
            </select>
          </label>
          <label className="grid">
            Spending committee
            <select className={select} value={pac} onChange={(e) => setPac(e.target.value)}>
              <option value="all">All three PACs</option>
              {[...committees].map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label className="grid">
            Candidate office
            <select className={select} value={office} onChange={(e) => setOffice(e.target.value)}>
              <option value="all">All offices</option>
              <option value="H">U.S. House</option>
              <option value="S">U.S. Senate</option>
            </select>
          </label>
        </div>
        <p className="text-sm text-slate-700">
          Schedule E payment dates. Periodic reports count each line once. The vote date has no ordering
          within the day. The tracker comparison counts eligible rows with a unique committee, transaction ID,
          date and amount match. Negative adjustments are included, so a partially matched tracker subtotal
          can exceed the FEC net amount. Filings checked {study.checked}.
        </p>
        <dl className="grid gap-2 sm:grid-cols-3">
          {periods.map((p) => {
            const lines = spending.filter((r) => period(r.days) === p);
            return (
              <div key={p} className="rounded border border-slate-200 bg-slate-50 p-3">
                <dt className="text-sm">{p}</dt>
                <dd className="text-lg font-semibold tabular-nums">{money(sum(lines))}</dd>
                <dd className="text-xs text-slate-600">
                  {bounds[p]} · {lines.length} filing lines
                </dd>
              </div>
            );
          })}
        </dl>
        <div className="overflow-x-auto" tabIndex={0} aria-label="Spending comparison">
          <table className="w-full min-w-[40rem] text-sm [&_td]:px-2 [&_th]:px-2">
            <thead className="bg-slate-100">
              <tr>
                {["Committee", "Period", "Support", "Opposition", "FEC total", "Filing-matched tracker"].map(
                  (label, i) => (
                    <th key={label} scope="col" className={i < 2 ? "py-2 text-left" : "py-2 text-right"}>
                      {label}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {selectedPacs.map(([id, name]) =>
                periods.map((p, i) => {
                  const rows = spending.filter((r) => r.committee === id && period(r.days) === p);
                  const saved = rows.filter((r) => matching.has(entryKey(id, r)));
                  return (
                    <tr key={id + p} className="border-b border-slate-200">
                      <td className="w-36 py-2">
                        {i === 0 ? (
                          <a
                            href={"https://www.fec.gov/data/committee/" + id + "/?cycle=2024"}
                            className={link}
                          >
                            {name}
                          </a>
                        ) : null}
                      </td>
                      <th scope="row" className={cell + " text-left font-normal"}>
                        {p}
                        <span className="block text-xs text-slate-600">{bounds[p]}</span>
                      </th>
                      {[
                        sum(rows.filter((r) => r.direction === "S")),
                        sum(rows.filter((r) => r.direction === "O")),
                        sum(rows),
                      ].map((amount, k) => (
                        <td className={numeric} key={k}>
                          {money(amount)}
                        </td>
                      ))}
                      <td className={numeric}>
                        {unavailable.includes(id) ? (
                          "Unavailable"
                        ) : (
                          <>
                            {money(sum(saved))}
                            <span className="block text-xs text-slate-600">
                              {saved.length} of {rows.length} lines
                            </span>
                          </>
                        )}
                      </td>
                    </tr>
                  );
                }),
              )}
            </tbody>
          </table>
        </div>
        <details className="text-sm">
          <summary className="cursor-pointer font-medium">
            Inspect {spending.length} original expenditure lines
          </summary>
          <div className="mt-2 max-h-96 overflow-auto" tabIndex={0} aria-label="Original expenditure lines">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-slate-100">
                <tr>
                  {["Payment", "PAC", "Candidate", "Direction", "Amount", "Original filing"].map((t) => (
                    <th key={t} scope="col" className={cell + " text-left"}>
                      {t}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {spending.map((r) => (
                  <tr key={entryKey(r.committee, r)} className="border-b border-slate-200">
                    <td className={cell}>{r.date}</td>
                    <td className={cell}>{committees.get(r.committee)}</td>
                    <td className={cell}>
                      {r.name}
                      <span className="block text-xs">
                        {r.office === "H" ? "House" : "Senate"} · {r.candidate}
                      </span>
                    </td>
                    <td className={cell}>{r.direction === "S" ? "Support" : "Oppose"}</td>
                    <td className={numeric}>{money(r.cents)}</td>
                    <td className={cell}>
                      <a href={r.pdf} className={link}>
                        Filing {r.file} · page {r.page}
                      </a>{" "}
                      ·{" "}
                      <a href={reports.get(r.file)?.electronic} className={link}>
                        Electronic report
                      </a>
                      <span className="block text-xs">
                        {r.transaction} · FEC line {r.fecLine}
                      </span>
                      <span className="block text-xs">
                        {unavailable.includes(r.committee)
                          ? "Tracker unavailable"
                          : matching.has(entryKey(r.committee, r))
                            ? "Matched in tracker"
                            : "No unique tracker match"}
                      </span>
                      {r.processedCandidate && (
                        <span className="block text-xs">OpenFEC candidate ID {r.processedCandidate}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </section>
      <section
        className="mt-5 space-y-3 rounded-lg border border-slate-300 bg-white p-4"
        aria-labelledby="fit21-roles"
      >
        <h2 id="fit21-roles" className="text-xl font-semibold">
          Committee roles and comparable votes
        </h2>
        <p className="text-sm text-slate-700">
          Agriculture and Financial Services both reported FIT21. The comparison uses the April 25
          congressional roster and the May 22 floor votes. Five lawmakers appear in both committee groups. The
          earlier vote was on overturning the SEC’s SAB 121 accounting guidance for crypto custody.{" "}
          <a href={committeeReport} className={link}>
            House committee reports
          </a>{" "}
          ·{" "}
          <a href={roster} className={link}>
            Official roster
          </a>{" "}
          ·{" "}
          <a href={earlierRoll} className={link}>
            May 8 roll call
          </a>
        </p>
        <ul className="grid gap-2 sm:grid-cols-2">
          {study.members
            .filter((m) => m.roles.length)
            .map((m) => (
              <li key={m.id} className="rounded border border-slate-200 p-3 text-sm">
                <Link href={"/entity/" + m.entity} prefetch={false} className={link}>
                  {m.name}
                </Link>{" "}
                · <strong>{m.vote}</strong>
                <p>{m.roles.join(" · ")}</p>
                <p className="text-slate-600">May 8 · {outcome(m.prior)}</p>
              </li>
            ))}
        </ul>
        <div className="flex flex-wrap gap-3 text-sm">
          <label className="grid">
            Party
            <select
              className={select}
              value={party}
              onChange={(e) => {
                setParty(e.target.value);
                setLimit(30);
              }}
            >
              <option value="all">All parties</option>
              <option value="D">Democratic</option>
              <option value="R">Republican</option>
            </select>
          </label>
          <label className="grid">
            Committee cohort
            <select
              className={select}
              value={group}
              onChange={(e) => {
                setGroup(e.target.value as typeof group);
                setLimit(30);
              }}
            >
              {cohorts.map(([n]) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
        </div>
        <div className="overflow-x-auto" tabIndex={0} aria-label="Voting comparisons">
          <table className="w-full text-sm">
            <thead className="bg-slate-100">
              <tr>
                {["Comparison group", "Lawmakers", "Yea", "Nay", "Not voting", "Yea among votes cast"].map(
                  (label, i) => (
                    <th key={label} scope="col" className={i ? numeric : cell + " text-left"}>
                      {label}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {cohorts.map(([name, filter]) => (
                <VoteCounts
                  key={name}
                  label={name}
                  members={study.members.filter((m) => (party === "all" || m.party === party) && filter(m))}
                />
              ))}
              <tr>
                <th colSpan={6} className={cell + " bg-slate-50 text-left"}>
                  {group} · by pre-vote candidate spending
                </th>
              </tr>
              {categorized.groups.map((g) => (
                <VoteCounts
                  key={g}
                  label={g}
                  members={peers.filter((m) => categorized.exposure.get(m.id) === g)}
                />
              ))}
              <tr>
                <th colSpan={6} className={cell + " bg-slate-50 text-left"}>
                  {group} · by May 8 SAB 121 vote
                </th>
              </tr>
              {["Yea", "Nay", "Not voting", "Absent from roll"].map((g) => (
                <VoteCounts key={g} label={g} members={peers.filter((m) => outcome(m.prior) === g)} />
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-slate-700">
          The pre-vote groups use the selected PAC, office and date window. Candidate IDs link spending to
          members of the floor roll. Senate races can appear for sitting House members when all offices are
          selected. The group with no linked line may have received other election spending. The rate uses yea
          plus nay as its denominator.
        </p>
        <label className="grid max-w-sm text-sm">
          Find a lawmaker
          <input
            className={select}
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setLimit(30);
            }}
          />
        </label>
        <div className="overflow-x-auto" tabIndex={0} aria-label="Lawmaker votes and spending">
          <table className="w-full text-sm">
            <thead className="bg-slate-100">
              <tr>
                {[
                  "Lawmaker",
                  "Committee",
                  "FIT21",
                  "SAB 121",
                  "Before support",
                  "Before oppose",
                  "After support",
                  "After oppose",
                ].map((label, i) => (
                  <th scope="col" key={label} className={i < 4 ? cell + " text-left" : numeric}>
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visible.slice(0, limit).map((m) => {
                const a = categorized.amounts.get(m.id);
                return (
                  <tr key={m.id} className="border-b border-slate-200">
                    <th className={cell + " text-left font-normal"} scope="row">
                      <Link href={"/entity/" + m.entity} prefetch={false} className={link}>
                        {m.name}
                      </Link>
                      <span className="block text-xs">
                        {partyName(m.party)} · {m.state}
                      </span>
                    </th>
                    <td className={cell}>{m.committees.join(" · ") || "—"}</td>
                    <td className={cell}>{m.vote}</td>
                    <td className={cell}>{outcome(m.prior)}</td>
                    {[a?.beforeSupport, a?.beforeOppose, a?.afterSupport, a?.afterOppose].map((n, i) => (
                      <td key={i} className={numeric}>
                        {n === undefined ? "—" : money(n)}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="text-sm">
          Showing {Math.min(visible.length, limit)} of {visible.length} lawmakers.
        </p>
        {limit < visible.length && (
          <button type="button" className={select} onClick={() => setLimit((n) => n + 30)}>
            Show more lawmakers
          </button>
        )}
      </section>
    </>
  );
}
