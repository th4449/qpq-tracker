#!/usr/bin/env node

// scripts/audit/post-ingest-verification.js
//
// Generates a "before today vs after today" Word doc. Compares the
// PAC reconciliation state captured by the most recent run of
// fec-reconciliation.js (cached in entity.metadata.fec_divergence_pct
// and metadata.fec_cycle_totals) against the live donations totals
// computed right now. Also compares an edge-density snapshot taken
// at the start of this session against current edge density.
//
// Run order in a typical session:
//   1. node scripts/audit/fec-reconciliation.js                    # bake the baseline
//   2. node scripts/ingest/priority-inflows.js --top 25            # ingest
//   3. node scripts/audit/post-ingest-verification.js              # this script — diff & doc
//   4. (optional) node scripts/audit/fec-reconciliation.js         # re-bake for next cycle
//
// The output Word doc obeys the project's writing rules: size 12 font
// throughout (including the title), all black text except hyperlinks,
// no bold, no colons in body sentences.
//
// Usage:
//   node scripts/audit/post-ingest-verification.js
//   node scripts/audit/post-ingest-verification.js --out docs/reports/custom.docx

const fs = require("fs");
const path = require("path");
const { supabase, fetchAllByKeyset } = require("../ingest/_lib");

const {
  Document, Packer, Paragraph, TextRun, ExternalHyperlink,
  PageOrientation, Table, TableRow, TableCell,
  WidthType, BorderStyle,
} = require("docx");

const FONT = "Arial";
const SIZE = 24; // 12pt in half-points
const BLACK = "000000";

const args = process.argv.slice(2);
const argVal = (flag) => {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : null;
};
const OUT_PATH = argVal("--out") ||
  path.resolve(__dirname, "..", "..", "docs", "reports", "QPQ-Post-Ingest-Verification.docx");


// ---------------------------------------------------------------------------
// Session-start baselines for entity-type edge density. These were
// snapshotted at the beginning of the priority-inflows / outflows ingest
// session, so the diff measures the impact of THIS push specifically.
// If the snapshot needs to be re-baselined, just rerun the by-type
// query in supabase and update this constant.
// ---------------------------------------------------------------------------
const SESSION_BASELINE_BY_TYPE = {
  organization: { n: 7937, median: 1, pct_under_2: 53.0, mean: 4.6 },
  person: { n: 1774, median: 1, pct_under_2: 53.2, mean: 10.7 },
  pac: { n: 1826, median: 2, pct_under_2: 44.6, mean: 8.0 },
  legislative_body: { n: 246, median: 10, pct_under_2: 4.1, mean: 15.4 },
  government_body: { n: 222, median: 8, pct_under_2: 18.9, mean: 121.0 },
  think_tank: { n: 23, median: 10, pct_under_2: 17.4, mean: 11.0 },
  industry: { n: 12, median: 14, pct_under_2: 0.0, mean: 12.3 },
};


