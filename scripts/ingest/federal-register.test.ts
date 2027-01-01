// scripts/ingest/federal-register.test.ts
//
// Pins the Federal Register classifiers that migration 397 rebuilt. The old
// ones put petition notices and proposals on /deregulation as finished
// rollbacks and tagged sectors from loose words ("Tripe With Milk" was corn
// and sugar, the DEA marijuana withdrawal defense). Every fixture below is a
// real document's action, title and abstract as stored in policy_outcomes.

import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { classifyRuleAction, withdrawnItem, relationshipTypeForRuleAction, classifySectors, filingNamesRule } =
  require("./federal-register.js");

type Doc = { type?: string; action?: string | null; title: string; abstract?: string };
const doc = (d: Doc) => d;

describe("classifyRuleAction", () => {
  it("calls a petition notice a petition, whatever the petition asks for", () => {
    const d = doc({
      type: "Proposed Rule",
      action: "Notification of petition; reopening of the comment period.",
      title:
        "Food Additive Petition From Environmental Defense Fund, et al.; Request To Amend the Food Additive Regulations To Remove the Solvents Benzene, Ethylene Dichloride, Methylene Chloride, and Trichloroethylene; Reopening of the Comment Period",
    });
    expect(classifyRuleAction(d)).toBe("petition");
    expect(
      classifyRuleAction(doc({
        action: "Notification; withdrawal of petition.",
        title: "Ranks, Hovis, McDougall Research, Ltd.; Withdrawal of Food Additive Petition",
      })),
    ).toBe("petition");
  });

  it("calls a proposal to withdraw or rescind a proposal", () => {
    expect(
      classifyRuleAction(doc({
        type: "Proposed Rule",
        action: "Proposed withdrawal of final rules.",
        title: "Rescission of Climate-Related Disclosure Rules",
      })),
    ).toBe("proposed");
    expect(
      classifyRuleAction(doc({
        action: "Notice of proposed rulemaking.",
        title: "Removal of Standard of Identity for Canned “Tripe With Milk”",
      })),
    ).toBe("proposed");
  });

  it("does not treat a withdrawn hearing notice on a live proposal as a withdrawal", () => {
    const d = doc({
      type: "Proposed Rule",
      action: "Notice of hearing on proposed rulemaking; withdrawal.",
      title: "Schedules of Controlled Substances: Rescheduling of Marijuana; Withdrawal",
    });
    expect(classifyRuleAction(d)).toBe("proposed");
    expect(withdrawnItem(d)).toBeNull();
  });

  it("ignores the word withdrawal in a rule's subject", () => {
    expect(
      classifyRuleAction(doc({
        action: "Proposed rule.",
        title: "Actuarial Assumptions for Determining an Employer's Withdrawal Liability",
      })),
    ).toBe("proposed");
  });

  it("never calls a presidential document withdrawn or repealed", () => {
    expect(
      classifyRuleAction(doc({
        type: "Presidential Document",
        action: null,
        title: "Withdrawal of Certain Areas of the United States Outer Continental Shelf From Oil or Natural Gas Leasing",
      })),
    ).toBe("executive_action");
  });

  it("calls a final rule that removes or rescinds a rule repealed", () => {
    expect(
      classifyRuleAction(doc({
        type: "Rule",
        action: "Final rule.",
        title: "Removal of Standard of Identity for Canned “Tripe With Milk”",
      })),
    ).toBe("repealed");
    expect(
      classifyRuleAction(doc({
        action: "Final rule; CRA Revocation.",
        title: "Gross Proceeds Reporting by Brokers That Regularly Provide Services Effectuating Digital Asset Sales",
      })),
    ).toBe("repealed");
    expect(
      classifyRuleAction(doc({
        type: "Rule",
        action: "Final rule.",
        title: "Small Business Lending Company (SBLC) Moratorium Rescission and Removal of the Requirement for a Loan Authorization",
      })),
    ).toBe("repealed");
  });

  it("does not call corrections, new standards or revoked exemptions repeals", () => {
    expect(
      classifyRuleAction(doc({
        type: "Rule",
        action: "Correcting amendments.",
        title: "Removal of Obsolete References to “Water Carriers”; Correction",
      })),
    ).not.toBe("repealed");
    // Set new standards; "and Repeal of" the old rule does not make it a rollback.
    expect(
      classifyRuleAction(doc({
        type: "Rule",
        action: "Final rule.",
        title:
          "New Source Performance Standards for Greenhouse Gas Emissions From New, Modified, and Reconstructed Fossil Fuel-Fired Electric Generating Units; Emission Guidelines for Greenhouse Gas Emissions From Existing Fossil Fuel-Fired Electric Generating Units; and Repeal of the Affordable Clean Energy Rule",
      })),
    ).toBe("finalized");
    expect(
      classifyRuleAction(doc({
        type: "Rule",
        action: "Final rule.",
        title: "Phenol; Revoking Exemption From the Requirement of a Pesticide Tolerance",
      })),
    ).toBe("finalized");
  });

  it("never counts an FAA airspace change as a repeal", () => {
    expect(
      classifyRuleAction(doc({
        type: "Rule",
        action: "Final rule.",
        title: "Removal of Class E Airspace; Sunbury, PA",
      })),
    ).toBe("finalized");
  });
});

