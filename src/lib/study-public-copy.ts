// src/lib/study-public-copy.ts
// The data center study (docs/reports/QPQ-Data-Center-Study.md) is the
// document of record. It names the migrations, scripts, work sessions and
// commits behind each figure, which is how the work was checked but means
// nothing to a reader of the site. The pages render a public copy: the
// internal work logs are left out, and the remaining text loses its
// migration, script, session and commit references. Figures, dates,
// sources and the verification results themselves are untouched.

/** Words and shapes that mark a clause as internal bookkeeping. */
const INTERNAL = new RegExp(
  [
    "migrations?\\b",
    // Work sessions, not legislative ones: "the 2026 session" and "the reconvened session" are public.
    "\\b(?:this|federal|Texas|West Virginia|Virginia|Ohio\\/Wisconsin|Ohio|Wisconsin|Illinois|Michigan|Oregon|Minnesota|California|Louisiana|Pennsylvania|Georgia|North Carolina|Indiana|Arizona|Tennessee) session\\b",
    "\\bsession notes\\b",
    "\\bsession'?s read\\b",
    "\\bcommits? [0-9a-f]{6,}",
    "\\bworktree",
    "\\bbranch claude",
    "\\bloaders?\\b",
    "\\bledger\\b",
    "\\bDC-\\d",
    "\\.(js|md|sql|ts|csv|json)\\b",
    "notes in\\b",
    "evidence file",
    "applied live",
    "applied through",
    "re-ingest",
    "read-only pass",
    "\\bupsert",
    "\\bjsonb\\b",
    "`[^`\\s]*[_.][^`\\s]*`",
    "\\bby hand\\b",
    "renumber",
    "\\bmerged\\b",
    "\\bSQL\\b",
    "schedule_b",
    "\\bsources\\/",
    "\\bFirecrawl\\b",
    "\\bconnector\\b",
  ].join("|"),
  "i",
);

/** Section numbers kept out of the public copy: the data plan, the work plan and the proofing passes. */
export const INTERNAL_SECTIONS = ["7", "10", "12"];

/** Remove whole top-level sections ("## 7. ...") by number. */
export function dropSections(md: string, numbers: string[] = INTERNAL_SECTIONS): string {
  let out = md;
  for (const n of numbers) {
    const re = new RegExp(`\\n## ${n}\\. [\\s\\S]*?(?=\\n## |$)`);
    out = out.replace(re, "\n");
  }
  return out;
}

/** Drop the internal parts of one parenthetical's content; returns null when nothing public is left. */
function cleanParenthetical(content: string): string | null {
  const kept: string[] = [];
  for (const seg of content.split(/;\s*/)) {
    if (!INTERNAL.test(seg)) {
      kept.push(seg.trim());
      continue;
    }
    // "migration 186: author, signature and five yea-vote edges" is one
    // thought; a colon keeps it whole and it goes. Otherwise the internal
    // comma-pieces go and the rest stays ("EO 2026-05, pa.gov PDF").
    if (seg.includes(":")) continue;
    // Split on ", " only: "4,505 rows" is one figure.
    const pieces = seg.split(/,\s+/).filter((p) => !INTERNAL.test(p)).map((p) => p.trim()).filter(Boolean);
    if (pieces.length) kept.push(pieces.join(", "));
  }
  const text = kept.filter(Boolean).join("; ").replace(/^[,;\s]+|[,;\s]+$/g, "");
  // "(see study 6 in )" after its file link went: nothing public is left.
  if (!text || /(^|\s)(and|or|then|in|on|see|notes|from|to|of|with|at)$/i.test(text)) return null;
  return text;
}

/** One pass over the innermost parentheticals. */
function cleanParentheticals(md: string): string {
  return md.replace(/ ?\(([^()\n]*)\)/g, (m, inner: string) => {
    const dangling = /(^|\s)(in|see|from|of|at|to|with)\s*$/i.test(inner.trim()) || inner.trim() === "";
    if (!INTERNAL.test(inner) && !dangling) return m;
    const cleaned = cleanParenthetical(inner);
    return cleaned === null ? "" : `${m.startsWith(" ") ? " " : ""}(${cleaned})`;
  });
}

