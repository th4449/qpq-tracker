// src/app/leaderboard/page.tsx
// Leaderboard with ranked tables for top donors, top recipients, top PAC
// spenders, most connected entities, bills with most connections, most
// voted-on bills, and FARA registrants by country.
// Editorial transparency aesthetic — clean tables, data-forward.
//
// All heavy aggregation is pushed to database RPC functions so the page
// loads in < 1 second regardless of table size.

import Link from "next/link";
import { createServiceClient } from "@/lib/supabase/server";
import { TYPE_COLORS } from "@/lib/entity-display";
import { faraCountryHref, getFaraIndex } from "@/lib/queries/fara";

import type { Metadata } from "next";

// Force dynamic rendering so every request gets fresh data.
// Regenerated at most hourly (see "Caching" in docs/ENGINEERING.md).
export const revalidate = 3600;

export const metadata: Metadata = {
  title: "Leaderboard",
  description: "Rankings of top political donors, recipients, PAC spenders, and most connected entities.",
};

function formatCurrency(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(value);
}

// Compact, leaderboard-specific labels (abbreviated on purpose). The colour
// map is shared from @/lib/entity-display.
const TYPE_LABELS: Record<string, string> = {
  person: "Person",
  organization: "Org",
  pac: "PAC",
  government_body: "Agency",
  legislative_body: "Legislature",
  think_tank: "Think Tank",
};