describe("withdrawnItem", () => {
  it("records an issued rule withdrawn as a rule", () => {
    const d = doc({
      type: "Rule",
      action: "Final rule; withdrawal.",
      title: "Glen Canyon National Recreation Area; Motor Vehicles; Withdrawal",
    });
    expect(classifyRuleAction(d)).toBe("withdrawn");
    expect(withdrawnItem(d)).toBe("rule");
  });

  it("records a withdrawn proposal as a proposal", () => {
    const d = doc({
      type: "Proposed Rule",
      action: "Proposed rule; withdrawal.",
      title: "Updates to Pavement Regulations",
    });
    expect(classifyRuleAction(d)).toBe("withdrawn");
    expect(withdrawnItem(d)).toBe("proposal");
  });

  it("records a withdrawn rescission as a repeal, which puts the rule back", () => {
    const d = doc({
      type: "Rule",
      action: "Direct final rule; withdrawal.",
      title: "Rescission of State Official Notification Rules; Withdrawal",
    });
    expect(classifyRuleAction(d)).toBe("withdrawn");
    expect(withdrawnItem(d)).toBe("repeal");
  });
});

describe("classifySectors", () => {
  it("does not tag the cases the outside audit found", () => {
    expect(
      classifySectors(
        "Removal of Standard of Identity for Canned “Tripe With Milk” FSIS is removing the regulations for the standard of identity for canned \"Tripe with Milk.\"",
      ),
    ).toEqual([]);
    expect(
      classifySectors(
        "Schedules of Controlled Substances: Rescheduling of Marijuana The Department of Justice (\"DOJ\") proposes to transfer marijuana from schedule I of the Controlled Substances Act (\"CSA\") to schedule III of the CSA, consistent with the view of the Department of Health and Human Services (\"HHS\")",
      ),
    ).toEqual([]);
    expect(
      classifySectors(
        "Glen Canyon National Recreation Area; Motor Vehicles; Withdrawal This action withdraws a final rule that published on January 13, 2025. The National Park Service has terminated the rulemaking process.",
      ),
    ).toEqual([]);
  });

  it("tags on sector-specific terms and matches acronyms by case", () => {
    expect(classifySectors("Defense Federal Acquisition Regulation Supplement: Repeal of Preference for Fixed-Price Contracts")).toEqual(["defense"]);
    expect(classifySectors("Pipeline Safety: Removing Obsolete Provision in Safety-Related Condition Reporting Requirements")).toEqual(["energy_fossil_fuels"]);
    expect(classifySectors("Rules of the Ear, Nose and Throat panel")).toEqual([]);
    expect(classifySectors("Leasing of Solid Minerals Other Than Coal and Oil Shale")).toEqual([]);
    expect(classifySectors("Cyber Security Programs for Nuclear Power Reactors; critical digital assets")).toEqual(["utilities"]);
  });

  it("does not read Medicare or poultry payment systems as banking", () => {
    expect(classifySectors("Medicare Program; Hospital Inpatient Prospective Payment Systems for Acute Care Hospitals")).toEqual([]);
    expect(classifySectors("Poultry Grower Payment Systems and Capital Improvement Systems")).toEqual([]);
    expect(
      classifySectors(
        "Advancing Interoperability and Improving Prior Authorization Processes for Medicare Advantage Organizations, Merit-Based Incentive Payment System (MIPS) Eligible Clinicians",
      ),
    ).toEqual(["insurance"]);
  });
});

