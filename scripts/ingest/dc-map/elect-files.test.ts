// scripts/ingest/dc-map/elect-files.test.ts
//
// The sorter files hand-downloaded ELECT CSVs into their month folders from
// what they hold, not from their names, and never connects to ELECT. The
// fixtures are made up; their columns are the ones the loader requires.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const require = createRequire(import.meta.url);
const { sort, check, monthOf, kindOf } = require("./elect-files.js");

let tmp: string;
let downloads: string;
let elect: string;
const write = (dir: string, name: string, text: string) => fs.writeFileSync(path.join(dir, name), text);

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "elect-"));
  downloads = path.join(tmp, "Downloads");
  elect = path.join(tmp, "elect");
  fs.mkdirSync(downloads);
  for (const m of ["2023_01", "2023_02"]) fs.mkdirSync(path.join(elect, m), { recursive: true });
});
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

const REPORT = (ids: string[], filed: string) =>
  `ReportId,CommitteeCode,CommitteeName,FilingDate\n${ids.map((id) => `${id},CC-1,Friends of A,${filed}`).join("\n")}\n`;
const SCHEDULE = (ids: string[]) => `ScheduleAId,ReportId,TransactionDate,Amount\n${ids.map((id, i) => `${i},${id},2022-12-01,100`).join("\n")}\n`;

describe("monthOf and kindOf", () => {
  it("reads ISO and US dates, and the browser's repeat names", () => {
    expect(monthOf("2023-01-17 16:11:57")).toBe("2023_01");
    expect(monthOf("1/17/2023")).toBe("2023_01");
    expect(kindOf("/x/Report (3).csv")).toBe("Report");
    expect(kindOf("/x/ScheduleA.csv")).toBe("ScheduleA");
    expect(kindOf("/x/ScheduleC.csv")).toBeNull();
  });
});

describe("sort", () => {
  it("files each download in the month its contents say, whatever its name", () => {
    write(downloads, "Report.csv", REPORT(["10", "11"], "2023-02-15 09:00:00"));
    write(downloads, "Report (1).csv", REPORT(["1", "2"], "2023-01-17 10:00:00"));
    write(downloads, "ScheduleA (1).csv", SCHEDULE(["10", "11", "10"]));
    write(downloads, "ScheduleA.csv", SCHEDULE(["1", "2"]));
    const out = sort(downloads, elect);
    expect(out.skipped).toEqual([]);
    expect(fs.readFileSync(path.join(elect, "2023_01", "Report.csv"), "utf8")).toContain("2023-01-17");
    expect(fs.readFileSync(path.join(elect, "2023_02", "ScheduleA.csv"), "utf8")).toContain(",10,");
    expect(fs.readFileSync(path.join(elect, "2023_01", "ScheduleA.csv"), "utf8")).toContain(",1,");
    // Originals stay where they were, and the copy keeps the download time.
    expect(fs.readdirSync(downloads)).toHaveLength(4);
    const seconds = (f: string) => Math.floor(fs.statSync(f).mtimeMs / 1000);
    expect(seconds(path.join(elect, "2023_01", "Report.csv"))).toBe(seconds(path.join(downloads, "Report (1).csv")));
  });

  it("skips a schedule whose reports it has not seen, and a file that is not ELECT's", () => {
    write(downloads, "ScheduleB.csv", SCHEDULE(["99"]));
    write(downloads, "Report.csv", "Name,Amount\nx,1\n");
    const out = sort(downloads, elect);
    expect(out.placed).toEqual([]);
    expect(out.skipped.join(" ")).toMatch(/ScheduleB\.csv: none of its report ids/);
    expect(out.skipped.join(" ")).toMatch(/Report\.csv: not an ELECT Report file/);
  });
});

describe("check", () => {
  it("counts complete folders and flags a Report.csv in the wrong month", () => {
    for (const k of ["ScheduleA", "ScheduleB", "ScheduleD"]) write(path.join(elect, "2023_01"), `${k}.csv`, SCHEDULE(["1"]));
    write(path.join(elect, "2023_01"), "Report.csv", REPORT(["1"], "2023-02-01 10:00:00"));
    const c = check(elect);
    expect(c.complete).toEqual(["2023_01"]);
    expect(c.empty).toEqual(["2023_02"]);
    expect(c.problems).toEqual(["2023_01/Report.csv holds reports filed mostly in 2023_02"]);
  });
});
