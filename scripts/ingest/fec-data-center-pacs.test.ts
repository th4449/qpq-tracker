// scripts/ingest/fec-data-center-pacs.test.ts
import { describe, expect, it } from "vitest";
import { CM_HEADER, PAS2_HEADER, WEBK_HEADER, candidateGiving, isoDate, line23, matchCommittees, parseRows, summarize } from "./fec-data-center-pacs.js";

const cmLine = (id: string, name: string, type: string, dsgn: string, org: string) =>
  [id, name, "TREASURER", "1 ST", "", "CITY", "VA", "20001", dsgn, type, "", "M", "C", org, ""].join("|");
type Row = Record<string, string>;
const cm = parseRows([
  cmLine("C00360354", "AMAZON.COM SERVICES LLC SEPARATE SEGREGATED FUND", "Q", "B", "AMAZON.COM SERVICES LLC"),
  cmLine("C00999001", "AMAZON WORKERS UNITED SUPER PAC", "O", "U", "AMAZON WORKERS UNITED"),
  cmLine("C00304832", "CONSTELLATION BRANDS INC PAC", "Q", "B", "CONSTELLATION BRANDS INC"),
  cmLine("C00793711", "CONSTELLATION EMPLOYEE PAC", "Q", "B", "CONSTELLATION ENERGY CORPORATION"),
  cmLine("C00108209", "DOMINION PAC", "Q", "B", "DOMINION ENERGY, INC."),
  cmLine("C00000001", "NO RELATION PAC", "Q", "U", "SOME OTHER COMPANY"),
].join("\n"), CM_HEADER) as Row[];

describe("fec-data-center-pacs", () => {
  it("parses the pipe-delimited files by header and converts FEC dates", () => {
    expect(cm).toHaveLength(6);
    expect(cm[0].CMTE_ID).toBe("C00360354");
    expect(cm[0].CONNECTED_ORG_NM).toBe("AMAZON.COM SERVICES LLC");
    expect(isoDate("03272023")).toBe("2023-03-27");
    expect(isoDate("")).toBeNull();
  });

  it("matches each family's PAC by connected organization, skips super PACs and look-alikes", () => {
    const matched = matchCommittees(cm);
    expect(matched.map((c) => [c.family, c.id])).toEqual([
      ["Amazon", "C00360354"],
      ["Constellation Energy", "C00793711"],
      ["Dominion Energy", "C00108209"],
    ]);
  });

  it("reads line 23 per cycle and sums itemized candidate giving since 2023 without memo lines or IEs", () => {
    const committees = matchCommittees(cm);
    // 27 fields; line 23 is the twenty-third; the coverage date is MM/DD/YYYY.
    const webk = {
      2024: parseRows([["C00360354", "AMAZON PAC", "Q", "B", "M", ...Array(17).fill("0"), "1500000", "0", "0", "0", "12/31/2024"].join("|")].join("\n"), WEBK_HEADER),
      2026: parseRows([["C00360354", "AMAZON PAC", "Q", "B", "M", ...Array(17).fill("0"), "800000", "0", "0", "0", "09/30/2026"].join("|")].join("\n"), WEBK_HEADER),
    };
    expect(WEBK_HEADER).toHaveLength(27);
    expect(WEBK_HEADER[22]).toBe("CONTRIB_TO_OTHER_CMTE");
    const l23 = line23(webk, committees);
    expect(l23.get("C00360354")).toEqual({
      2024: { contributions_to_committees: 1500000, coverage_end: "2024-12-31" },
      2026: { contributions_to_committees: 800000, coverage_end: "2026-09-30" },
    });

    const pas = (cmte: string, tp: string, date: string, amt: string, cand: string, memo = "") =>
      [cmte, "N", "M3", "P", "img", tp, "CCM", "SOME CANDIDATE COMMITTEE", "CITY", "VA", "20001", "", "", date, amt, "C00111111", cand, "T1", "1", memo, "", "1"].join("|");
    const rows = parseRows([
      pas("C00360354", "24K", "03012023", "5000", "H8VA10101"),
      pas("C00360354", "24K", "03012023", "5000", "H8VA10101", "X"),   // memo copy: left out
      pas("C00360354", "24K", "11012022", "5000", "H8VA10101"),        // before 2023: left out
      pas("C00360354", "24Z", "06152025", "2500", "S6VA00123"),         // in kind: counted
      pas("C00360354", "24E", "10012024", "90000", "P00000001"),        // independent expenditure: left out
      pas("C00108209", "24K", "02012024", "1000", "H8VA10101"),
      pas("C00000001", "24K", "02012024", "1000", "H8VA10101"),         // not a family PAC
    ].join("\n"), PAS2_HEADER);
    const giving = candidateGiving(rows, committees);
    expect(giving.get("C00360354")!.amount).toBe(7500);
    expect(giving.get("C00360354")!.candidates.size).toBe(2);
    expect(giving.get("C00360354")!.by_office).toEqual({ H: 5000, S: 2500, P: 0 });
    expect(giving.get("C00000001")).toBeUndefined();

    const s = summarize(committees, l23, giving);
    expect(s.totals.contributions_to_committees).toEqual({ 2024: 1500000, 2026: 800000, all: 2300000 });
    expect(s.totals.to_candidates).toBe(8500);
    expect(s.totals.candidates).toBe(2);
    expect(s.families[0].family).toBe("Amazon");
    expect(s.families.find((f) => f.family === "Constellation Energy")!.to_candidates).toBe(0);
  });
});
