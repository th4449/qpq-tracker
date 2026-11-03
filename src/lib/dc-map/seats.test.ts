// src/lib/dc-map/seats.test.ts
//
// Pins how an official is placed in a local seat: a legislator by member
// number and session year, a county official by key and term.

import { describe, expect, it } from "vitest";
import { seatLabel, seatOf } from "./seats";

describe("seatOf", () => {
  it("follows a delegate who moved to the Senate", () => {
    expect(seatOf({ key: "Virginia:x", member: "H0381" }, "2024-02-13")?.district).toBe("HD 26");
    expect(seatOf({ key: "Virginia:x", member: "H0381" }, "2024-11-13")?.district).toBe("HD 26");
    expect(seatOf({ key: "Virginia:x", member: "S0133" }, "2025-02-04")?.district).toBe("SD 32");
  });

  it("places a county supervisor only within the term", () => {
    const s = seatOf({ key: "Prince William:angry" }, "2023-12-13");
    expect(s && seatLabel(s)).toBe("Supervisor, Neabsco District");
    expect(seatOf({ key: "Prince William:angry" }, "2024-05-30")).toBeNull();
    expect(seatLabel(seatOf({ key: "Prince William:wheeler" }, "2022-11-01")!)).toBe("Chair at-large, Prince William");
    expect(seatLabel(seatOf({ key: "Virginia:x", member: "H0301" }, "2025-01-23")!)).toBe("Delegate, District 28");
  });

  it("leaves out a seat that only touches the county line", () => {
    expect(seatOf({ key: "Virginia:helmer", member: "H0317" }, "2025-01-23")).toBeNull();
  });
});
