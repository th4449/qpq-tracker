// src/app/api-docs/page.tsx
// Public API reference. Lists the read-only endpoints under /api/v1 that
// the site itself uses; anything not listed here is internal.

import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "API",
  description: "Read-only JSON endpoints behind the QPQ Tracker.",
};

type Endpoint = {
  path: string;
  summary: string;
  params?: { name: string; note: string }[];
};

const ENDPOINTS: Endpoint[] = [
  {
    path: "/api/v1/search",
    summary: "Entity name search, used for autocomplete.",
    params: [
      { name: "q", note: "search text, at least 2 characters" },
      { name: "limit", note: "max results, default 10, max 50" },
    ],
  },
  {
    path: "/api/v1/ego",
    summary: "An entity and its immediate connections, as nodes and edges.",
    params: [
      { name: "id", note: "entity UUID (required)" },
      { name: "limit", note: "max neighbour nodes, default 25, max 100" },
    ],
  },
  {
    path: "/api/v1/graph",
    summary: "The money graph in two shapes. By default, the largest donor-recipient pairs, with entity UUIDs as node ids. With view=stages, one sector's tracked money by stage, as used by the money-flow diagram: donors, sector PACs, recipients and votes. In that shape the smaller names in each column are folded into counted remainder nodes, so the amounts sum to the totals object, and node ids carry a role prefix. That shape also carries an employees object: gifts from people who report a listed sector company as their employer, by company and kind of recipient. It is their own money and is not part of the nodes, edges or totals.",
    params: [
      { name: "sector", note: "sector tag, for example crypto. Required with view=stages" },
      { name: "view", note: "stages for the by-stage shape. Default is pairs" },
      { name: "cycle", note: "with view=stages: election cycle, for example 2024. Default is every cycle" },
      { name: "party", note: "D or R. With view=stages, recipients of one party where party is known" },
      { name: "limit", note: "pairs only: max pairs, default 200, max 500" },
    ],
  },
  {
    path: "/api/v1/elections",
    summary: "Donor to PAC to candidate to result flows for a cycle, with summary counts. Won/Lost is reported only for rows with a sourced result; the rest flow to a \"result not sourced\" node.",
    params: [
      { name: "year", note: "election year" },
      { name: "state", note: "two-letter state code" },
      { name: "office", note: "senate or house" },
      { name: "sector", note: "sector tag" },
    ],
  },
  {
    path: "/api/v1/geo",
    summary: "Tracked direct contributions by US state, as two separate measures: by contributor state (total_given, contributor_count) and by candidate state (total_received, candidate_count). The two populations differ, so no net flow is given.",
  },
  {
    path: "/api/v1/insider-trading",
    summary: "Congressional stock transactions grouped by member.",
    params: [
      { name: "chamber", note: "house or senate" },
      { name: "ticker", note: "stock symbol" },
      { name: "from, to", note: "ISO dates bounding the transaction date" },
    ],
  },
  {
    path: "/api/v1/policy-events",
    summary: "Finance-sector policy events, each with the positions taken on it.",
    params: [
      { name: "type", note: "vote, enforcement, or rulemaking" },
      { name: "regulator", note: "fed, occ, fdic, sec, cftc, cfpb, doj, treasury, fincen, fsoc, congress, other" },
      { name: "sector", note: "financial sector slug" },
      { name: "from, to", note: "ISO dates bounding the event date" },
      { name: "limit, offset", note: "pagination, limit default 50, max 200" },
    ],
  },
  {
    path: "/api/v1/policy-events/{slug}",
    summary: "One policy event with positions, evidence, and tracked spending in its window.",
  },
  {
    path: "/api/v1/health",
    summary: "Liveness check.",
  },
];

export default function ApiDocsPage() {
  return (
    <div className="max-w-3xl">
      <h1 className="text-[22px] font-semibold text-[#10132A] mb-4">API</h1>
      <p className="text-[14px] text-[#10132A] leading-relaxed mb-3">
        The pages on this site are built on a small set of read-only JSON
        endpoints. They are public and can be called directly. No key is
        required at present. Responses are served from the same database as
        the site, so a figure returned here matches what the page shows.
      </p>
      <p className="text-[14px] text-[#64748B] leading-relaxed mb-8">
        Endpoints and fields may change without notice while the site is in
        beta. If you build on them, get in touch through the contact address
        on the About page so we can warn you before a breaking change.
      </p>

      <h2 className="text-[15px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-4 border-b border-[#D9DEE4] pb-2">
        Endpoints
      </h2>
      <dl className="divide-y divide-[#D9DEE4]">
        {ENDPOINTS.map((ep) => (
          <div key={ep.path} className="py-4">
            <dt className="font-mono text-[13px] text-[#10132A]">GET {ep.path}</dt>
            <dd className="mt-1 text-[13px] text-[#64748B] leading-relaxed">
              {ep.summary}
              {ep.params && (
                <table className="mt-2 text-[12px]">
                  <tbody>
                    {ep.params.map((p) => (
                      <tr key={p.name}>
                        <td className="font-mono pr-4 py-0.5 align-top text-[#10132A] whitespace-nowrap">{p.name}</td>
                        <td className="py-0.5 text-[#64748B]">{p.note}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </dd>
          </div>
        ))}
      </dl>

      <h2 className="text-[15px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mt-10 mb-4 border-b border-[#D9DEE4] pb-2">
        Example
      </h2>
      <pre className="text-[12px] bg-[#F5F7FA] border border-[#D9DEE4] rounded p-4 overflow-x-auto">
{`curl "https://www.purchasingpolicy.org/api/v1/search?q=fairshake&limit=5"`}
      </pre>
      <p className="mt-4 text-[13px] text-[#64748B] leading-relaxed">
        Entity IDs returned by search can be passed to the ego endpoint, and
        correspond to the entity pages at /entity/{"{id}"}.
      </p>
    </div>
  );
}