/** Drop a table cell's or sentence's ";"-separated clauses that are still internal after the parentheticals are cleaned. */
function cleanClauses(line: string): string {
  if (!INTERNAL.test(line)) return line;
  if (line.startsWith("|")) {
    const cells = line.split("|");
    return cells
      .map((cell) => {
        if (!INTERNAL.test(cell)) return cell;
        const kept = cell.split(/;\s*/).filter((c) => !INTERNAL.test(c)).map((c) => c.trim()).filter(Boolean);
        return kept.length ? ` ${kept.join("; ")} ` : " checked against the filing ";
      })
      .join("|");
  }
  // Prose: cut the internal fragment out of a sentence where one can be cut
  // (a figure's "run 2026-10-16 after migrations 203, 251 and 252" tail), and
  // drop only the sentences that are about the database itself.
  let text = line;
  for (const [re, to] of FRAGMENTS) text = text.replace(re, to);
  const sentences = text.split(/(?<=[.!?])\s+(?=[A-Z*"'`$])/);
  const kept = sentences.filter((s) => !INTERNAL.test(s));
  return kept.join(" ");
}

/** Internal tails that can be cut from an otherwise public sentence. */
const FRAGMENTS: [RegExp, string][] = [
  [/,? (?:run|re-run|taken|computed|derived) \d{4}-\d{2}-\d{2} after migrations? [^.;]*/g, ""],
  [/,? after migrations? \d[^.;]*/g, ""],
  [/(?:, and| and|;) the session notes explain the gap/g, ""],
];

const PHRASES: [RegExp, string][] = [
  [/ by the DC-\d+ sessions?/g, ""],
  [/\s*\((?:see )?sections? (?:7|10|12)(?:\.\d+)?\)/g, ""],
  [/\bin the Status column\b/g, "in the last column"],
  [/are marked ✓\./g, 'are marked "checked".'],
  [/\bin this session\b/g, "in this study"],
  [/\bthis session\b/g, "this study"],
  [/\bthe ingested rows\b/g, "the loaded filings"],
  [/\b([A-Z][\w&'.-]*(?: [A-Z][\w&'.-]*)*) rows ✓/g, "$1 filings checked"],
  [/\brows ✓/g, "filings checked"],
  [/\s*✓(?=\s*\))/g, ""],
  [/ ✓ \(/g, " checked ("],
  [/ ✓\./g, " (checked)."],
  [/ ✓/g, " (checked)"],
  [/✓/g, "(checked)"],
  [/^\| State \| Payer → politician \(money type\) \| Action \| Policy result \| Status \|$/m, "| State | Payer → politician (money type) | Action | Policy result | How it was checked |"],
  [/^\| Item \| Check \| Result \|$/m, "| Item | Checked against | Result |"],
  [/\(\s*\)/g, ""],
  [/ ,/g, ","],
  [/,(\s*[;|)])/g, "$1"],
  [/;[ \t]*(?=\|)/g, " "],
  [/\|[ \t]+\|/g, "| |"],
  [/[ \t]{2,}/g, " "],
];

/** Join a hard-wrapped paragraph's lines into one, so a parenthetical never spans a line. Tables, lists, headings and blank lines stay. */
export function unwrapParagraphs(md: string): string {
  const out: string[] = [];
  const plain = (l: string) => l.trim() !== "" && !/^(\s*[|#>-]|\s*\d+\.\s|\s*\*\s|```)/.test(l);
  for (const line of md.split("\n")) {
    const prev = out[out.length - 1];
    if (prev !== undefined && plain(prev) && plain(line) && !prev.endsWith("  ")) out[out.length - 1] = `${prev} ${line.trim()}`;
    else out.push(line);
  }
  return out.join("\n");
}

/** The public copy of a passage of the study. */
export function publicStudyCopy(md: string): string {
  let out = unwrapParagraphs(md.replace(/^Evidence file:[^\n]*\n?/gm, ""))
    .replace(/\[([^\]]*)\]\([^)]*\.(md|js|sql|ts|csv|json)\)/g, "")
    .replace(/\[case-study-[a-z-]+\.md\]/g, "the case study")
    .replace(/\[[^\]\s]*\.(md|js|sql|ts|csv|json)\]/g, "");
  for (let i = 0; i < 4; i++) {
    const next = cleanParentheticals(out);
    if (next === out) break;
    out = next;
  }
  for (const [re, to] of PHRASES) out = out.replace(re, to);
  out = out
    .split("\n")
    .map((line) => (line.startsWith("#") ? line : cleanClauses(line)))
    .join("\n");
  for (const [re, to] of PHRASES.slice(-6)) out = out.replace(re, to);
  return out.replace(/\n{3,}/g, "\n\n");
}

/** The whole report as the site shows it. */
export function publicReport(md: string): string {
  return publicStudyCopy(dropSections(md));
}

/** True when a passage still carries an internal reference; the tests use it. */
export function hasInternalReference(text: string): boolean {
  return INTERNAL.test(text);
}

/** The first internal reference in a passage, for the tests' failure output. */
export function internalMatch(text: string): string | null {
  return text.match(INTERNAL)?.[0] ?? null;
}
