// src/app/regulatory/page.tsx
// Regulatory Capture overview page. Lists all government_body entities,
// their industry connections, and provides the academic framework for
// understanding regulatory capture.
//
// This page exists because agencies like the SEC or CFTC should not be
// displayed alongside lobbyists and donors in the general relationships
// view — they are the captured entities, not participants in the influence
// chain. This page shows HOW they have been captured.

import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { NetworkGraph } from "@/components/graph/NetworkGraph";

export const metadata: Metadata = {
  title: "Regulatory Capture",
  description:
    "How industry captures the agencies meant to regulate it. Tracking revolving doors, dismissed enforcement, and industry influence on regulatory bodies.",
};

// Fetch all government bodies and their capture indicators
async function getRegulatoryData() {
  const supabase = await createClient();

  // All government body entities
  const { data: agencies } = await supabase
    .from("entities")
    .select("id, name, description, metadata, sectors")
    .eq("type", "government_body")
    .order("name");

  // Relationships where agencies are targets (who influences them)
  const agencyIds = (agencies ?? []).map((a) => a.id);
  let relsToAgencies: { source_entity_id: string; target_entity_id: string; relationship_type: string; description: string | null }[] = [];
  if (agencyIds.length > 0) {
    const { data } = await supabase
      .from("relationships")
      .select("source_entity_id, target_entity_id, relationship_type, description")
      .in("target_entity_id", agencyIds);
    relsToAgencies = data ?? [];
  }

  // Relationships where agencies are sources (what they do)
  let relsFromAgencies: { source_entity_id: string; target_entity_id: string | null; target_outcome_id: string | null; relationship_type: string; description: string | null }[] = [];
  if (agencyIds.length > 0) {
    const { data } = await supabase
      .from("relationships")
      .select("source_entity_id, target_entity_id, target_outcome_id, relationship_type, description")
      .in("source_entity_id", agencyIds);
    relsFromAgencies = data ?? [];
  }

  // Look up names of connected entities
  const connectedIds = new Set<string>();
  for (const r of relsToAgencies) connectedIds.add(r.source_entity_id);
  for (const r of relsFromAgencies) { if (r.target_entity_id) connectedIds.add(r.target_entity_id); }

  const nameMap = new Map<string, { name: string; type: string }>();
  if (connectedIds.size > 0) {
    const idArr = Array.from(connectedIds);
    for (let i = 0; i < idArr.length; i += 50) {
      const chunk = idArr.slice(i, i + 50);
      const { data } = await supabase.from("entities").select("id, name, type").in("id", chunk);
      for (const e of data ?? []) nameMap.set(e.id, { name: e.name, type: e.type });
    }
  }

  return { agencies: agencies ?? [], relsToAgencies, relsFromAgencies, nameMap };
}

