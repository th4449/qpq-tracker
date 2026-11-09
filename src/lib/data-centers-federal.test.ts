// src/lib/data-centers-federal.test.ts
//
// The front page's state-and-federal block reads two dated files. Their
// totals must agree with their own rows, and no kind may be summed into
// another (PLAN.md section 15.3).
import { describe, expect, it } from "vitest";
import federal from "../../data/data-centers/federal-pac-giving.json";
import people from "../../data/data-centers/federal-people-giving.json";
import stateSplit from "../../data/data-centers/state-split.json";

describe("federal PAC giving file", () => {
  it("totals agree with the family rows", () => {
    const line23 = federal.families.reduce((n, f) => n + f.contributions_to_committees, 0);
    const toCandidates = federal.families.reduce((n, f) => n + f.to_candidates, 0);
    expect(Math.round(line23)).toBe(Math.round(federal.totals.contributions_to_committees.all));
    expect(toCandidates).toBe(federal.totals.to_candidates);
    expect(federal.totals.committees).toBe(federal.families.reduce((n, f) => n + f.committees.length, 0));
    expect(federal.totals.by_office.H + federal.totals.by_office.S + federal.totals.by_office.P).toBeLessThanOrEqual(federal.totals.to_candidates);
  });

  it("counts only PACs, never super PACs, and names each PAC's connected organization or name", () => {
    for (const f of federal.families) for (const c of f.committees) {
      expect(["Q", "N"]).toContain(c.type);
      expect(c.name.length).toBeGreaterThan(3);
    }
  });

  it("covers both cycles since 2023 and dates its files", () => {
    expect(federal.since).toBe("2023-01-01");
    expect(federal.cycles).toEqual([2024, 2026]);
    for (const file of Object.values(federal.source.files)) expect(file.saved).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe("federal people giving file", () => {
  const vehicles = ["employees", "owners", "super_pacs", "company_other"] as const;

  it("each vehicle's total is the sum of its families and of its recipient kinds", () => {
    for (const v of vehicles) {
      const t = people[v];
      expect(t.families.reduce((n, f) => n + f.amount, 0), v).toBe(t.amount);
      expect(Object.values(t.by_recipient_kind).reduce((n, x) => n + x, 0), v).toBe(t.amount);
    }
  });

  it("keeps super PAC money out of the direct-giving vehicles and only super PAC money in its own", () => {
    expect(people.employees.by_recipient_kind.super_pac).toBe(0);
    expect(people.owners.by_recipient_kind.super_pac).toBe(0);
    expect(people.company_other.by_recipient_kind.super_pac).toBe(0);
    expect(people.super_pacs.by_recipient_kind.super_pac).toBe(people.super_pacs.amount);
  });

  it("names an owner only with an employer or occupation on the filing, and never the look-alike dentist", () => {
    for (const r of people.owner_rows) {
      expect(r.family.length).toBeGreaterThan(0);
      expect((r.employer ?? "") + (r.occupation ?? "")).not.toBe("");
      expect(r.occupation ?? "").not.toMatch(/dentist/i);
    }
    expect(people.owner_rows.some((r) => /^MUSK, ELON/.test(r.name) && r.family === "Tesla")).toBe(true);
  });

  it("reads both cycles since 2023 from the main member of each individual file", () => {
    expect(people.since).toBe("2023-01-01");
    expect(people.cycles).toEqual([2024, 2026]);
    expect(people.lines_read).toBeGreaterThan(90_000_000);
    expect(people.source.method).toMatch(/conduit/);
  });
});

describe("state split file", () => {
  it("splits the study total by donor kind and by recipient kind without remainder", () => {
    const d = stateSplit.by_donor_type;
    const r = stateSplit.by_recipient_type;
    expect(d.corporate_treasury + d.pac).toBeCloseTo(stateSplit.total, -1);
    expect(r.candidates_and_officeholders + r.committees).toBeCloseTo(stateSplit.total, -1);
    expect(stateSplit.as_of).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
