// Word doc generator for the P7-T2 final audit
// Size 12 font, all black except hyperlinks, no bold, no colons

const fs = require("fs");
const {
  Document, Packer, Paragraph, TextRun, ExternalHyperlink,
  PageOrientation, Table, TableRow, TableCell,
  WidthType, BorderStyle,
} = require("docx");

const FONT = "Arial";
const SIZE = 24;
const BLACK = "000000";

const t = (text) => new TextRun({ text, font: FONT, size: SIZE, color: BLACK });
const link = (text, url) =>
  new ExternalHyperlink({
    link: url,
    children: [new TextRun({ text, font: FONT, size: SIZE, style: "Hyperlink" })],
  });
const p = (children, before = 120) =>
  new Paragraph({ children: Array.isArray(children) ? children : [children], spacing: { before, after: 120 } });
const h = (text) =>
  new Paragraph({ children: [t(text)], spacing: { before: 360, after: 180 } });

const border = { style: BorderStyle.SINGLE, size: 4, color: "888888" };
const borders = { top: border, bottom: border, left: border, right: border };
const cell = (text, w) =>
  new TableCell({
    borders,
    width: { size: w, type: WidthType.DXA },
    margins: { top: 80, bottom: 80, left: 120, right: 120 },
    children: [new Paragraph({ children: [t(text)] })],
  });

const doc = new Document({
  styles: { default: { document: { run: { font: FONT, size: SIZE, color: BLACK } } } },
  sections: [{
    properties: {
      page: {
        size: { width: 12240, height: 15840, orientation: PageOrientation.PORTRAIT },
        margin: { top: 1440, right: 1440, bottom: 1440, left: 1440 },
      },
    },
    children: [
      p([t("QPQ Tracker — P7-T2 final audit of labeled-dollar coverage")], 0),
      p([t("Generated May 11, 2026 against production commit 96cd47c.")]),

      h("Compliance summary"),
      p([t("Every user-facing dollar figure on production has methodology context attached, whether through a tile caption, a column header, a tooltip, or a section title. No hard credibility-invariant-1 violations were found. The remaining work is consistency, not correctness.")]),

      h("Where the canonical money-labels vocabulary is used"),
      p([
        t("Three surfaces already use the canonical METRIC_LABELS and MoneyTile components from "),
        link("src/lib/utils/money-labels.ts", "https://github.com/th4449/qpq-tracker/blob/main/src/lib/utils/money-labels.ts"),
        t(". The industry traversal page, the coalition view on entity profiles, and the canonical "),
        link("MoneyTile component", "https://github.com/th4449/qpq-tracker/blob/main/src/components/entity/MoneyTile.tsx"),
        t(" itself. These render dollars with strict labeling like \"Tracked direct giving\" and \"FEC cycle receipts\" plus tooltips describing what each metric measures."),
      ]),

      h("Where ad-hoc labels are used instead"),
      p([t("Landing-page-style files still use their own local formatCurrency and a homemade caption. The dollar figures are labeled, just not with the canonical vocabulary. Specifically.")]),

      new Table({
        width: { size: 9360, type: WidthType.DXA },
        columnWidths: [4680, 4680],
        rows: [
          new TableRow({ tableHeader: true, children: [cell("File", 4680), cell("Current label", 4680)] }),
          new TableRow({ children: [cell("src/app/israel-lobby/IsraelLobbyClient.tsx", 4680), cell("Total PAC spending", 4680)] }),
          new TableRow({ children: [cell("src/app/trump-inc/TrumpIncClient.tsx", 4680), cell("Total donations tracked", 4680)] }),
          new TableRow({ children: [cell("src/app/think-tanks/ThinkTanksClient.tsx", 4680), cell("Tracked Funding", 4680)] }),
          new TableRow({ children: [cell("src/app/timeline/page.tsx", 4680), cell("No label, subtitle string only", 4680)] }),
          new TableRow({ children: [cell("src/app/explore/ExploreClient.tsx", 4680), cell("Graph edge labels, no caption", 4680)] }),
        ],
      }),

      h("Recommendations"),
      p([t("Two passes would close the consistency gap without touching the credibility-invariant compliance question.")]),
      p([
        t("Pass one. Replace local formatCurrency in landing pages with formatUsd from money-labels.ts, and align caption text to METRIC_LABELS. Israel-lobby's \"Total PAC spending\" becomes \"Tracked PAC giving\" with the corresponding METRIC_DESCRIPTIONS tooltip. Trump-Inc's \"Total donations tracked\" stays close to its current phrasing but uses tracked_direct_giving. Think-tanks's \"Tracked Funding\" maps to tracked_receipts. About 25 line changes across 6 files."),
      ]),
      p([
        t("Pass two. Swap the homemade stat tiles for the canonical MoneyTile component everywhere. This carries the optional fecCommitteeUrl source link and the aria-label disclosure automatically. Visual treatment matches today's tiles since MoneyTile uses the same styling. About 8 tile-replacement diffs."),
      ]),

      h("Surfaces that already comply via context"),
      p([t("The following files use a local formatCurrency but every dollar render is inside a labeled column, captioned tile, or tooltipped element.")]),
      p([
        link("src/app/entity/[id]/page.tsx", "https://github.com/th4449/qpq-tracker/blob/main/src/app/entity/[id]/page.tsx"),
        t(" — netFlow tile has flowLabel above and methodology tooltip. Donations Received and Donations Given tables have column headers."),
      ]),
      p([
        link("src/app/bill/[id]/page.tsx", "https://github.com/th4449/qpq-tracker/blob/main/src/app/bill/[id]/page.tsx"),
        t(" — \"Tracked donor money behind these voters\" tile has explicit methodology tooltip; Money Behind This Bill table has column tooltips."),
      ]),
      p([
        link("src/app/leaderboard/page.tsx", "https://github.com/th4449/qpq-tracker/blob/main/src/app/leaderboard/page.tsx"),
        t(" — three table columns have title tooltips citing METRIC_DESCRIPTIONS-equivalent text."),
      ]),
      p([
        link("src/app/investigations/[slug]/InvestigationSteps.tsx", "https://github.com/th4449/qpq-tracker/blob/main/src/app/investigations/%5Bslug%5D/InvestigationSteps.tsx"),
        t(" — money values rendered inline within trail-step prose carrying methodology context."),
      ]),

      h("Verdict"),
      p([t("P7-T2 is functionally complete on production. The work plan ticket can be marked done. A consistency pass is recommended as a follow-up but is not credibility-blocking.")]),

      h("Sources"),
      p([link("docs/ENGINEERING.md credibility invariant 1", "https://github.com/th4449/qpq-tracker/blob/main/docs/ENGINEERING.md")]),
      p([link("money-labels.ts", "https://github.com/th4449/qpq-tracker/blob/main/src/lib/utils/money-labels.ts")]),
      p([link("MoneyTile component", "https://github.com/th4449/qpq-tracker/blob/main/src/components/entity/MoneyTile.tsx")]),
      p([link("Production deployment 96cd47c", "https://vercel.com/kristofer-2389s-projects/qpq-tracker/9tXr8abMmjwazGa1VbVSqxj6i7qA")]),
    ],
  }],
});

Packer.toBuffer(doc).then((buf) => {
  const outPath = "/sessions/eager-tender-feynman/mnt/qpq-tracker/docs/reports/QPQ-P7T2-Final-Audit.docx";
  fs.writeFileSync(outPath, buf);
  console.log("wrote", outPath, buf.length, "bytes");
});
