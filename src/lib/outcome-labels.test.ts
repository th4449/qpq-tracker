import { describe, expect, it } from "vitest";
import { INITIAL_DEVICE_CLASSIFICATION, ruleActionLabel } from "./outcome-labels";

describe("rule action labels", () => {
  it("shows classification instead of the generic badge on FDA orders", () => {
    expect(ruleActionLabel({ rule_action: "finalized", rule_subtype: INITIAL_DEVICE_CLASSIFICATION }))
      .toBe("Initial device classification");
  });
  it("does not label technical, proposed or unassessed amendments as reviewed rollbacks", () => {
    expect(ruleActionLabel({ rule_action: "amended", rule_effect: "rollback" }, "Streamlining the Rules; Correction"))
      .toBe("Technical amendment");
    expect(ruleActionLabel({ rule_action: "amended", fr_action_raw: "Proposed rule.", rule_effect: "rollback" }))
      .toBe("Amendment (effect not assessed)");
    expect(ruleActionLabel({ rule_action: "amended", fr_action_raw: "Final amendment." }))
      .toBe("Amendment (effect not assessed)");
    expect(ruleActionLabel({ rule_action: "amended", rule_effect: "rollback" }))
      .toBe("Amendment reducing an existing rule");
  });
  it("retains labels for other actions", () => {
    expect(ruleActionLabel({ rule_action: "repealed" })).toBe("repealed");
    expect(ruleActionLabel({})).toBe("");
  });
});
