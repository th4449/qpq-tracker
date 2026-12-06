// scripts/ingest/fec-data-center-people.test.ts
import { describe, expect, it } from "vitest";
import { INDIV_HEADER, classify, familyOfEmployer, ownerOf, recipientKind } from "./fec-data-center-people.js";

type Row = Record<string, string>;
const row = (over: Row): Row => {
  const base: Row = { CMTE_ID: "C00000001", AMNDT_IND: "N", RPT_TP: "M3", TRANSACTION_PGI: "P", IMAGE_NUM: "img", TRANSACTION_TP: "15", ENTITY_TP: "IND", NAME: "DOE, JANE", CITY: "ASHBURN", STATE: "VA", ZIP_CODE: "20147", EMPLOYER: "AMAZON WEB SERVICES", OCCUPATION: "ENGINEER", TRANSACTION_DT: "03152024", TRANSACTION_AMT: "500", OTHER_ID: "", TRAN_ID: "T1", FILE_NUM: "1", MEMO_CD: "", MEMO_TEXT: "", SUB_ID: "1" };
  return { ...base, ...over };
};
const committees = new Map<string, Row>([
  ["C00000001", { CMTE_ID: "C00000001", CMTE_NM: "KAINE FOR VIRGINIA", CMTE_TP: "S" }],
  ["C00000002", { CMTE_ID: "C00000002", CMTE_NM: "DSCC", CMTE_TP: "Y" }],
  ["C00000003", { CMTE_ID: "C00000003", CMTE_NM: "AMERICA PAC", CMTE_TP: "O" }],
  ["C00360354", { CMTE_ID: "C00360354", CMTE_NM: "AMAZON PAC", CMTE_TP: "Q" }],
]);
const familyPacs = new Set(["C00360354"]);

describe("fec-data-center-people", () => {
  it("has the individual file's 21 fields", () => {
    expect(INDIV_HEADER).toHaveLength(21);
    expect(INDIV_HEADER[11]).toBe("EMPLOYER");
    expect(INDIV_HEADER[18]).toBe("MEMO_CD");
  });

  it("maps employers to families, with the tighter patterns where names collide", () => {
    expect(familyOfEmployer("AMAZON WEB SERVICES")).toBe("Amazon");
    expect(familyOfEmployer("META")).toBe("Meta");
    expect(familyOfEmployer("METALS USA")).toBeNull();
    expect(familyOfEmployer("CONSTELLATION BRANDS")).toBeNull();
    expect(familyOfEmployer("CONSTELLATION ENERGY")).toBe("Constellation Energy");
    expect(familyOfEmployer("DOMINION ENERGY VIRGINIA")).toBe("Dominion Energy");
    expect(familyOfEmployer("RETIRED")).toBeNull();
    expect(familyOfEmployer("")).toBeNull();
  });

  it("names an owner only when the employer or occupation confirms the person", () => {
    expect(ownerOf("MUSK, ELON", "TESLA", "CEO")?.family).toBe("Tesla");
    expect(ownerOf("MUSK, ELON", "", "")).toBeNull();
    expect(ownerOf("GATES, WILLIAM H.", "GATES VENTURES", "PHILANTHROPIST")?.family).toBe("Microsoft");
    expect(ownerOf("GATES, WILLIAM", "ACME PLUMBING", "PLUMBER")).toBeNull();
  });

  it("classifies the kinds and leaves out memos, conduits, old rows and gifts to the company's own PAC", () => {
    expect(recipientKind(committees.get("C00000001"))).toBe("candidate");
    expect(recipientKind(committees.get("C00000003"))).toBe("super_pac");
    expect(classify(row({}), committees, familyPacs)).toMatchObject({ vehicle: "employees", family: "Amazon", kind: "candidate" });
    expect(classify(row({ CMTE_ID: "C00000002" }), committees, familyPacs)).toMatchObject({ vehicle: "employees", kind: "party" });
    expect(classify(row({ CMTE_ID: "C00000003" }), committees, familyPacs)).toMatchObject({ vehicle: "super_pacs", who: "employee" });
    expect(classify(row({ CMTE_ID: "C00360354" }), committees, familyPacs)).toBeNull();
    expect(classify(row({ MEMO_CD: "X" }), committees, familyPacs)).toBeNull();
    // The receiving committee's line for a conduit gift counts; the conduit's own receipt does not.
    expect(classify(row({ TRANSACTION_TP: "15E", MEMO_TEXT: "* EARMARKED CONTRIBUTION: SEE BELOW" }), committees, familyPacs)).toMatchObject({ vehicle: "employees" });
    expect(classify(row({ TRANSACTION_TP: "15E", MEMO_TEXT: "EARMARKED FOR KAINE FOR VIRGINIA", CMTE_ID: "C00401224" }), committees, familyPacs)).toBeNull();
    expect(familyOfEmployer("PECO FOODS")).toBeNull();
    expect(familyOfEmployer("PECO ENERGY")).toBe("Exelon (ComEd, PECO)");
    expect(familyOfEmployer("CONSTELLATIONS GROUP LTD")).toBeNull();
    expect(familyOfEmployer("MICROSOFT ALUMNI FOUNDATION")).toBeNull();
    expect(classify(row({ CMTE_ID: "C00401224" }), committees, familyPacs)).toBeNull();
    expect(classify(row({ TRANSACTION_DT: "11012022" }), committees, familyPacs)).toBeNull();
    expect(classify(row({ EMPLOYER: "RETIRED" }), committees, familyPacs)).toBeNull();
    expect(classify(row({ NAME: "MUSK, ELON", EMPLOYER: "TESLA", CMTE_ID: "C00000003", TRANSACTION_AMT: "10000000" }), committees, familyPacs)).toMatchObject({ vehicle: "super_pacs", who: "owner", family: "Tesla" });
    expect(classify(row({ NAME: "ELLISON, LAWRENCE", EMPLOYER: "ORACLE", OCCUPATION: "CHAIRMAN" }), committees, familyPacs)).toMatchObject({ vehicle: "owners", family: "Oracle" });
    expect(classify(row({ ENTITY_TP: "ORG", NAME: "AMAZON.COM SERVICES LLC", EMPLOYER: "", CMTE_ID: "C00000003" }), committees, familyPacs)).toMatchObject({ vehicle: "super_pacs", who: "company" });
    expect(classify(row({ ENTITY_TP: "ORG", NAME: "AMAZON.COM SERVICES LLC", EMPLOYER: "", CMTE_ID: "C00000002" }), committees, familyPacs)).toMatchObject({ vehicle: "company_other", kind: "party" });
    expect(classify(row({ ENTITY_TP: "ORG", NAME: "SOME OTHER LLC", EMPLOYER: "" }), committees, familyPacs)).toBeNull();
  });
});
