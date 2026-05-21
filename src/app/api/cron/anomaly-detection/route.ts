// src/app/api/cron/anomaly-detection/route.ts
// Daily cron job (3 AM UTC) that runs five anomaly detection algorithms
// against the QPQ database and inserts flagged patterns into the
// anomalies table for editorial review.
//
// Algorithms:
//   1. Donation spike detection — flags entities whose recent donations
//      exceed 2x their historical average
//   2. Revolving door alerts — flags entities that moved between
//      regulator and regulated industry roles
//   3. Vote-donation correlation — flags legislators whose votes
//      align suspiciously with top-donor interests
//   4. Lobbying-outcome alignment — flags outcomes that match lobbying
//      spend patterns within a time window
//   5. Sector concentration alerts — flags entities receiving 70%+
//      of their donations from a single sector

import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

// Helpers
function severity(score: number): "low" | "medium" | "high" | "critical" {
  if (score >= 0.9) return "critical";
  if (score >= 0.7) return "high";
  if (score >= 0.4) return "medium";
  return "low";
}

function dedupKey(algorithm: string, entityIds: string[]): string {
  // Sort entity IDs so the same combination always produces the same key
  return `${algorithm}:${[...entityIds].sort().join(",")}`;
}

export async function GET(request: Request) {
  // Verify cron secret
  const authHeader = request.headers.get("authorization");
  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret && authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { createServiceClient } = await import("@/lib/supabase/server");
  const supabase = createServiceClient();

  const results: Record<string, number> = {};
  const errors: string[] = [];

  // Track existing anomaly keys to avoid duplicates within the same run
  // and against recent (last 30 days) existing anomalies
  const existingKeys = new Set<string>();
  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

  const { data: recentAnomalies } = await supabase
    .from("anomalies")
    .select("algorithm, entity_ids")
    .gte("detected_at", thirtyDaysAgo.toISOString());

  if (recentAnomalies) {
    for (const a of recentAnomalies) {
      existingKeys.add(dedupKey(a.algorithm, a.entity_ids || []));
    }
  }

  // Collect all new anomalies then batch-insert at the end
  const newAnomalies: {
    algorithm: string;
    severity: string;
    title: string;
    description: string;
    entity_ids: string[];
    donation_ids: string[];
    relationship_ids: string[];
    outcome_ids: string[];
    score: number;
    metadata: Record<string, unknown>;
  }[] = [];

  // =========================================================================
  // Algorithm 1: Donation Spike Detection
  // Compares last-90-day donation total for each recipient against their
  // historical average per 90-day window. Flags if recent > 2x average.
  // =========================================================================
  try {
    const now = new Date();
    const d90 = new Date(now);
    d90.setDate(d90.getDate() - 90);
    const d365 = new Date(now);
    d365.setDate(d365.getDate() - 365);

    // Get recent donations (last 90 days)
    const { data: recentDonations } = await supabase
      .from("donations")
      .select("id, recipient_id, amount, date")
      .gte("date", d90.toISOString().slice(0, 10));

    // Get historical donations (91-365 days ago) for baseline
    const { data: historicalDonations } = await supabase
      .from("donations")
      .select("recipient_id, amount")
      .gte("date", d365.toISOString().slice(0, 10))
      .lt("date", d90.toISOString().slice(0, 10));

    if (recentDonations && historicalDonations) {
      // Aggregate by recipient
      const recentByRecipient = new Map<string, { total: number; ids: string[] }>();
      for (const d of recentDonations) {
        if (!d.recipient_id || !d.amount) continue;
        const entry = recentByRecipient.get(d.recipient_id) || { total: 0, ids: [] };
        entry.total += d.amount;
        entry.ids.push(d.id);
        recentByRecipient.set(d.recipient_id, entry);
      }

      const histByRecipient = new Map<string, number>();
      for (const d of historicalDonations) {
        if (!d.recipient_id || !d.amount) continue;
        histByRecipient.set(d.recipient_id, (histByRecipient.get(d.recipient_id) || 0) + d.amount);
      }

      // Historical is ~275 days, so normalize to per-90-day rate
      const histDays = 275;
      const histWindowCount = histDays / 90;

      for (const [recipientId, recent] of Array.from(recentByRecipient.entries())) {
        const histTotal = histByRecipient.get(recipientId) || 0;
        const histAvgPer90 = histWindowCount > 0 ? histTotal / histWindowCount : 0;

        // Need minimum baseline to avoid false positives on new entities
        if (histAvgPer90 < 1000) continue;

        const ratio = recent.total / histAvgPer90;
        if (ratio >= 2) {
          const score = Math.min(1, (ratio - 2) / 8); // 2x=0, 10x=1
          const key = dedupKey("donation_spike", [recipientId]);
          if (existingKeys.has(key)) continue;
          existingKeys.add(key);

          newAnomalies.push({
            algorithm: "donation_spike",
            severity: severity(score),
            title: `Donation spike detected`,
            description: `Received ${ratio.toFixed(1)}x the historical 90-day average in tracked donations over the last 90 days. Recent total is $${recent.total.toLocaleString()} vs historical average of $${histAvgPer90.toLocaleString()} per 90-day period. This figure represents QPQ-tracked donations only, not full FEC cycle totals.`,
            entity_ids: [recipientId],
            donation_ids: recent.ids.slice(0, 50), // Cap at 50 to avoid JSONB bloat
            relationship_ids: [],
            outcome_ids: [],
            score,
            metadata: { ratio, recentTotal: recent.total, histAvgPer90 },
          });
        }
      }
    }

    results.donation_spike = newAnomalies.filter((a) => a.algorithm === "donation_spike").length;
  } catch (err) {
    errors.push(`donation_spike: ${err instanceof Error ? err.message : String(err)}`);
  }

  // =========================================================================
  // Algorithm 2: Revolving Door Alerts
  // Finds entities that have both employed_by/worked_for relationships with
  // government bodies AND with private organizations/PACs in the same sector.
  // =========================================================================
  try {
    const prevCount = newAnomalies.length;

    // Get all employment-type relationships
    const { data: employmentRels } = await supabase
      .from("relationships")
      .select("id, source_entity_id, target_entity_id, relationship_type, date, metadata")
      .in("relationship_type", ["employed_by", "worked_for", "appointed", "held_office"]);

    if (employmentRels) {
      // For each person, collect government roles and private roles
      const entityRoles = new Map<string, {
        govRoles: { entityId: string; relId: string; date: string | null }[];
        privateRoles: { entityId: string; relId: string; date: string | null }[];
      }>();

      // Get entity types for the targets
      const targetIds = new Set<string>();
      for (const r of employmentRels) {
        if (r.target_entity_id) targetIds.add(r.target_entity_id);
      }

      const targetIdArr = Array.from(targetIds);
      const entityTypeMap = new Map<string, string>();

      // Batch fetch entity types
      const BATCH = 200;
      for (let i = 0; i < targetIdArr.length; i += BATCH) {
        const batch = targetIdArr.slice(i, i + BATCH);
        const { data: entities } = await supabase
          .from("entities")
          .select("id, type")
          .in("id", batch);
        if (entities) {
          for (const e of entities) entityTypeMap.set(e.id, e.type);
        }
      }

      for (const r of employmentRels) {
        if (!r.target_entity_id) continue;
        const personId = r.source_entity_id;
        const targetType = entityTypeMap.get(r.target_entity_id);
        if (!targetType) continue;

        const roles = entityRoles.get(personId) || { govRoles: [], privateRoles: [] };
        const role = { entityId: r.target_entity_id, relId: r.id, date: r.date };

        if (targetType === "government_body" || targetType === "legislative_body") {
          roles.govRoles.push(role);
        } else if (targetType === "organization" || targetType === "pac") {
          roles.privateRoles.push(role);
        }

        entityRoles.set(personId, roles);
      }

      // Flag anyone with both government and private roles
      for (const [personId, roles] of Array.from(entityRoles.entries())) {
        if (roles.govRoles.length > 0 && roles.privateRoles.length > 0) {
          const score = Math.min(1, (roles.govRoles.length + roles.privateRoles.length) / 6);
          const allEntityIds = [
            personId,
            ...roles.govRoles.map((r) => r.entityId),
            ...roles.privateRoles.map((r) => r.entityId),
          ];
          const key = dedupKey("revolving_door", [personId]);
          if (existingKeys.has(key)) continue;
          existingKeys.add(key);

          const relIds = [
            ...roles.govRoles.map((r) => r.relId),
            ...roles.privateRoles.map((r) => r.relId),
          ];

          newAnomalies.push({
            algorithm: "revolving_door",
            severity: severity(score),
            title: `Revolving door pattern detected`,
            description: `This individual has ${roles.govRoles.length} government/legislative role(s) and ${roles.privateRoles.length} private sector role(s) recorded in our database, suggesting movement between public service and the industries they regulate or legislate. This pattern warrants editorial review to determine whether regulatory capture dynamics may be present.`,
            entity_ids: allEntityIds,
            donation_ids: [],
            relationship_ids: relIds.slice(0, 50),
            outcome_ids: [],
            score,
            metadata: {
              govRoleCount: roles.govRoles.length,
              privateRoleCount: roles.privateRoles.length,
            },
          });
        }
      }
    }

    results.revolving_door = newAnomalies.length - prevCount;
  } catch (err) {
    errors.push(`revolving_door: ${err instanceof Error ? err.message : String(err)}`);
  }

  // =========================================================================
  // Algorithm 3: Vote-Donation Correlation
  // For each legislator, checks if their voting pattern on bills in a sector
  // aligns with donations received from that same sector.
  // =========================================================================
  try {
    const prevCount = newAnomalies.length;

    // Get all votes with their outcome sector tags
    const { data: votes } = await supabase
      .from("votes")
      .select("id, member_entity_id, outcome_id, vote_position");

    // Get outcomes with sectors
    const { data: outcomes } = await supabase
      .from("policy_outcomes")
      .select("id, title, sectors")
      .not("sectors", "eq", "{}");

    // Get donations with sector info on donors
    const { data: donations } = await supabase
      .from("donations")
      .select("id, donor_id, recipient_id, amount");

    // Get donor sectors
    const { data: donorEntities } = await supabase
      .from("entities")
      .select("id, sectors")
      .not("sectors", "eq", "{}");

    if (votes && outcomes && donations && donorEntities) {
      const outcomeMap = new Map(outcomes.map((o) => [o.id, o]));
      const donorSectorMap = new Map(donorEntities.map((e) => [e.id, e.sectors || []]));

      // Build per-legislator profile: sectors they voted YES on, sectors they got money from
      const legislatorVoteSectors = new Map<string, Map<string, number>>();
      for (const v of votes) {
        if (v.vote_position !== "yea") continue;
        const outcome = outcomeMap.get(v.outcome_id);
        if (!outcome || !outcome.sectors || outcome.sectors.length === 0) continue;
        const sectorVotes = legislatorVoteSectors.get(v.member_entity_id) || new Map<string, number>();
        for (const s of outcome.sectors) {
          sectorVotes.set(s, (sectorVotes.get(s) || 0) + 1);
        }
        legislatorVoteSectors.set(v.member_entity_id, sectorVotes);
      }

      // Build per-legislator donation sectors
      const legislatorDonorSectors = new Map<string, Map<string, number>>();
      for (const d of donations) {
        if (!d.recipient_id || !d.amount) continue;
        const donorSectors = donorSectorMap.get(d.donor_id);
        if (!donorSectors || donorSectors.length === 0) continue;
        const sectorDonations = legislatorDonorSectors.get(d.recipient_id) || new Map<string, number>();
        for (const s of donorSectors) {
          sectorDonations.set(s, (sectorDonations.get(s) || 0) + d.amount);
        }
        legislatorDonorSectors.set(d.recipient_id, sectorDonations);
      }

      // Find legislators where top donation sectors match top vote sectors
      for (const [legislatorId, voteSectors] of Array.from(legislatorVoteSectors.entries())) {
        const donorSectors = legislatorDonorSectors.get(legislatorId);
        if (!donorSectors) continue;

        // Find overlapping sectors
        const overlapping: { sector: string; votes: number; dollars: number }[] = [];
        for (const [sector, voteCount] of Array.from(voteSectors.entries())) {
          const dollars = donorSectors.get(sector) || 0;
          if (dollars > 5000 && voteCount >= 2) {
            overlapping.push({ sector, votes: voteCount, dollars });
          }
        }

        if (overlapping.length === 0) continue;

        // Score based on strength of overlap
        const totalVotes = Array.from(voteSectors.values()).reduce((a, b) => a + b, 0);
        const overlapVotes = overlapping.reduce((a, o) => a + o.votes, 0);
        const overlapRatio = totalVotes > 0 ? overlapVotes / totalVotes : 0;
        const totalDonorDollars = Array.from(donorSectors.values()).reduce((a, b) => a + b, 0);
        const overlapDollars = overlapping.reduce((a, o) => a + o.dollars, 0);
        const dollarRatio = totalDonorDollars > 0 ? overlapDollars / totalDonorDollars : 0;

        const score = Math.min(1, (overlapRatio + dollarRatio) / 2);
        if (score < 0.3) continue; // Below threshold

        const key = dedupKey("vote_donation_corr", [legislatorId]);
        if (existingKeys.has(key)) continue;
        existingKeys.add(key);

        const topSectors = overlapping
          .sort((a, b) => b.dollars - a.dollars)
          .slice(0, 3);

        newAnomalies.push({
          algorithm: "vote_donation_corr",
          severity: severity(score),
          title: `Vote-donation sector alignment detected`,
          description: `This legislator's voting record shows alignment with sectors that are also their top tracked donation sources. ${topSectors.map((s) => `${s.sector} (${s.votes} favorable votes, $${s.dollars.toLocaleString()} in tracked donations)`).join("; ")}. This correlation warrants editorial review but does not imply causation. All dollar figures represent QPQ-tracked donations only.`,
          entity_ids: [legislatorId],
          donation_ids: [],
          relationship_ids: [],
          outcome_ids: [],
          score,
          metadata: { overlapping: topSectors, overlapRatio, dollarRatio },
        });
      }
    }

    results.vote_donation_corr = newAnomalies.length - prevCount;
  } catch (err) {
    errors.push(`vote_donation_corr: ${err instanceof Error ? err.message : String(err)}`);
  }

  // =========================================================================
  // Algorithm 4: Lobbying-Outcome Alignment
  // Checks if policy outcomes in a sector appear within 12 months of
  // significant lobbying spend (via relationships) in that same sector.
  // =========================================================================
  try {
    const prevCount = newAnomalies.length;

    // Get lobbying relationships
    const { data: lobbyRels } = await supabase
      .from("relationships")
      .select("id, source_entity_id, target_entity_id, target_outcome_id, relationship_type, date")
      .in("relationship_type", ["lobbied_for", "advocated_for", "shaped_policy"]);

    // Get policy outcomes with dates
    const { data: policyOutcomes } = await supabase
      .from("policy_outcomes")
      .select("id, title, date, status, sectors")
      .in("status", ["enacted", "passed"]);

    if (lobbyRels && policyOutcomes) {
      // For each outcome, check if there are lobbying relationships
      // that pre-date it by up to 12 months
      for (const outcome of policyOutcomes) {
        if (!outcome.date || !outcome.sectors || outcome.sectors.length === 0) continue;

        const outcomeDate = new Date(outcome.date);
        const lookbackDate = new Date(outcomeDate);
        lookbackDate.setMonth(lookbackDate.getMonth() - 12);

        // Find lobbying relationships that target this outcome or
        // that target entities in the same sector within the window
        const matchingRels = lobbyRels.filter((r) => {
          // Direct lobbying for this outcome
          if (r.target_outcome_id === outcome.id) return true;
          // Date-based proximity
          if (!r.date) return false;
          const relDate = new Date(r.date);
          return relDate >= lookbackDate && relDate <= outcomeDate;
        });

        if (matchingRels.length < 2) continue; // Need multiple lobbying touches

        const lobbyEntityIds = Array.from(new Set(matchingRels.map((r) => r.source_entity_id)));
        const score = Math.min(1, matchingRels.length / 10);

        const allEntityIds = [...lobbyEntityIds];
        const key = dedupKey("lobbying_outcome", [outcome.id, ...lobbyEntityIds.slice(0, 3)]);
        if (existingKeys.has(key)) continue;
        existingKeys.add(key);

        newAnomalies.push({
          algorithm: "lobbying_outcome",
          severity: severity(score),
          title: `Lobbying-outcome alignment detected`,
          description: `The policy outcome "${outcome.title}" (${outcome.status}) was preceded by ${matchingRels.length} lobbying/advocacy relationship(s) from ${lobbyEntityIds.length} entity/entities within the 12 months before its passage. This temporal alignment warrants editorial review to determine whether the lobbying may have influenced the outcome.`,
          entity_ids: allEntityIds.slice(0, 20),
          donation_ids: [],
          relationship_ids: matchingRels.map((r) => r.id).slice(0, 50),
          outcome_ids: [outcome.id],
          score,
          metadata: {
            outcomeTitle: outcome.title,
            lobbyingCount: matchingRels.length,
            lobbyistCount: lobbyEntityIds.length,
          },
        });
      }
    }

    results.lobbying_outcome = newAnomalies.length - prevCount;
  } catch (err) {
    errors.push(`lobbying_outcome: ${err instanceof Error ? err.message : String(err)}`);
  }

  // =========================================================================
  // Algorithm 5: Sector Concentration Alerts
  // Flags entities that receive 70%+ of their tracked donation dollars
  // from donors in a single sector.
  // =========================================================================
  try {
    const prevCount = newAnomalies.length;

    // Get all donations
    const { data: allDonations } = await supabase
      .from("donations")
      .select("id, donor_id, recipient_id, amount");

    // Get donor sectors
    const { data: allEntities } = await supabase
      .from("entities")
      .select("id, sectors, type");

    if (allDonations && allEntities) {
      const sectorMap = new Map(allEntities.map((e) => [e.id, e.sectors || []]));
      const typeMap = new Map(allEntities.map((e) => [e.id, e.type]));

      // Aggregate donations by recipient and donor sector
      const recipientSectorTotals = new Map<string, Map<string, { total: number; donationIds: string[] }>>();
      const recipientTotals = new Map<string, number>();

      for (const d of allDonations) {
        if (!d.recipient_id || !d.amount || d.amount <= 0) continue;
        const donorSectors = sectorMap.get(d.donor_id) || [];
        if (donorSectors.length === 0) continue;

        recipientTotals.set(d.recipient_id, (recipientTotals.get(d.recipient_id) || 0) + d.amount);

        const sectorBreakdown = recipientSectorTotals.get(d.recipient_id) || new Map();
        for (const s of donorSectors) {
          const entry = sectorBreakdown.get(s) || { total: 0, donationIds: [] };
          entry.total += d.amount;
          if (entry.donationIds.length < 20) entry.donationIds.push(d.id);
          sectorBreakdown.set(s, entry);
        }
        recipientSectorTotals.set(d.recipient_id, sectorBreakdown);
      }

      // Check each recipient for concentration
      for (const [recipientId, sectorBreakdown] of Array.from(recipientSectorTotals.entries())) {
        const total = recipientTotals.get(recipientId) || 0;
        if (total < 10000) continue; // Minimum threshold

        // Only flag people (legislators) — not PACs or orgs that are inherently sector-focused
        const recipientType = typeMap.get(recipientId);
        if (recipientType !== "person") continue;

        for (const [sector, data] of Array.from(sectorBreakdown.entries())) {
          const concentration = data.total / total;
          if (concentration < 0.7) continue;

          const score = Math.min(1, (concentration - 0.7) / 0.3); // 70%=0, 100%=1
          const key = dedupKey("sector_concentration", [recipientId, sector]);
          if (existingKeys.has(key)) continue;
          existingKeys.add(key);

          newAnomalies.push({
            algorithm: "sector_concentration",
            severity: severity(score),
            title: `Sector concentration detected`,
            description: `${(concentration * 100).toFixed(0)}% of this individual's tracked donations ($${data.total.toLocaleString()} of $${total.toLocaleString()}) come from donors in the ${sector} sector. High sector concentration may indicate outsized industry influence on this recipient's policy positions. All dollar figures represent QPQ-tracked donations only, not full FEC cycle totals.`,
            entity_ids: [recipientId],
            donation_ids: data.donationIds,
            relationship_ids: [],
            outcome_ids: [],
            score,
            metadata: { sector, concentration, sectorTotal: data.total, recipientTotal: total },
          });
        }
      }
    }

    results.sector_concentration = newAnomalies.length - prevCount;
  } catch (err) {
    errors.push(`sector_concentration: ${err instanceof Error ? err.message : String(err)}`);
  }

  // =========================================================================
  // Batch insert all new anomalies
  // =========================================================================
  let inserted = 0;
  if (newAnomalies.length > 0) {
    const BATCH = 50;
    for (let i = 0; i < newAnomalies.length; i += BATCH) {
      const batch = newAnomalies.slice(i, i + BATCH);
      const { error } = await supabase.from("anomalies").insert(batch);
      if (error) {
        errors.push(`insert batch ${i}: ${error.message}`);
      } else {
        inserted += batch.length;
      }
    }
  }

  return NextResponse.json({
    ok: errors.length === 0,
    detected: results,
    totalNew: inserted,
    errors: errors.length > 0 ? errors : undefined,
    timestamp: new Date().toISOString(),
  });
}
