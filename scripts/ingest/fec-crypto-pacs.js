// scripts/ingest/fec-crypto-pacs.js
// Pulls top contributions to and independent expenditures from the three
// crypto-aligned super PACs (Fairshake, Defend American Jobs, Protect Progress)
// using the openFEC API at api.open.fec.gov.
//
// Run this from the qpq-tracker folder.
//
//   node scripts/ingest/fec-crypto-pacs.js
//
// FEC rate limit, 1,000 requests per hour with an api.data.gov key.
// This script paces itself at ~1 request per 500ms to stay well under that.

const {
  supabase, sleep, requireEnv,
  upsertEntity, findEntityIdByKey, upsertSource, upsertRelationship,
  refreshHomepageStatsCache, nonContributionReason,
  classifyContributor, contributorKey, contributorDisplayName, isConduitAggregateLine,
  conduitCommitteeId, conduitFallsBackToCommittee,
} = require("./_lib");

const FEC_BASE = "https://api.open.fec.gov/v1";
const FEC_KEY = requireEnv("OPENFEC_API_KEY");

const TARGET_PACS = [
  { name: "FAIRSHAKE", internal_key: "pac_fairshake" },
  { name: "DEFEND AMERICAN JOBS", internal_key: "pac_defend_american_jobs" },
  { name: "PROTECT PROGRESS", internal_key: "pac_protect_progress" },
];

async function fec(path, params = {}) {
  const url = new URL(`${FEC_BASE}${path}`);
  url.searchParams.set("api_key", FEC_KEY);
  for (const [k, v] of Object.entries(params)) {
    if (Array.isArray(v)) v.forEach((x) => url.searchParams.append(k, x));
    else if (v != null) url.searchParams.set(k, String(v));
  }
  const r = await fetch(url);
  if (!r.ok) {
    const body = await r.text().catch(() => "");
    throw new Error(`FEC ${r.status} ${r.statusText} for ${path}: ${body.slice(0, 200)}`);
  }
  await sleep(500);
  return r.json();
}

async function findCommitteeId(name) {
  const data = await fec("/committees/", { q: name, sort: "-receipts" });
  // Accept the first result whose name starts with the search term (case-insensitive).
  const match = (data.results || []).find((c) =>
    (c.name || "").toUpperCase().startsWith(name.toUpperCase())
  );
  return match?.committee_id ?? null;
}

async function topContributors(committeeId, cycle, minAmount, maxPages = 5) {
  const all = [];
  let last_index, last_contribution_receipt_amount;
  for (let page = 0; page < maxPages; page++) {
    const params = {
      committee_id: committeeId,
      sort: "-contribution_receipt_amount",
      per_page: 100,
      min_amount: minAmount,
      two_year_transaction_period: cycle,
    };
    if (last_index) {
      params.last_index = last_index;
      params.last_contribution_receipt_amount = last_contribution_receipt_amount;
    }
    const data = await fec("/schedules/schedule_a/", params);
    const results = data.results || [];
    all.push(...results);
    if (results.length < 100) break;
    const lastRow = results[results.length - 1];
    last_index = lastRow.transaction_id;
    last_contribution_receipt_amount = lastRow.contribution_receipt_amount;
  }
  return all;
}

async function independentExpenditures(committeeId, cycle, maxPages = 5) {
  const all = [];
  for (let page = 1; page <= maxPages; page++) {
    const data = await fec("/schedules/schedule_e/", {
      committee_id: committeeId,
      cycle,
      per_page: 100,
      page,
      sort: "-expenditure_amount",
    });
    const results = data.results || [];
    all.push(...results);
    if (results.length < 100) break;
  }
  return all;
}


