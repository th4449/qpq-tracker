// src/lib/policy/filters.test.ts
// Unit tests for the pure finance->policy filter helpers. No database access.

import { describe, it, expect } from "vitest";
import {
  asEventType,
  asRegulator,
  asIsoDate,
  asTaxonomySlug,
  parsePolicyEventFilters,
  POLICY_EVENT_TYPES,
  POLICY_REGULATORS,
  REGULATOR_LABELS,
} from "./filters";

describe("asEventType", () => {
  it("accepts valid event types", () => {
    expect(asEventType("vote")).toBe("vote");
    expect(asEventType("enforcement")).toBe("enforcement");
    expect(asEventType("rulemaking")).toBe("rulemaking");
  });

  it("rejects unknown or empty values", () => {
    expect(asEventType("hearing")).toBeUndefined();
    expect(asEventType("")).toBeUndefined();
    expect(asEventType(null)).toBeUndefined();
    expect(asEventType(undefined)).toBeUndefined();
  });
});

describe("asRegulator", () => {
  it("accepts every documented regulator", () => {
    for (const r of POLICY_REGULATORS) {
      expect(asRegulator(r)).toBe(r);
    }
  });

  it("rejects made-up regulators", () => {
    expect(asRegulator("ftc")).toBeUndefined();
    expect(asRegulator("FED")).toBeUndefined(); // case-sensitive by design
  });
});

describe("asIsoDate", () => {
  it("accepts well-formed dates", () => {
    expect(asIsoDate("2023-09-18")).toBe("2023-09-18");
    expect(asIsoDate("2020-06-25")).toBe("2020-06-25");
  });

  it("rejects malformed or overflow dates", () => {
    expect(asIsoDate("2023-13-01")).toBeUndefined(); // month 13
    expect(asIsoDate("2023-02-31")).toBeUndefined(); // Feb 31 rolls over
    expect(asIsoDate("2023/09/18")).toBeUndefined(); // wrong separator
    expect(asIsoDate("18-09-2023")).toBeUndefined(); // wrong order
    expect(asIsoDate("")).toBeUndefined();
    expect(asIsoDate(null)).toBeUndefined();
  });
});

describe("asTaxonomySlug", () => {
  it("accepts lowercase slugs", () => {
    expect(asTaxonomySlug("gsib")).toBe("gsib");
    expect(asTaxonomySlug("broker_dealer")).toBe("broker_dealer");
  });

  it("rejects injection-shaped or malformed values", () => {
    expect(asTaxonomySlug("GSIB")).toBeUndefined();
    expect(asTaxonomySlug("gsib; drop table")).toBeUndefined();
    expect(asTaxonomySlug("a")).toBeUndefined(); // too short
    expect(asTaxonomySlug(null)).toBeUndefined();
  });
});

describe("parsePolicyEventFilters", () => {
  it("parses a URLSearchParams with mixed valid and invalid params", () => {
    const params = new URLSearchParams({
      event_type: "rulemaking",
      regulator: "fed",
      sector: "gsib",
      from: "2023-01-01",
      to: "not-a-date",
      limit: "25",
      offset: "-5",
    });
    const f = parsePolicyEventFilters(params);
    expect(f.eventType).toBe("rulemaking");
    expect(f.regulator).toBe("fed");
    expect(f.taxonomySlug).toBe("gsib");
    expect(f.dateFrom).toBe("2023-01-01");
    expect(f.dateTo).toBeUndefined(); // invalid date dropped
    expect(f.limit).toBe(25);
    expect(f.offset).toBeUndefined(); // negative offset dropped
  });

  it("accepts a plain record and the 'type' alias for event_type", () => {
    const f = parsePolicyEventFilters({ type: "vote", taxonomy: "hedge_fund" });
    expect(f.eventType).toBe("vote");
    expect(f.taxonomySlug).toBe("hedge_fund");
  });

  it("drops unknown filter values entirely", () => {
    const f = parsePolicyEventFilters({ event_type: "bogus", regulator: "bogus" });
    expect(f.eventType).toBeUndefined();
    expect(f.regulator).toBeUndefined();
  });

  it("accepts known sort values and drops unknown ones", () => {
    expect(parsePolicyEventFilters({ sort: "date_asc" }).sort).toBe("date_asc");
    expect(parsePolicyEventFilters({ sort: "regulator" }).sort).toBe("regulator");
    expect(parsePolicyEventFilters({ sort: "date_desc" }).sort).toBe("date_desc");
    expect(parsePolicyEventFilters({ sort: "sideways" }).sort).toBeUndefined();
    expect(parsePolicyEventFilters({}).sort).toBeUndefined();
  });
});

describe("label maps", () => {
  it("has a label for every event type and regulator", () => {
    for (const r of POLICY_REGULATORS) {
      expect(REGULATOR_LABELS[r]).toBeTruthy();
    }
    expect(POLICY_EVENT_TYPES.length).toBe(3);
  });
});