export default async function RegulatoryCapturePage() {
  const { agencies, relsToAgencies, relsFromAgencies, nameMap } = await getRegulatoryData();

  // Group relationships by agency
  const inboundByAgency = new Map<string, typeof relsToAgencies>();
  for (const r of relsToAgencies) {
    const arr = inboundByAgency.get(r.target_entity_id) ?? [];
    arr.push(r);
    inboundByAgency.set(r.target_entity_id, arr);
  }

  const outboundByAgency = new Map<string, typeof relsFromAgencies>();
  for (const r of relsFromAgencies) {
    const arr = outboundByAgency.get(r.source_entity_id) ?? [];
    arr.push(r);
    outboundByAgency.set(r.source_entity_id, arr);
  }

  return (
    <div className="max-w-6xl mx-auto">
      {/* Header */}
      <div className="mb-10">
        <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-[#10132A] mb-2">
          Regulatory Capture
        </h1>
        <p className="text-[15px] text-[#64748B] leading-relaxed max-w-3xl">
          When the agencies meant to regulate an industry instead serve that
          industry&rsquo;s interests. This page tracks evidence of capture across
          U.S. regulatory bodies.
        </p>
      </div>

      {/* Influence Map — shows the full regulatory capture network */}
      <section className="mb-12">
        <h2 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-3">
          Regulatory influence map
        </h2>
        <p className="text-[13px] text-[#64748B] mb-4">
          Interactive network of agencies, the entities influencing them, and the
          policy outcomes they oversee. Select an agency in the graph to explore
          its connections.
        </p>
        <div className="border border-[#D9DEE4] rounded-lg overflow-hidden bg-white shadow-sm min-h-[500px]">
          <NetworkGraph />
        </div>
      </section>

      {/* Academic framework section */}
      <section className="mb-12 border-l-2 border-[#D9DEE4] pl-5">
        <h2 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-3">
          What is regulatory capture
        </h2>
        <div className="text-[14px] text-[#10132A] leading-relaxed space-y-3">
          <p>
            Regulatory capture occurs when a regulatory agency, created to act in
            the public interest, instead advances the commercial or political
            concerns of the industry it is charged with regulating. The concept
            was formalized by economist George Stigler in his 1971 paper
            &ldquo;The Theory of Economic Regulation,&rdquo; for which he later
            received the Nobel Prize.
          </p>
          <p>
            The academic literature identifies several predictable consequences of
            capture. Enforcement actions decline in frequency and severity.
            Rule-making increasingly favors incumbent firms over new entrants and
            consumers. Personnel move freely between the regulator and the
            regulated (the &ldquo;revolving door&rdquo;). Industry representatives
            dominate advisory panels and public comment processes. Over time, the
            agency&rsquo;s institutional culture aligns with the interests it was
            meant to check.
          </p>
          <p>
            Key scholars in this area include Stigler (1971), Peltzman (1976),
            Carpenter and Moss (2013), and Kwak (2013). The phenomenon is
            distinct from simple corruption — it operates through legitimate
            channels including lobbying, campaign finance, personnel pipelines,
            and information asymmetry.
          </p>
        </div>
      </section>

      {/* Indicators of capture */}
      <section className="mb-12">
        <h2 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-4">
          Indicators tracked
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="border border-[#D9DEE4] rounded p-4">
            <div className="text-sm font-medium text-[#10132A] mb-1">Revolving door</div>
            <div className="text-xs text-[#64748B]">Former industry executives in agency leadership, and former regulators moving to industry positions</div>
          </div>
          <div className="border border-[#D9DEE4] rounded p-4">
            <div className="text-sm font-medium text-[#10132A] mb-1">Enforcement decline</div>
            <div className="text-xs text-[#64748B]">Reduced enforcement actions, dismissed cases, deferred prosecution agreements, and declining fine amounts</div>
          </div>
          <div className="border border-[#D9DEE4] rounded p-4">
            <div className="text-sm font-medium text-[#10132A] mb-1">Industry funding</div>
            <div className="text-xs text-[#64748B]">Campaign contributions from regulated entities to legislators who oversee the agency</div>
          </div>
          <div className="border border-[#D9DEE4] rounded p-4">
            <div className="text-sm font-medium text-[#10132A] mb-1">Advisory capture</div>
            <div className="text-xs text-[#64748B]">Industry representatives dominating advisory committees and public comment processes</div>
          </div>
        </div>
      </section>

      {/* Agency list */}
      <section>
        <h2 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-4">
          Tracked agencies
        </h2>

        {agencies.length === 0 ? (
          <div className="text-center py-10 border border-[#D9DEE4] rounded text-sm text-[#64748B]">
            No government body entities in the database yet. Run the ingestion
            scripts to populate regulatory agencies.
          </div>
        ) : (
          <div className="space-y-6">
            {agencies.map((agency) => {
              const inbound = inboundByAgency.get(agency.id) ?? [];
              const outbound = outboundByAgency.get(agency.id) ?? [];
              const sectors = (agency.sectors as string[]) ?? [];

              return (
                <div key={agency.id} className="border border-[#D9DEE4] rounded p-5">
                  <div className="flex items-start justify-between mb-2">
                    <div>
                      <Link
                        href={`/entity/${agency.id}`}
                        className="text-[15px] font-medium text-[#10132A] hover:text-[#2563EB] transition-colors"
                      >
                        {agency.name}
                      </Link>
                      {sectors.length > 0 && (
                        <div className="flex gap-1.5 mt-1">
                          {sectors.map((s) => (
                            <span key={s} className="text-[10px] bg-[#F5F7FA] text-[#64748B] px-1.5 py-0.5 rounded">
                              {s.replace(/_/g, " ")}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                    <span className="text-[10px] font-medium text-red-600 bg-red-50 px-2 py-0.5 rounded uppercase tracking-wide">
                      Government Body
                    </span>
                  </div>

                  {agency.description && (
                    <p className="text-[13px] text-[#64748B] mb-3">{agency.description}</p>
                  )}

                  {/* Inbound influence (who is trying to capture this agency) */}
                  {inbound.length > 0 && (
                    <div className="mt-3">
                      <div className="text-[10px] font-semibold text-[#64748B] uppercase tracking-[0.08em] mb-1.5">
                        Influenced by
                      </div>
                      <div className="space-y-1">
                        {inbound.slice(0, 5).map((r, i) => {
                          const source = nameMap.get(r.source_entity_id);
                          return (
                            <div key={i} className="flex items-center gap-2 text-[13px]">
                              <span className="text-[#64748B]">&larr;</span>
                              <Link href={`/entity/${r.source_entity_id}`} className="text-[#2563EB] hover:underline">
                                {source?.name ?? r.source_entity_id}
                              </Link>
                              <span className="text-[#64748B] text-xs">
                                ({r.relationship_type.replace(/_/g, " ")})
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Outbound actions (what the agency has done) */}
                  {outbound.length > 0 && (
                    <div className="mt-3">
                      <div className="text-[10px] font-semibold text-[#64748B] uppercase tracking-[0.08em] mb-1.5">
                        Actions
                      </div>
                      <div className="space-y-1">
                        {outbound.slice(0, 5).map((r, i) => {
                          const target = r.target_entity_id ? nameMap.get(r.target_entity_id) : null;
                          return (
                            <div key={i} className="flex items-center gap-2 text-[13px]">
                              <span className="text-[#64748B]">&rarr;</span>
                              {target ? (
                                <Link href={`/entity/${r.target_entity_id!}`} className="text-[#2563EB] hover:underline">
                                  {target.name}
                                </Link>
                              ) : (
                                <span className="text-[#64748B]">{r.description}</span>
                              )}
                              <span className="text-[#64748B] text-xs">
                                ({r.relationship_type.replace(/_/g, " ")})
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {inbound.length === 0 && outbound.length === 0 && (
                    <p className="text-xs text-[#64748B] italic mt-2">
                      No capture indicators recorded yet.
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Literature references */}
      <section className="mt-12 pt-6 border-t border-[#D9DEE4]">
        <h2 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-3">
          Further reading
        </h2>
        <div className="text-[13px] text-[#64748B] space-y-1.5">
          <p>Stigler, G. J. (1971). &ldquo;The Theory of Economic Regulation.&rdquo; Bell Journal of Economics and Management Science, 2(1), 3-21.</p>
          <p>Peltzman, S. (1976). &ldquo;Toward a More General Theory of Regulation.&rdquo; Journal of Law and Economics, 19(2), 211-240.</p>
          <p>Carpenter, D. &amp; Moss, D. A. (2013). &ldquo;Preventing Regulatory Capture.&rdquo; Cambridge University Press.</p>
          <p>Kwak, J. (2013). &ldquo;Cultural Capture and the Financial Crisis.&rdquo; In Preventing Regulatory Capture, Cambridge University Press.</p>
        </div>
      </section>
    </div>
  );
}