(async () => {
  // 2026-12-05. This is the first, hand-run copy of the loader. It reads the
  // 2024 cycle only and has none of the rules that keep refunds, interest,
  // asset sales, restated lines and a firm's own line beside its partners'
  // lines out of the gifts. The scheduled loader is
  // src/lib/ingest/fec-crypto-pacs.ts and the full loader is
  // scripts/ingest/fec-pac-inflows.js; use one of those. The copy is kept for
  // reference and runs only when asked for by name.
  if (!process.argv.includes("--run-legacy-copy")) {
    console.error("fec-crypto-pacs.js is the old copy of this loader and is not run by default.");
    console.error("Use scripts/ingest/fec-pac-inflows.js --committee <id> --cycle <year>, or the weekly route.");
    process.exit(1);
  }
  console.log("FEC ingest starting ...");
  const cycle = 2024;

  for (const pac of TARGET_PACS) {
    console.log(`\nLooking up FEC committee for ${pac.name} ...`);
    const committeeId = await findCommitteeId(pac.name);
    if (!committeeId) {
      console.warn(`  not found, skipping`);
      continue;
    }
    console.log(`  committee_id = ${committeeId}`);

    // Update the existing PAC entity with its FEC ID.
    const pacEntityId = await findEntityIdByKey(pac.internal_key);
    if (pacEntityId) {
      await supabase
        .from("entities")
        .update({ external_ids: { internal_key: pac.internal_key, fec_committee_id: committeeId } })
        .eq("id", pacEntityId);
    }

    // 1, top contributors.
    console.log(`  pulling contributions over $1,000 in cycle ${cycle} ...`);
    const contribs = await topContributors(committeeId, cycle, 1000, 5);
    console.log(`  got ${contribs.length} contributions`);

    for (const c of contribs) {
      // Memo duplicates and asset-liquidation rows are not gifts (see _lib.js).
      // Checked before upsertEntity so no exchange gets minted as a donor.
      if (nonContributionReason(c)) continue;

      // On a conduit aggregate line the FEC names the ORIGINAL INDIVIDUAL and
      // contributor_id is the conduit; the gift is the individual's. See _lib.js.
      const conduit = isConduitAggregateLine(c);
      const donorName = contributorDisplayName(c);
      if (!donorName || !pacEntityId) continue;
      const donorKey = contributorKey(c);
      const donorId = await upsertEntity({
        name: donorName,
        preserveName: conduitFallsBackToCommittee(c),
        type: classifyContributor(c),
        description: c.contributor_employer
          ? `Employer at time of contribution, ${c.contributor_employer}`
          : null,
        internal_key: donorKey,
        metadata: {
          city: c.contributor_city,
          state: c.contributor_state,
          zip: c.contributor_zip,
          employer: c.contributor_employer,
          occupation: conduit ? null : c.contributor_occupation,
        },
      });

      // Cite the FEC filing.
      const sourceUrl = c.pdf_url
        || `https://www.fec.gov/data/receipts/?committee_id=${committeeId}&two_year_transaction_period=${cycle}`;
      const sourceId = await upsertSource({
        title: `FEC contribution to ${pac.name}, ${donorName}`,
        url: `${sourceUrl}#${c.transaction_id || ""}`,
        publication: "Federal Election Commission",
        date: c.contribution_receipt_date?.slice(0, 10) ?? null,
        type: "filing",
      });

      // Insert the donation row.
      const { data: existingDonation } = await supabase
        .from("donations").select("id")
        .eq("donor_id", donorId)
        .eq("recipient_id", pacEntityId)
        .eq("date", c.contribution_receipt_date?.slice(0, 10) ?? null)
        .eq("amount", c.contribution_receipt_amount)
        .maybeSingle();
      let donationId = existingDonation?.id;
      if (!donationId) {
        const { data: insD, error: insErr } = await supabase
          .from("donations").insert({
            donor_id: donorId,
            recipient_id: pacEntityId,
            amount: c.contribution_receipt_amount,
            date: c.contribution_receipt_date?.slice(0, 10),
            cycle,
            type: c.entity_type === "IND" ? "individual" : "pac",
            source_url: sourceUrl,
            metadata: { fec_transaction_id: c.transaction_id, fec_image_number: c.image_number },
          }).select("id").single();
        if (insErr) { console.warn("  donation insert failed:", insErr.message); continue; }
        donationId = insD.id;
      }
      // Link source.
      await supabase.from("entity_source_links")
        .insert({ donation_id: donationId, source_id: sourceId })
        .select("id");
    }

    // 2, independent expenditures, who the PAC supported or opposed.
    console.log(`  pulling independent expenditures ...`);
    const ies = await independentExpenditures(committeeId, cycle, 2);
    console.log(`  got ${ies.length} independent expenditures`);
    // Aggregate by candidate to avoid one row per ad buy.
    const byCandidate = new Map();
    for (const ie of ies) {
      if (!ie.candidate_name) continue;
      const key = `${ie.candidate_id || ie.candidate_name}|${ie.support_oppose_indicator}`;
      const cur = byCandidate.get(key) || {
        candidate_id: ie.candidate_id,
        candidate_name: ie.candidate_name,
        candidate_office: ie.candidate_office,
        candidate_state: ie.candidate_office_state,
        support_oppose: ie.support_oppose_indicator,
        total: 0, count: 0,
      };
      cur.total += Number(ie.expenditure_amount || 0);
      cur.count += 1;
      byCandidate.set(key, cur);
    }
    for (const agg of byCandidate.values()) {
      const candidateKey = agg.candidate_id
        ? `fec_candidate:${agg.candidate_id}`
        : `fec_candidate:${agg.candidate_name.toUpperCase().replace(/\s+/g, "_")}`;
      const candidateId = await upsertEntity({
        name: agg.candidate_name,
        type: "person",
        description: `Federal candidate, office ${agg.candidate_office || "?"}, state ${agg.candidate_state || "?"}`,
        internal_key: candidateKey,
        metadata: { fec_candidate_id: agg.candidate_id, office: agg.candidate_office },
      });
      await upsertRelationship({
        source_entity_id: pacEntityId,
        target_entity_id: candidateId,
        relationship_type: agg.support_oppose === "S" ? "advocated_for" : "opposed",
        description: `Independent expenditures totaling ${agg.total.toLocaleString("en-US", { style: "currency", currency: "USD" })} across ${agg.count} filings`,
        source_url: `https://www.fec.gov/data/independent-expenditures/?committee_id=${committeeId}`,
      });
    }
  }

  console.log("\nFEC ingest complete.");

  await refreshHomepageStatsCache();
})().catch((err) => { console.error(err); process.exit(1); });
