import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { dropSections, hasInternalReference, internalMatch, publicReport, publicStudyCopy } from "./study-public-copy";

const study = readFileSync(new URL("../../docs/reports/QPQ-Data-Center-Study.md", import.meta.url), "utf8");

describe("publicStudyCopy", () => {
  it("drops migration and script references from a status cell and keeps the checks", () => {
    const cell =
      "TEC rows ✓ (migration 170, `tx-tec-contributions.js`, 2026-10-14); Nye identity confirmed from the TEC employer field (migration 172, Texas session); Select Mat per Texas Monthly ✓ (Oct 31, 2024)";
    const out = publicStudyCopy(cell);
    expect(out).toBe(
      "TEC filings checked (2026-10-14); Nye identity confirmed from the TEC employer field; Select Mat per Texas Monthly checked (Oct 31, 2024)",
    );
  });

  it("keeps the public part of a mixed parenthetical", () => {
    const cell =
      "Order ✓ (EO 2026-05, pa.gov PDF, migration 187); DOS rows ✓ (`pa-dos-contributions.js`, 2026-10-14): all four FWW figures match report 444035 to the dollar, three rows re-read in the filed PDF; PUC M-2025-3054271 final order ✓";
    expect(publicStudyCopy(cell)).toBe(
      "Order checked (EO 2026-05, pa.gov PDF); DOS filings checked (2026-10-14): all four FWW figures match report 444035 to the dollar, three rows re-read in the filed PDF; PUC M-2025-3054271 final order (checked)",
    );
  });

  it("drops a parenthetical whose colon clause is internal", () => {
    expect(publicStudyCopy("Legislature page and roll calls ✓ (migration 186: author, signature and five yea-vote edges); Landry's Meta rows ✓ re-read on the portal")).toBe(
      "Legislature page and roll calls (checked); Landry's Meta filings checked re-read on the portal",
    );
  });

  it("removes links to companion files and the notes-in parentheticals around them", () => {
    const text =
      "and Michigan (MiTN contribution exports; notes in [dc7-il-mi-notes.md](./data-center-study/dc7-il-mi-notes.md)) and Oregon (ORESTAR transaction exports; notes in [dc7-or-notes.md](./data-center-study/dc7-or-notes.md)), pulled on 2026-10-14 by the DC-7 sessions (Texas Ethics Commission, Ohio Secretary of State).";
    expect(publicStudyCopy(text)).toBe(
      "and Michigan (MiTN contribution exports) and Oregon (ORESTAR transaction exports), pulled on 2026-10-14 (Texas Ethics Commission, Ohio Secretary of State).",
    );
  });

  it("handles a parenthetical that the source wraps across lines", () => {
    const text =
      "and Michigan\n(MiTN contribution exports; notes in\n[dc7-il-mi-notes.md](./data-center-study/dc7-il-mi-notes.md)) and Oregon (ORESTAR\ntransaction exports), and California (the Cal-Access\nbulk export, 2026-10-21; notes in [dc7-ca-notes.md](./data-center-study/dc7-ca-notes.md)). The Energy and\nPolicy Institute tallies are kept in the Status column. Items checked are marked ✓.";
    expect(publicStudyCopy(text)).toBe(
      "and Michigan (MiTN contribution exports) and Oregon (ORESTAR transaction exports), and California (the Cal-Access bulk export, 2026-10-21). The Energy and Policy Institute tallies are kept in the last column. Items checked are marked \"checked\".",
    );
  });

  it("drops pointers to the sections the site does not show", () => {
    expect(publicStudyCopy("re-derived from the database on 2026-10-22 (section 12.3). The site recomputes")).toBe(
      "re-derived from the database on 2026-10-22. The site recomputes",
    );
  });

  it("keeps thousands separators when trimming a parenthetical", () => {
    expect(publicStudyCopy("EFile systems 2023–2026 (4,505 rows, $4.67M, loaded by migration 230): Georgia Power")).toBe(
      "EFile systems 2023–2026 (4,505 rows, $4.67M): Georgia Power",
    );
  });

  it("keeps the paragraph that follows an evidence-file line", () => {
    const out = publicReport(study);
    expect(out).toContain("Every money figure in this table now comes from the state's own filing system");
    expect(out).not.toContain("Evidence file");
  });

  it("leaves ordinary parentheticals alone", () => {
    const text = "House 96-71 (Vote 580, Feb 27, 2024), Senate 29-22 (Vote 667, Mar 14, 2024), every member's vote loaded (migration 230).";
    expect(publicStudyCopy(text)).toBe("House 96-71 (Vote 580, Feb 27, 2024), Senate 29-22 (Vote 667, Mar 14, 2024), every member's vote loaded.");
  });

  it("drops the internal sections whole", () => {
    const out = dropSections(study);
    expect(out).not.toMatch(/\n## 7\. /);
    expect(out).not.toMatch(/\n## 10\. /);
    expect(out).not.toMatch(/\n## 12\. /);
    expect(out).toMatch(/\n## 11\. Verification log/);
    expect(out).toMatch(/\n## 6\. Findings/);
  });

  it("leaves no internal reference in the public report", () => {
    const out = publicReport(study);
    const offenders = out
      .split("\n")
      .filter((l) => hasInternalReference(l))
      .map((l) => `${internalMatch(l)} :: ${l.slice(0, 200)}`);
    expect(offenders).toEqual([]);
  });

  it("keeps the report's figures", () => {
    const out = publicReport(study);
    for (const figure of ["$33.8M", "$2,256,300", "96-71", "2,200 MW", "$1,125,000", "83-4", "Vote 254"]) {
      expect(out).toContain(figure);
    }
  });
});