// Migration 398: a lobbying filing links to a Federal Register rule only when
// its text names the rule. Fixtures are the filings behind live and removed
// edges.
describe("filingNamesRule", () => {
  const ghg = {
    title:
      "Greenhouse Gas Reporting Rule: Revisions and Confidentiality Determinations for Petroleum and Natural Gas Systems; Correction",
    regulation_id_numbers: ["2060-AV49"],
  };

  it("rejects a filing that names a different bill on the same topic", () => {
    expect(filingNamesRule("H.R.4072 - Methane Emissions Research Act H.R.1023 - To repeal section 134 of the Clean Air Act", ghg)).toBe(false);
  });

  it("accepts a filing that quotes the rule's title, without the correction suffix", () => {
    expect(
      filingNamesRule(
        'Advocacy and education on unintended consequences of EPA\'s Proposed "Greenhouse Gas Reporting Rule: Revisions and Confidentiality Determinations for Petroleum and Natural Gas Systems."',
        ghg,
      ),
    ).toBe(true);
  });

  it("accepts a docket ID or RIN", () => {
    const overdraft = { title: "Overdraft Lending: Very Large Financial Institutions", docket_ids: ["CFPB-2024-0002"] };
    expect(filingNamesRule("Docket No. CFPB-2024-0002: comments on the proposal", overdraft)).toBe(true);
    expect(filingNamesRule("Issues related to RIN 2060-AV49", ghg)).toBe(true);
  });

  it("rejects NEA's S. 1071 filing for the CFPB small business lending rule", () => {
    const rule = { title: "Small Business Lending Under the Equal Credit Opportunity Act (Regulation B)", docket_ids: ["CFPB-2021-0015"] };
    expect(filingNamesRule("S. 1071 - RISE Act; teacher pay", rule)).toBe(false);
  });

  it("does not count a short generic title", () => {
    expect(filingNamesRule("issues related to sugar", { title: "Sugar" })).toBe(false);
  });
});

describe("relationshipTypeForRuleAction", () => {
  it("never records a petition notice as a rule the agency issued", () => {
    const d = doc({
      type: "Proposed Rule",
      action: "Notification of petition; reopening of the comment period.",
      title: "Food Additive Petition From Environmental Defense Fund, et al.; Reopening of the Comment Period",
    });
    expect(relationshipTypeForRuleAction(classifyRuleAction(d))).toBe("took_regulatory_action");
  });

  it("keeps the issuing edges for rules and proposals", () => {
    expect(relationshipTypeForRuleAction("finalized")).toBe("issued_rule");
    expect(relationshipTypeForRuleAction("amended")).toBe("issued_rule");
    expect(relationshipTypeForRuleAction("proposed")).toBe("proposed_rule");
    expect(relationshipTypeForRuleAction("withdrawn")).toBe("shaped_policy");
    expect(relationshipTypeForRuleAction("repealed")).toBe("shaped_policy");
  });
});