// ---------------------------------------------------------------------------
// PAC-level baselines. Pulled from the reconciliation cache stored on
// each entity. Each PAC row's metadata.fec_cycle_totals (receipts and
// disbursements) captures what FEC reported at the time of the
// reconciliation run. metadata.fec_divergence_pct.inflow captured the
// QPQ-tracked-vs-FEC-reported gap AT THAT TIME. Current divergence is
// recomputed from the live donations table.
// ---------------------------------------------------------------------------
async function loadPacComparisons() {
  // Paginate because PostgREST caps SELECT at 1000 rows even when
  // .limit(2000) is requested. By keyset, not .range(): offset pagination
  // makes page cost grow with depth until the scan hits the statement
  // timeout, and the old loop then reported an audit built on however many
  // rows it had managed to read.
  const pacs = await fetchAllByKeyset(
    (sb) => sb.from("entities")
      .select("id, name, external_ids, metadata")
      .eq("type", "pac")
      .not("metadata->fec_cycle_totals->receipts", "is", null),
    { label: "PACs with FEC cycle totals" },
  );
  const out = [];
  for (const e of pacs) {
    const fec_id = e.external_ids?.fec_committee_id || null;
    const fec_receipts = Number(e.metadata?.fec_cycle_totals?.receipts ?? 0);
    const fec_disbursements = Number(e.metadata?.fec_cycle_totals?.disbursements ?? 0);
    const baseline_inflow_div = Number(e.metadata?.fec_divergence_pct?.inflow ?? 0);
    const baseline_outflow_div = Number(e.metadata?.fec_divergence_pct?.outflow ?? 0);

    const { count: in_count } = await supabase
      .from("donations").select("amount", { count: "exact", head: false })
      .eq("recipient_id", e.id);
    const { data: in_rows } = await supabase
      .from("donations").select("amount").eq("recipient_id", e.id);
    const tracked_inflow = (in_rows || []).reduce((s, r) => s + Number(r.amount || 0), 0);

    const { data: out_rows } = await supabase
      .from("donations").select("amount").eq("donor_id", e.id);
    const tracked_outflow = (out_rows || []).reduce((s, r) => s + Number(r.amount || 0), 0);

    const current_inflow_div = fec_receipts > 0
      ? Math.abs(tracked_inflow - fec_receipts) / fec_receipts * 100
      : null;
    const current_outflow_div = fec_disbursements > 0
      ? Math.abs(tracked_outflow - fec_disbursements) / fec_disbursements * 100
      : null;

    out.push({
      id: e.id, name: e.name, fec_id,
      fec_receipts, fec_disbursements,
      baseline_inflow_div, baseline_outflow_div,
      tracked_inflow, tracked_outflow,
      current_inflow_div, current_outflow_div,
      in_count: in_count || 0,
    });
  }
  return out;
}


// ---------------------------------------------------------------------------
// Current edge-density distribution by type.
//
// The naive entity-by-entity loop with two count subqueries per row was
// hitting PostgREST's default 1,000-row cap on the initial entity SELECT
// (silent truncation, not an error) and producing wildly wrong populations
// in the rendered table. So the entity load and the edge-count joins are
// paginated in batches of 1,000, which is also faster than the per-entity
// approach because it eliminates the N+1 join.
//
// That pagination was originally written with `.range()`, which reintroduced
// the same failure one layer down: offset pagination re-walks every preceding
// row, so at 532k entities and 1.5M donations the deep pages hit the
// statement timeout, and the loop reported an audit from a partial read.
// Both scans now go through fetchAllByKeyset, which pages by id and aborts
// rather than returning short.
// ---------------------------------------------------------------------------
async function loadCurrentEdgeDensity() {
  // Step 1: read the entity table to get every (id, type) pair. 532k rows,
  // so this is the scan that offset pagination punished hardest.
  const PAGE = 1000;
  const ents = await fetchAllByKeyset(
    (sb) => sb.from("entities").select("id, type"),
    { label: "entities", pageSize: PAGE },
  );

  // Step 2: build edge counts via paginated joins on the donations and
  // relationships tables. Aggregate per entity_id locally.
  const edgeCount = new Map();
  for (const e of ents) edgeCount.set(e.id, 0);

  // `id` is selected purely so the scan can be keyset-paginated; the tally
  // itself only reads the entity-reference columns. donations is 1.5M rows —
  // by far the deepest scan here, and the one an offset walk cannot finish.
  const tally = async (table, columns) => {
    await fetchAllByKeyset(
      (sb) => sb.from(table).select(["id", ...columns].join(",")),
      {
        label: `${table} edge counts`,
        pageSize: PAGE,
        onPage: (rows) => {
          for (const row of rows) {
            for (const col of columns) {
              const id = row[col];
              if (id && edgeCount.has(id)) edgeCount.set(id, edgeCount.get(id) + 1);
            }
          }
        },
      },
    );
  };

  await tally("donations", ["donor_id", "recipient_id"]);
  await tally("relationships", ["source_entity_id", "target_entity_id"]);
  await tally("lobbying_filings", ["client_entity_id", "registrant_entity_id"]);
  await tally("votes", ["member_entity_id"]);

  // Step 3: aggregate per type
  const out = {};
  for (const e of ents) {
    if (!out[e.type]) out[e.type] = { count: 0, edges: [] };
    out[e.type].count++;
    out[e.type].edges.push(edgeCount.get(e.id) || 0);
  }
  const result = {};
  for (const [type, agg] of Object.entries(out)) {
    const sorted = [...agg.edges].sort((a, b) => a - b);
    const median = sorted.length ? sorted[Math.floor(sorted.length / 2)] : 0;
    const mean = agg.edges.length ? agg.edges.reduce((s, n) => s + n, 0) / agg.edges.length : 0;
    const under2 = agg.edges.filter((e) => e < 2).length;
    result[type] = {
      n: agg.count,
      median,
      mean: Math.round(mean * 10) / 10,
      pct_under_2: agg.count ? Math.round(1000 * under2 / agg.count) / 10 : 0,
    };
  }
  return result;
}