export default async function LeaderboardPage() {
  const supabase = createServiceClient();

  // Donors and recipients stay on their RPCs: they already read
  // leaderboard_cache and return in ~10ms, and get_top_donors carries the
  // quarantine filter added in migration 127, which must not be bypassed.
  //
  // The other five used to aggregate from scratch on every request — measured
  // at 2,936ms (connected), 3,061ms (voted_bills), 1,868ms (connected_bills),
  // 1,842ms (pac_spenders) and ~1,400ms (fara), which is what made this page
  // 22s before the tables were vacuumed and 11.6s after. They now read
  // leaderboard_panel_cache (migration 131), refreshed from
  // refresh_homepage_stats_cache() on the weekly cron.
  // Migration 290: joint-fundraising committees (Harris Victory Fund, the
  // Trump JFCs) are not donors — their outflows are transfers to the
  // participant committees — so refresh_leaderboard_cache() files them under
  // category 'donors_jfc' and this page lists them separately.
  //
  // The FARA table reads get_fara_index(), the function behind /fara, so a
  // country the Justice Department filed under two labels (GERMANY and
  // GERMANY, FEDERAL REPUBLIC OF) is one row here and on its own page. The
  // cached fara_by_country panel ranked each label separately.
  const [donorsRes, recipientsRes, jfcRes, panelsRes, faraIndex] = await Promise.all([
    supabase.rpc("get_top_donors", { n: 15 }),
    supabase.rpc("get_top_recipients", { n: 15 }),
    supabase
      .from("leaderboard_cache")
      .select("entity_id, entity_name, entity_type, total_amount")
      .eq("category", "donors_jfc")
      .order("rank", { ascending: true })
      .limit(8),
    supabase.from("leaderboard_panel_cache").select("panel, payload"),
    getFaraIndex(supabase),
  ]);

  // Throw on a failed read: ISR then keeps serving the last good page
  // instead of caching an empty leaderboard for an hour.
  if (donorsRes.error) throw new Error(`get_top_donors: ${donorsRes.error.message}`);
  if (recipientsRes.error) throw new Error(`get_top_recipients: ${recipientsRes.error.message}`);
  if (jfcRes.error) throw new Error(`leaderboard_cache donors_jfc: ${jfcRes.error.message}`);
  if (panelsRes.error) throw new Error(`leaderboard_panel_cache: ${panelsRes.error.message}`);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const panels = new Map<string, any[]>();
  for (const row of panelsRes.data ?? []) {
    panels.set(row.panel, Array.isArray(row.payload) ? row.payload : []);
  }
  // The cache holds 50 rows per panel so these limits stay a presentation
  // decision; they match what this page rendered before.
  const panel = (name: string, n: number) => (panels.get(name) ?? []).slice(0, n);

  const topDonors = donorsRes.data;
  const topRecipients = recipientsRes.data;
  const topJfcs = jfcRes.data ?? [];

  // A candidate's campaign committee and a party committee are typed pac in
  // the database. The FEC committee type on the entity says which they are,
  // so Harris for President is not labelled a PAC (review 2026-11-23, F16).
  const pacIds = Array.from(new Set(
    [...(topDonors ?? []), ...(topRecipients ?? []), ...topJfcs]
      .filter((r: { entity_type: string }) => r.entity_type === "pac")
      .map((r: { entity_id: string }) => r.entity_id),
  ));
  const fecTypeById = new Map<string, string>();
  if (pacIds.length > 0) {
    const { data: fecTypes, error: fecTypesErr } = await supabase
      .from("entities")
      .select("id, fec_type:metadata->>fec_committee_type")
      .in("id", pacIds);
    if (fecTypesErr) console.error("leaderboard committee types error:", fecTypesErr);
    for (const e of fecTypes ?? []) {
      if (e.fec_type) fecTypeById.set(e.id as string, e.fec_type as string);
    }
  }
  const typeLabel = (row: { entity_id: string; entity_type: string }) => {
    const fecType = row.entity_type === "pac" ? fecTypeById.get(row.entity_id) : undefined;
    if (fecType && ["H", "S", "P"].includes(fecType)) return "Campaign";
    if (fecType && ["X", "Y", "Z"].includes(fecType)) return "Party";
    return TYPE_LABELS[row.entity_type] || row.entity_type;
  };
  const topPacSpenders = panel("pac_spenders", 10);
  // The footnote reads Fairshake's figure from the same row the table shows
  // (all cycles). It once quoted the 2024 cycle alone ($86.3M) next to an
  // all-cycle table figure.
  const fairshakeRow = (topPacSpenders ?? []).find(
    (r: { entity_name?: string }) => /^fairshake/i.test(String(r.entity_name ?? "")),
  ) as { transfers_to_committees?: number } | undefined;
  const fairshakeTransfers = Number(fairshakeRow?.transfers_to_committees ?? 0);
  const topConnected = panel("connected", 15);
  const topVotedBills = panel("voted_bills", 10);
  const topConnectedBills = panel("connected_bills", 10);
  const faraByCountry = [...faraIndex.countries]
    .sort((a, b) => b.principals - a.principals || a.country.localeCompare(b.country))
    .slice(0, 20);

  // Helper to render a status badge
  function StatusBadge({ status }: { status: string | null }) {
    const color = !status ? "bg-[#F5F7FA] text-[#64748B]"
      : /passed|enacted/i.test(status) ? "bg-emerald-50 text-emerald-700"
      : /failed|rejected|vetoed/i.test(status) ? "bg-red-50 text-red-700"
      : "bg-[#F5F7FA] text-[#64748B]";
    return (
      <span className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-medium ${color}`}>
        {status || "pending"}
      </span>
    );
  }

  return (
    <div>
      <div className="mb-10">
        <h1 className="text-[24px] font-semibold tracking-[-0.02em] text-[#10132A] mb-2">Leaderboards</h1>
        <p className="text-[14px] text-[#64748B] max-w-2xl mb-3">
          These rankings show who spends the most, who receives the most, and where influence concentrates.
        </p>
        <div className="border border-[#E4D9C8] bg-[#FBF6EC] rounded px-4 py-3 max-w-3xl text-[12px] text-[#5C4A2C] leading-relaxed">
          <span className="font-medium text-[#3F2F18]">Methodology.</span>{" "}
          The dollar figures below are <span className="font-medium">tracked totals</span>:
          sums of the itemized rows this database has ingested from FEC filings and from the
          state campaign-finance systems it covers (Texas, California, Illinois, Virginia,
          Georgia and others), summed across every cycle the tracker holds, 2016 to 2026.
          They are not a committee&apos;s full FEC cycle receipts or disbursements, and they
          are not one cycle&apos;s figures: a committee active in five cycles is ranked beside
          one active in a single cycle. Coverage varies by entity and cycle, so each is a floor.
          Top Donors is ranked by contributions and transfers alone; a candidate&apos;s own money
          to their own campaign is left out, and the outside-spending columns are shown beside the
          ranking without setting its order.
          Contributions and transfers are shown separately from independent expenditures.
          Independent expenditures for a candidate are shown separately from those against.
          The columns are never added together. Joint-fundraising committees, whose outflows are transfers to
          their participants, are listed on their own. Click any entity for the itemized rows
          and a link to its FEC committee profile for the official totals.
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* Top Donors */}
        <section>
          <h2 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-3">
            Top Donors
          </h2>
          {(topDonors ?? []).length > 0 ? (
            <div className="border border-[#D9DEE4] rounded overflow-hidden shadow-sm">
              <table className="w-full text-[13px]">
                <thead className="bg-[#1A3656] text-left text-white/80">
                  <tr>
                    <th className="px-4 py-2.5 font-medium w-8">#</th>
                    <th className="px-4 py-2.5 font-medium">Name</th>
                    <th className="px-4 py-2.5 font-medium text-right" title="Tracked contributions and transfers FROM this entity to recipients in this database (non-IE rows). May undercount the FEC cycle total.">Contributions &amp; transfers</th>
                    <th className="px-4 py-2.5 font-medium text-right" title="Tracked independent expenditures reported by this entity: spent FOR candidates / spent AGAINST candidates (or of unrecorded direction). Never added to the contributions column.">IE for / against</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D9DEE4]/50">
                  {(topDonors ?? []).map((row: { entity_id: string; entity_name: string; entity_type: string; total_amount: number; ie_support: number | null; ie_oppose: number | null }, i: number) => (
                    <tr key={row.entity_id} className="hover:bg-[#F5F7FA] transition-colors">
                      <td className="px-4 py-2.5 text-[#D9DEE4] font-mono text-[12px]">{i + 1}</td>
                      <td className="px-4 py-2.5">
                        <Link href={`/entity/${row.entity_id}`} prefetch={false} className="text-[#10132A] hover:text-[#2563EB] transition-colors">
                          {row.entity_name}
                        </Link>
                        <span className={`ml-2 text-[10px] px-1.5 py-0.5 rounded ${TYPE_COLORS[row.entity_type] || ""}`}>
                          {typeLabel(row)}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-[#10132A]">{formatCurrency(Number(row.total_amount ?? 0))}</td>
                      <td className="px-4 py-2.5 text-right font-mono text-[12px] text-[#475569] whitespace-nowrap">
                        {Number(row.ie_support ?? 0) + Number(row.ie_oppose ?? 0) > 0
                          ? `${formatCurrency(Number(row.ie_support ?? 0))} / ${formatCurrency(Number(row.ie_oppose ?? 0))}`
                          : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-[13px] text-[#64748B] border border-dashed border-[#D9DEE4] rounded-lg p-6 text-center">
              No donation data yet.
            </p>
          )}
          <p className="mt-2 text-[11px] text-[#64748B] leading-relaxed">
            Ranked by the larger of the two columns. Includes state filing-system rows for
            donors active in the states this database covers.
          </p>

          {topJfcs.length > 0 && (
            <div className="mt-5">
              <h3 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-2">
                Joint-fundraising committees
              </h3>
              <p className="text-[11px] text-[#64748B] mb-2 leading-relaxed">
                Listed separately. A joint-fundraising committee&apos;s outflows are transfers of
                its donors&apos; money to the participant committees, not giving of its own.
              </p>
              <div className="border border-[#D9DEE4] rounded overflow-hidden shadow-sm">
                <table className="w-full text-[13px]">
                  <thead className="bg-[#F5F7FA] text-left text-[#475569]">
                    <tr>
                      <th className="px-4 py-2 font-medium w-8">#</th>
                      <th className="px-4 py-2 font-medium">Committee</th>
                      <th className="px-4 py-2 font-medium text-right" title="Tracked transfers from this joint-fundraising committee to its participant committees.">Transfers to participants</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#D9DEE4]/50">
                    {topJfcs.map((row: { entity_id: string; entity_name: string; entity_type: string; total_amount: number }, i: number) => (
                      <tr key={row.entity_id} className="hover:bg-[#F5F7FA] transition-colors">
                        <td className="px-4 py-2 text-[#D9DEE4] font-mono text-[12px]">{i + 1}</td>
                        <td className="px-4 py-2">
                          <Link href={`/entity/${row.entity_id}`} prefetch={false} className="text-[#10132A] hover:text-[#2563EB] transition-colors">
                            {row.entity_name}
                          </Link>
                          <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-[#FBF6EC] text-[#5C4A2C]">JFC</span>
                        </td>
                        <td className="px-4 py-2 text-right font-mono text-[#10132A]">{formatCurrency(Number(row.total_amount ?? 0))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>

        {/* Top Recipients */}
        <section>
          <h2 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-3">
            Top Recipients
          </h2>
          {(topRecipients ?? []).length > 0 ? (
            <div className="border border-[#D9DEE4] rounded overflow-hidden shadow-sm">
              <table className="w-full text-[13px]">
                <thead className="bg-[#1A3656] text-left text-white/80">
                  <tr>
                    <th className="px-4 py-2.5 font-medium w-8">#</th>
                    <th className="px-4 py-2.5 font-medium">Name</th>
                    <th className="px-4 py-2.5 font-medium text-right" title="Tracked contributions and transfers received by this entity from donors in this database (non-IE rows). Independent expenditures about a candidate are not receipts and are not included. May undercount the FEC cycle total if Schedule A inflows have not been ingested.">Contributions &amp; transfers received</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D9DEE4]/50">
                  {(topRecipients ?? []).map((row: { entity_id: string; entity_name: string; entity_type: string; total_amount: number }, i: number) => (
                    <tr key={row.entity_id} className="hover:bg-[#F5F7FA] transition-colors">
                      <td className="px-4 py-2.5 text-[#D9DEE4] font-mono text-[12px]">{i + 1}</td>
                      <td className="px-4 py-2.5">
                        <Link href={`/entity/${row.entity_id}`} prefetch={false} className="text-[#10132A] hover:text-[#2563EB] transition-colors">
                          {row.entity_name}
                        </Link>
                        <span className={`ml-2 text-[10px] px-1.5 py-0.5 rounded ${TYPE_COLORS[row.entity_type] || ""}`}>
                          {typeLabel(row)}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-[#10132A]">{formatCurrency(row.total_amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-[13px] text-[#64748B] border border-dashed border-[#D9DEE4] rounded-lg p-6 text-center">
              No donation data yet.
            </p>
          )}
        </section>

        {/* Top PAC Spenders */}
        <section>
          <h2 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-3">
            Top PAC Spenders
          </h2>
          {(topPacSpenders ?? []).length > 0 ? (
            <div className="border border-[#D9DEE4] rounded overflow-hidden shadow-sm">
              <table className="w-full text-[13px]">
                <thead className="bg-[#1A3656] text-left text-white/80">
                  <tr>
                    <th className="px-4 py-2.5 font-medium w-8">#</th>
                    <th className="px-4 py-2.5 font-medium">PAC</th>
                    <th className="px-4 py-2.5 font-medium text-right" title="Tracked direct contributions from this PAC to candidates and their committees (non-IE rows).">Direct to candidates</th>
                    <th className="px-4 py-2.5 font-medium text-right" title="Tracked transfers from this PAC to other committees (affiliates, party committees, other PACs). Not giving to candidates.">To other committees</th>
                    <th className="px-4 py-2.5 font-medium text-right" title="Tracked independent expenditures reported by this PAC: spent FOR candidates / spent AGAINST candidates. Expenditures whose direction the filing does not record are listed in the footnote and in neither column.">IE for / against</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D9DEE4]/50">
                  {(topPacSpenders ?? []).map((row: { entity_id: string; entity_name: string; total_amount: number; direct_to_candidates: number; transfers_to_committees: number; ie_support: number; ie_oppose: number; ie_unspecified: number }, i: number) => (
                    <tr key={row.entity_id} className="hover:bg-[#F5F7FA] transition-colors">
                      <td className="px-4 py-2.5 text-[#D9DEE4] font-mono text-[12px]">{i + 1}</td>
                      <td className="px-4 py-2.5">
                        <Link href={`/entity/${row.entity_id}`} prefetch={false} className="text-[#10132A] hover:text-[#2563EB] transition-colors">
                          {row.entity_name}
                        </Link>
                        {Number(row.ie_unspecified ?? 0) > 0 && (
                          <span className="ml-2 text-[10px] text-[#64748B]" title="Independent expenditures whose support/oppose direction the filing does not record.">
                            +{formatCurrency(Number(row.ie_unspecified))} IE, direction unrecorded
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-[#10132A]">{Number(row.direct_to_candidates ?? 0) > 0 ? formatCurrency(Number(row.direct_to_candidates)) : "—"}</td>
                      <td className="px-4 py-2.5 text-right font-mono text-[#475569]">{Number(row.transfers_to_committees ?? 0) > 0 ? formatCurrency(Number(row.transfers_to_committees)) : "—"}</td>
                      <td className="px-4 py-2.5 text-right font-mono text-[12px] text-[#10132A] whitespace-nowrap">
                        {Number(row.ie_support ?? 0) + Number(row.ie_oppose ?? 0) > 0
                          ? `${formatCurrency(Number(row.ie_support ?? 0))} / ${formatCurrency(Number(row.ie_oppose ?? 0))}`
                          : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-[13px] text-[#64748B] border border-dashed border-[#D9DEE4] rounded-lg p-6 text-center">
              No PAC spending data yet.
            </p>
          )}
          <p className="mt-2 text-[11px] text-[#64748B] leading-relaxed">
            Ranked by the larger of direct giving to candidates and total independent
            expenditures. Party, candidate and joint-fundraising committees are not listed as
            PACs here.
            {fairshakeTransfers > 0 && (
              <>
                {" "}Fairshake&apos;s {formatCurrency(fairshakeTransfers)} to other committees,
                across all cycles, is its transfers to Defend American Jobs and Protect
                Progress, not candidate giving.
              </>
            )}
          </p>
        </section>

        {/* Most Connected */}
        <section>
          <h2 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-3">
            Most Connected
          </h2>
          {(topConnected ?? []).length > 0 ? (
            <div className="border border-[#D9DEE4] rounded overflow-hidden shadow-sm">
              <table className="w-full text-[13px]">
                <thead className="bg-[#1A3656] text-left text-white/80">
                  <tr>
                    <th className="px-4 py-2.5 font-medium w-8">#</th>
                    <th className="px-4 py-2.5 font-medium">Name</th>
                    <th className="px-4 py-2.5 font-medium text-right">Connections</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D9DEE4]/50">
                  {(topConnected ?? []).map((row: { entity_id: string; entity_name: string; entity_type: string; degree: number }, i: number) => (
                    <tr key={row.entity_id} className="hover:bg-[#F5F7FA] transition-colors">
                      <td className="px-4 py-2.5 text-[#D9DEE4] font-mono text-[12px]">{i + 1}</td>
                      <td className="px-4 py-2.5">
                        <Link href={`/entity/${row.entity_id}`} prefetch={false} className="text-[#10132A] hover:text-[#2563EB] transition-colors">
                          {row.entity_name}
                        </Link>
                        <span className={`ml-2 text-[10px] px-1.5 py-0.5 rounded ${TYPE_COLORS[row.entity_type] || ""}`}>
                          {typeLabel(row)}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-[#10132A]">{row.degree}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-[13px] text-[#64748B] border border-dashed border-[#D9DEE4] rounded-lg p-6 text-center">
              No relationship data yet.
            </p>
          )}
          <p className="mt-2 text-[11px] text-[#64748B] leading-relaxed">
            Connections are relationship rows of every type (votes, donations, lobbying,
            employment). Names are shown as filed. Persons filed as &ldquo;LAST, FIRST&rdquo; are
            reformatted for display. Donor-advised-fund sponsors rank high because each
            IRS Schedule I grant is a row.
          </p>
        </section>

        {/* Bills with Most Connections */}
        <section>
          <h2 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-3">
            Bills with Most Connections
          </h2>
          {(topConnectedBills ?? []).length > 0 ? (
            <div className="border border-[#D9DEE4] rounded overflow-hidden shadow-sm">
              <table className="w-full text-[13px]">
                <thead className="bg-[#1A3656] text-left text-white/80">
                  <tr>
                    <th className="px-4 py-2.5 font-medium w-8">#</th>
                    <th className="px-4 py-2.5 font-medium">Bill</th>
                    <th className="px-4 py-2.5 font-medium text-right">Links</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D9DEE4]/50">
                  {(topConnectedBills ?? []).map((row: { outcome_id: string; outcome_title: string; outcome_status: string | null; connection_count: number }, i: number) => (
                    <tr key={row.outcome_id} className="hover:bg-[#F5F7FA] transition-colors">
                      <td className="px-4 py-2.5 text-[#D9DEE4] font-mono text-[12px]">{i + 1}</td>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-2">
                          <StatusBadge status={row.outcome_status} />
                          <Link href={`/bill/${row.outcome_id}`} prefetch={false} className="text-[#10132A] hover:text-[#2563EB] transition-colors truncate">
                            {row.outcome_title}
                          </Link>
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-[#10132A]">{row.connection_count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-[13px] text-[#64748B] border border-dashed border-[#D9DEE4] rounded-lg p-6 text-center">
              No bill connection data yet.
            </p>
          )}
        </section>

        {/* Most Voted-On Bills */}
        <section>
          <h2 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-3">
            Most Voted-On Bills
          </h2>
          {(topVotedBills ?? []).length > 0 ? (
            <div className="border border-[#D9DEE4] rounded overflow-hidden shadow-sm">
              <table className="w-full text-[13px]">
                <thead className="bg-[#1A3656] text-left text-white/80">
                  <tr>
                    <th className="px-4 py-2.5 font-medium w-8">#</th>
                    <th className="px-4 py-2.5 font-medium">Bill</th>
                    <th className="px-4 py-2.5 font-medium text-right">Votes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D9DEE4]/50">
                  {(topVotedBills ?? []).map((row: { outcome_id: string; outcome_title: string; outcome_status: string | null; vote_count: number }, i: number) => (
                    <tr key={row.outcome_id} className="hover:bg-[#F5F7FA] transition-colors">
                      <td className="px-4 py-2.5 text-[#D9DEE4] font-mono text-[12px]">{i + 1}</td>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-2">
                          <StatusBadge status={row.outcome_status} />
                          <span className="text-[#10132A] truncate">
                            {row.outcome_title}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-[#10132A]">{row.vote_count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-[13px] text-[#64748B] border border-dashed border-[#D9DEE4] rounded-lg p-6 text-center">
              No vote data yet.
            </p>
          )}
        </section>

        {/* FARA Registrants by Country */}
        <section>
          <h2 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-3">
            FARA Registrants by Country
          </h2>
          {faraByCountry.length > 0 ? (
            <div className="border border-[#D9DEE4] rounded overflow-hidden shadow-sm">
              <table className="w-full text-[13px]">
                <thead className="bg-[#1A3656] text-left text-white/80">
                  <tr>
                    <th className="px-4 py-2.5 font-medium w-8">#</th>
                    <th className="px-4 py-2.5 font-medium">Country</th>
                    <th className="px-4 py-2.5 font-medium text-right">Foreign principals</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D9DEE4]/50">
                  {faraByCountry.map((row, i) => (
                    <tr key={row.country} className="hover:bg-[#F5F7FA] transition-colors">
                      <td className="px-4 py-2.5 text-[#D9DEE4] font-mono text-[12px]">{i + 1}</td>
                      <td className="px-4 py-2.5">
                        <Link
                          href={faraCountryHref(row.country)}
                          prefetch={false}
                          className="text-[#10132A] hover:text-[#2563EB] transition-colors"
                        >
                          {row.country}
                        </Link>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-[#10132A]">{row.principals.toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="px-4 py-2.5 text-[12px] text-[#64748B] border-t border-[#D9DEE4]/50">
                Ranked by the number of foreign principals on file with the Justice Department. Names the department
                used for the same country are counted together: Germany includes GERMANY, FEDERAL REPUBLIC OF.
                Soviet-era registrations stay under USSR.
              </p>
            </div>
          ) : (
            <p className="text-[13px] text-[#64748B] border border-dashed border-[#D9DEE4] rounded-lg p-6 text-center">
              No FARA data yet.
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
