// src/app/pages/page.tsx
// Every public page on the site, grouped. The sidebar carries the pages
// that earn the space; this is where the rest are reached (the Israel Lobby
// tracker moved here from the sidebar on 2026-10-22).

import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "All Pages",
  description: "Every section of PurchasingPolicy.org: the data center study, the influence map, leaderboards, lobbying, votes, elections, trackers and tools.",
};

const GROUPS: { title: string; blurb: string; links: { href: string; label: string; note?: string }[] }[] = [
  {
    title: "Data centers",
    blurb: "Who paid to build the data centers, and what they got.",
    links: [
      { href: "/data-centers", label: "Follow the Money", note: "the guided walk through payers, politicians, votes and rules" },
      { href: "/data-centers/findings", label: "Findings", note: "state by state and federal" },
      { href: "/data-centers/report", label: "The Report", note: "the full study, methods and verification log" },
      { href: "/newsroom/who-paid-for-the-data-centers", label: "Case Study", note: "the narrative" },
    ],
  },
  {
    title: "Explore the network",
    blurb: "The whole influence graph, from any starting point.",
    links: [
      { href: "/", label: "Influence Map" },
      { href: "/explore", label: "Explore" },
      { href: "/search", label: "Search" },
      { href: "/leaderboard", label: "Leaderboards" },
      { href: "/sectors", label: "Industries" },
      { href: "/money-flow", label: "Money Flow" },
      { href: "/compare", label: "Compare" },
      { href: "/committees", label: "Committees" },
      { href: "/geography", label: "Geography" },
      { href: "/timeline", label: "Timeline" },
    ],
  },
  {
    title: "Investigations",
    blurb: "Guided paths, case studies and the tools to build your own.",
    links: [
      { href: "/investigations", label: "Guided Paths" },
      { href: "/investigations/build", label: "Build Investigation" },
      { href: "/newsroom", label: "Newsroom" },
    ],
  },
  {
    title: "Money, votes and rules",
    blurb: "Each dataset on its own page.",
    links: [
      { href: "/elections", label: "Elections" },
      { href: "/votes", label: "Votes" },
      { href: "/lobbying", label: "Lobbying" },
      { href: "/lobbying/revolving-door", label: "Revolving Door" },
      { href: "/policy", label: "Policy Events" },
      { href: "/regulations", label: "Regulation Costs" },
      { href: "/regulatory", label: "Regulatory Capture" },
      { href: "/deregulation", label: "Deregulation" },
    ],
  },
  {
    title: "Trackers",
    blurb: "Standing trackers for particular networks.",
    links: [
      { href: "/israel-lobby", label: "Israel Lobby", note: "AIPAC, UDP and DMFI spending by candidate" },
      { href: "/trump-inc", label: "Trump Inc" },
      { href: "/insider-trading", label: "Insider Trading" },
      { href: "/think-tanks", label: "Think Tanks" },
      { href: "/fara", label: "Foreign Influence" },
    ],
  },
  {
    title: "About",
    blurb: "",
    links: [
      { href: "/about", label: "About" },
      { href: "/methodology", label: "Methodology" },
      { href: "/api-docs", label: "API" },
      { href: "/donate", label: "Support This Project" },
    ],
  },
];

export default function AllPagesPage() {
  return (
    <div className="max-w-4xl mx-auto">
      <div className="mb-8">
        <h1 className="text-[22px] font-normal tracking-[-0.02em] text-[#10132A] mb-2">All Pages</h1>
        <p className="text-[14px] text-[#64748B] max-w-2xl leading-relaxed">
          Every section of the site. The sidebar carries the pages most readers want; everything else is here.
        </p>
      </div>
      <div className="grid gap-6 sm:grid-cols-2">
        {GROUPS.map((g) => (
          <section key={g.title} className="rounded-lg border border-[#E2E8F0] bg-white p-5">
            <h2 className="text-[11px] uppercase tracking-[0.15em] text-[#94A3B8] font-medium mb-1">{g.title}</h2>
            {g.blurb && <p className="text-[12.5px] text-[#64748B] mb-3">{g.blurb}</p>}
            <ul className="space-y-1.5">
              {g.links.map((l) => (
                <li key={l.href}>
                  <Link href={l.href} className="text-[14px] text-[#1A3656] hover:text-[#2563EB] underline-offset-2 hover:underline">
                    {l.label}
                  </Link>
                  {l.note && <span className="text-[12px] text-[#94A3B8]"> — {l.note}</span>}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