// Old per-entity stub kept here only to preserve git history; nothing calls it.
async function _loadCurrentEdgeDensity_legacy() {
  const { data: ents } = await supabase
    .from("entities").select("id, type").limit(20000);
  const out = {};
  for (const e of ents || []) {
    const { count: dCount } = await supabase
      .from("donations").select("id", { count: "exact", head: true })
      .or(`donor_id.eq.${e.id},recipient_id.eq.${e.id}`);
    const { count: rCount } = await supabase
      .from("relationships").select("id", { count: "exact", head: true })
      .or(`source_entity_id.eq.${e.id},target_entity_id.eq.${e.id}`);
    const edges = (dCount || 0) + (rCount || 0);
    if (!out[e.type]) out[e.type] = { count: 0, edges: [] };
    out[e.type].count++;
    out[e.type].edges.push(edges);
  }
  const result = {};
  for (const [type, agg] of Object.entries(out)) {
    const sorted = [...agg.edges].sort((a, b) => a - b);
    const median = sorted.length ? sorted[Math.floor(sorted.length / 2)] : 0;
    const mean = agg.edges.length ? agg.edges.reduce((s, n) => s + n, 0) / agg.edges.length : 0;
    const under2 = agg.edges.filter((e) => e < 2).length;
    result[type] = {
      n: agg.count,
      median,
      mean: Math.round(mean * 10) / 10,
      pct_under_2: agg.count ? Math.round(1000 * under2 / agg.count) / 10 : 0,
    };
  }
  return result;
}


// ---------------------------------------------------------------------------
// docx-js helpers
// ---------------------------------------------------------------------------
const t = (text) => new TextRun({ text, font: FONT, size: SIZE, color: BLACK });
const link = (text, url) => new ExternalHyperlink({
  link: url,
  children: [new TextRun({ text, font: FONT, size: SIZE, style: "Hyperlink" })],
});
const p = (children, before = 120) => new Paragraph({
  children: Array.isArray(children) ? children : [children],
  spacing: { before, after: 120 },
});
const h = (text) => new Paragraph({
  children: [t(text)],
  spacing: { before: 360, after: 180 },
});
const border = { style: BorderStyle.SINGLE, size: 4, color: "888888" };
const borders = { top: border, bottom: border, left: border, right: border };
const cell = (text, w) => new TableCell({
  borders,
  width: { size: w, type: WidthType.DXA },
  margins: { top: 80, bottom: 80, left: 120, right: 120 },
  children: [new Paragraph({ children: [t(text)] })],
});


function fmtUsd(n) {
  if (n == null || isNaN(n)) return "—";
  return new Intl.NumberFormat("en-US", {
    style: "currency", currency: "USD", maximumFractionDigits: 0,
  }).format(n);
}
function fmtPct(n) {
  if (n == null || isNaN(n)) return "—";
  return `${n.toFixed(1)}%`;
}


// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main() {
  console.log("=== Post-ingest verification ===");
  console.log("  Loading PAC comparisons (this can take a minute) ...");
  const pacs = await loadPacComparisons();
  console.log(`  ${pacs.length} PACs compared`);

  console.log("  Loading current edge density ...");
  const current = await loadCurrentEdgeDensity();
  const baseline = SESSION_BASELINE_BY_TYPE;

  // Compute aggregate before/after numbers
  const totalFecInflow = pacs.reduce((s, p) => s + p.fec_receipts, 0);
  const baselineTrackedInflow = pacs.reduce(
    (s, p) => s + (p.fec_receipts * (100 - p.baseline_inflow_div) / 100), 0,
  );
  const currentTrackedInflow = pacs.reduce((s, p) => s + p.tracked_inflow, 0);
  const inflowClosed = currentTrackedInflow - baselineTrackedInflow;

  const totalFecOutflow = pacs.reduce((s, p) => s + p.fec_disbursements, 0);
  const baselineTrackedOutflow = pacs.reduce(
    (s, p) => s + (p.fec_disbursements * (100 - p.baseline_outflow_div) / 100), 0,
  );
  const currentTrackedOutflow = pacs.reduce((s, p) => s + p.tracked_outflow, 0);
  const outflowClosed = currentTrackedOutflow - baselineTrackedOutflow;

  // Verified count flips
  const baselineVerified = pacs.filter(
    (p) => p.baseline_inflow_div < 10 && p.baseline_outflow_div < 10
  ).length;
  const currentVerified = pacs.filter(
    (p) =>
      p.current_inflow_div != null && p.current_outflow_div != null &&
      p.current_inflow_div < 10 && p.current_outflow_div < 10
  ).length;

  // Worst remaining offenders
  const worstInflow = [...pacs]
    .filter((p) => p.current_inflow_div != null && p.current_inflow_div > 50)
    .sort((a, b) => (b.fec_receipts * b.current_inflow_div) -
                    (a.fec_receipts * a.current_inflow_div))
    .slice(0, 15);
  const worstOutflow = [...pacs]
    .filter((p) => p.current_outflow_div != null && p.current_outflow_div > 50)
    .sort((a, b) => (b.fec_disbursements * b.current_outflow_div) -
                    (a.fec_disbursements * a.current_outflow_div))
    .slice(0, 15);

  // Build the doc
  const today = new Date().toISOString().slice(0, 10);
  const sections = [
    p([t(`QPQ Tracker — Post-ingest verification (${today})`)], 0),
    p([t("Compares the PAC reconciliation baseline (cached on each entity row by the most recent reconciliation run) against the live donations totals. Edge density compares the session start snapshot against current state.")]),

    h("Headline numbers"),
    p([t(`PACs covered, ${pacs.length}. Aggregate FEC cycle receipts across this set, ${fmtUsd(totalFecInflow)}. QPQ-tracked inflow at session start, ${fmtUsd(baselineTrackedInflow)}. QPQ-tracked inflow now, ${fmtUsd(currentTrackedInflow)}. New inflow money landed this session, ${fmtUsd(inflowClosed)}.`)]),
    p([t(`Aggregate FEC cycle disbursements, ${fmtUsd(totalFecOutflow)}. Tracked outflow at session start, ${fmtUsd(baselineTrackedOutflow)}. Tracked outflow now, ${fmtUsd(currentTrackedOutflow)}. New outflow money landed this session, ${fmtUsd(outflowClosed)}.`)]),
    p([t(`PACs flipped from divergent to verified, ${currentVerified - baselineVerified}. Verified count is now ${currentVerified} of ${pacs.length}.`)]),

    h("Entity-type edge density before and after"),
    new Table({
      width: { size: 9360, type: WidthType.DXA },
      columnWidths: [2340, 1755, 1755, 1755, 1755],
      rows: [
        new TableRow({ tableHeader: true, children: [
          cell("Type", 2340), cell("Median before / after", 1755),
          cell("Mean before / after", 1755), cell("Under-2 % before / after", 1755),
          cell("Population", 1755),
        ]}),
        ...Object.entries(current).map(([type, c]) => {
          const b = baseline[type] || { median: "—", mean: "—", pct_under_2: "—" };
          return new TableRow({ children: [
            cell(type, 2340),
            cell(`${b.median} → ${c.median}`, 1755),
            cell(`${b.mean} → ${c.mean}`, 1755),
            cell(`${b.pct_under_2}% → ${c.pct_under_2}%`, 1755),
            cell(`${c.n}`, 1755),
          ]});
        }),
      ],
    }),

    h("Top 15 inflow gaps remaining"),
    new Table({
      width: { size: 9360, type: WidthType.DXA },
      columnWidths: [3240, 2040, 2040, 2040],
      rows: [
        new TableRow({ tableHeader: true, children: [
          cell("PAC", 3240), cell("FEC receipts", 2040),
          cell("Tracked now", 2040), cell("Divergence now", 2040),
        ]}),
        ...worstInflow.map((p) => new TableRow({ children: [
          cell(p.name, 3240),
          cell(fmtUsd(p.fec_receipts), 2040),
          cell(fmtUsd(p.tracked_inflow), 2040),
          cell(fmtPct(p.current_inflow_div), 2040),
        ]})),
      ],
    }),

    h("Top 15 outflow gaps remaining"),
    new Table({
      width: { size: 9360, type: WidthType.DXA },
      columnWidths: [3240, 2040, 2040, 2040],
      rows: [
        new TableRow({ tableHeader: true, children: [
          cell("PAC", 3240), cell("FEC disbursements", 2040),
          cell("Tracked now", 2040), cell("Divergence now", 2040),
        ]}),
        ...worstOutflow.map((p) => new TableRow({ children: [
          cell(p.name, 3240),
          cell(fmtUsd(p.fec_disbursements), 2040),
          cell(fmtUsd(p.tracked_outflow), 2040),
          cell(fmtPct(p.current_outflow_div), 2040),
        ]})),
      ],
    }),

    h("How to refresh this report"),
    p([t("Run scripts/audit/fec-reconciliation.js to bake a new baseline into entity metadata. Then run an ingest. Then run this script again. The script always treats the cached metadata as the before state and the live donations as the after state.")]),

    h("Sources"),
    p([link("scripts/audit/post-ingest-verification.js", "https://github.com/th4449/qpq-tracker/blob/main/scripts/audit/post-ingest-verification.js")]),
    p([link("scripts/audit/fec-reconciliation.js", "https://github.com/th4449/qpq-tracker/blob/main/scripts/audit/fec-reconciliation.js")]),
    p([link("scripts/ingest/priority-inflows.js", "https://github.com/th4449/qpq-tracker/blob/main/scripts/ingest/priority-inflows.js")]),
    p([link("scripts/ingest/fec-pac-outflows.js", "https://github.com/th4449/qpq-tracker/blob/main/scripts/ingest/fec-pac-outflows.js")]),
    p([link("docs/ENGINEERING.md credibility invariants", "https://github.com/th4449/qpq-tracker/blob/main/docs/ENGINEERING.md")]),
  ];

  const doc = new Document({
    styles: { default: { document: { run: { font: FONT, size: SIZE, color: BLACK } } } },
    sections: [{
      properties: {
        page: {
          size: { width: 12240, height: 15840, orientation: PageOrientation.PORTRAIT },
          margin: { top: 1440, right: 1440, bottom: 1440, left: 1440 },
        },
      },
      children: sections,
    }],
  });

  const buf = await Packer.toBuffer(doc);
  fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
  fs.writeFileSync(OUT_PATH, buf);
  console.log(`\nWrote ${OUT_PATH} (${buf.length} bytes)`);
}

main().catch((err) => {
  console.error("Fatal:", err);
  process.exit(1);
});
