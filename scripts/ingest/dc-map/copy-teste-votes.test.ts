// scripts/ingest/dc-map/copy-teste-votes.test.ts
//
// The copy teste reader keeps each motion and vote line verbatim and splits
// the vote line into columns. Fixture: the OCR text of the June 13, 2018
// copy teste for SPEX-2017-0040 (LandMARC, downloaded 2026-11-03).

import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { parseCopyTeste, tally } = require("./copy-teste-votes.js");

const SPEX_2017_0040 = `At a public hearing of the Board of Supervisors of Loudoun County, Virginia, held in the County
Government Center, Board of Supervisors' Meeting Room, 1 Harrison Street, S.E., Leesburg,
Virginia, on Wednesday, June 13, 2018 at 6:00 p.m.
IN RE:
SPEX-2017-0040 & ZRTD-2017-0016, 21673 Beaumeade Circle, LLC (Broad
Run)
Supervisor Meyer moved that the Board of Supervisors suspend the rules.
Seconded by Vice Chairman Buona.
Voting on the Motion: Supervisors Buffington, Buona, Higgins, Letourneau, Meyer, Randall,
Saines, Umstattd, and Volpe - Yes; None - No.
Supervisor Meyer moved that the Board of Supervisors approve SPEX-2017-0040 & ZRTD-2017-
0016, 21673 Beaumeade Circle LLC subject to the Proffer Statement dated May 21, 2018, the
Conditions of Approval, dated May 22, 2018, and based on the Findings of Approval provided as
Attachments 1, 2, and 3, in the June 13, 2018, Board of Supervisors Public Hearing Staff Report.
Seconded by Supervisor Volpe.
Supervisor Meyer amended his motion to correct the Proffer Statement date to May 31, 2018.
Voting on the Motion, as amended: Supervisors Buffington, Buona, Higgins, Letourneau, Meyer,
Randall, Saines, Umstattd, and Volpe - Yes; None - No.
A COPY TESTE:
DEPUTY CLERK TO THE LOUDOUN`;

describe("parseCopyTeste", () => {
  const r = parseCopyTeste(SPEX_2017_0040);

  it("finds the meeting date and both motions", () => {
    expect(r.meeting_date).toBe("June 13, 2018");
    expect(r.motions.map((m: { mover: string }) => m.mover)).toEqual(["Supervisor Meyer", "Supervisor Meyer"]);
  });

  it("takes the approval, not the motion to suspend the rules, as the decision", () => {
    expect(r.decisive).toBe(1);
    const m = r.motions[1];
    expect(m.text).toMatch(/^Supervisor Meyer moved that the Board of Supervisors approve SPEX-2017-0040 & ZRTD-2017-0016, 21673 Beaumeade/);
    expect(m.seconded_by).toBe("Supervisor Volpe");
    expect(m.amended).toBe(true);
    expect(m.vote_line).toBe("Voting on the Motion, as amended: Supervisors Buffington, Buona, Higgins, Letourneau, Meyer, Randall, Saines, Umstattd, and Volpe - Yes; None - No.");
    expect(m.tally.yes).toEqual(["Buffington", "Buona", "Higgins", "Letourneau", "Meyer", "Randall", "Saines", "Umstattd", "Volpe"]);
    expect(m.tally.no).toEqual([]);
  });
});

describe("names OCR ran together", () => {
  it("splits Volpe and Williams and raises no check", () => {
    const t = tally("Supervisors Buona, Clarke, Delgaudio, Higgins, Letourneau, Reid, Volpe Williams and York - Yes; None - No");
    expect(t.yes).toEqual(["Buona", "Clarke", "Delgaudio", "Higgins", "Letourneau", "Reid", "Volpe", "Williams", "York"]);
    expect(t.no).toEqual([]);
  });
});

describe("older copy testes", () => {
  it("reads \"Mr. Buona moved\" and a member absent for the vote", () => {
    const r = parseCopyTeste(`At a business meeting of the Board of Supervisors of Loudoun County, Virginia, held in the
County Government Center, 1 Harrison St., S.E., Leesburg, Virginia, on Wednesday, January 2, 2013 at 4:00 p.m.
Mr. Buona moved that the Board of Supervisors approve SPEX 2012-0019 & SPEX 2012-0020,
Ashburn Center North, subject to the Conditions of Approval dated November 28, 2012 and the
Findings for Approval.
Seconded by Mr. Williams.
Voting on the Motion: Supervisors Buona, Delgaudio, Higgins, Letourneau, Reid, Volpe,
Williams and York - Yes; None - No; Supervisor Clarke- Absent for the Vote.
A COPY TESTE:`);
    expect(r.meeting_date).toBe("January 2, 2013");
    expect(r.decisive).toBe(0);
    expect(r.motions[0].mover).toBe("Mr. Buona");
    expect(r.motions[0].seconded_by).toBe("Mr. Williams");
    expect(r.motions[0].tally).toMatchObject({ yes: ["Buona", "Delgaudio", "Higgins", "Letourneau", "Reid", "Volpe", "Williams", "York"], no: [], absent: ["Clarke"] });
  });

  it("does not take a motion to forward an application as the decision", () => {
    const r = parseCopyTeste(`Supervisor Letourneau moved that the Board of Supervisors forward ZMAP-2019-0017 & SPEX-
2020-0022, H & M Property, to the November 5, 2020, Board of Supervisors Business Meeting
for action.
Seconded by Vice Chair Saines.
Voting on the Motion: Supervisors Briskman, Buffington, Glass, Kershner, Letourneau, Randall,
Saines, Turner, and Umstattd – Yes; None – No.
COPY TESTE:`);
    expect(r.decisive).toBeNull();
    expect(r.motions[0].tally.yes).toHaveLength(9);
  });
});

describe("a failed motion to deny, then approval", () => {
  // ZMAP-2017-0003, True North Data, Jan 18, 2018 (OCR text as read).
  const r = parseCopyTeste(`At a business meeting of the Board of Supervisors of Loudoun County, Virginia, held in the County
Government Center, 1 Harrison Street, S.E., Leesburg, Virginia, on Thursday, January 18, 2018 at 5:00 p.m.
Supervisor Higgins moved that the Board of Supervisors deny ZMAP-2017-0003, ZMOD-2017-
0011, SPMI-2017-0020, True North Data, based on the Findings for Denial.
Seconded by Supervisor Buffington.
Voting on the FAILED Motion: Supervisors Buffington, Buona, Higgins, and Randall - Yes;
Supervisors Letourneau, Meyer, Saines, Umstatid, and Volpe - No.
Supervisor Letourneau moved that the Board of Supervisors approve ZMAP-2017-0003, ZMOD-
2017-0011, SPMI-2017-0020, True North Data, subject to the Proffer Statement dated January 3,
2018.
Seconded by Supervisor Umstattd.
Voting on the Motion: Supervisors Letourneau, Meyer, Saines, Umstattd. and Volpe - Yes:
Supervisors Buffington, Buona, Higgins, and Randall - No.
A COPY TESTE:`);

  it("keeps the failed motion's vote with it and takes the approval as the decision", () => {
    expect(r.motions[0].vote_line).toMatch(/^Voting on the FAILED Motion: /);
    expect(r.motions[0].tally).toMatchObject({ yes: ["Buffington", "Buona", "Higgins", "Randall"], no: ["Letourneau", "Meyer", "Saines", "Umstatid", "Volpe"] });
    expect(r.decisive).toBe(1);
  });

  it("reads a colon that OCR made of a semicolon as a break between columns", () => {
    expect(r.motions[1].tally).toMatchObject({ yes: ["Letourneau", "Meyer", "Saines", "Umstattd", "Volpe"], no: ["Buffington", "Buona", "Higgins", "Randall"], other: [] });
  });
});

describe("one motion in two sentences", () => {
  it("joins two motions by the same member when the first has no seconder", () => {
    const r = parseCopyTeste(`on Tuesday, March 3, 2009
Mr. Miller moved that the Board of Supervisors approve ZMAP 2008-0013, Equinix Data
Center, subject to the Proffer Statement dated January 21, 2009.
Mr. Miller moved that the Board of Supervisors approve SPEX 2008-0041, Equinix Data Center,
subject to the Conditions of Approval dated February 25, 2009.
Seconded by Mrs. Kurtz.
Voting on the Motion: Supervisors Buckley, Burk, Burton, Delgaudio, Kurtz, Miller, McGimsey,
and Waters - Yes; None - No; and Chairman York - Absent for the Vote.
A COPY TESTE:`);
    expect(r.motions).toHaveLength(1);
    expect(r.motions[0].text).toMatch(/approve ZMAP 2008-0013.*approve SPEX 2008-0041/);
    expect(r.motions[0].tally).toMatchObject({ yes: ["Buckley", "Burk", "Burton", "Delgaudio", "Kurtz", "Miller", "McGimsey", "Waters"], no: [], absent: ["York"] });
  });
});

describe("dates", () => {
  it("reads a weekday with no comma, and drops a garbled month", () => {
    expect(parseCopyTeste("At a business meeting of the Board of Supervisors held on Thursday July 18, 2019 at 5:00 p.m.").meeting_date).toBe("July 18, 2019");
    expect(parseCopyTeste("At a public hearing of the Board of Supervisors held on Tuesday, Mach 13, 2012 at 6:00 p.m.").meeting_date).toBeNull();
  });
});

describe("tally", () => {
  it("reads absent and abstaining members and a single named no", () => {
    const t = tally("Supervisors Briskman, Glass, and Turner - Yes; Supervisor Kershner - No; Supervisor Letourneau - Abstain; Chair Randall - Absent for the Vote");
    expect(t).toMatchObject({ yes: ["Briskman", "Glass", "Turner"], no: ["Kershner"], abstain: ["Letourneau"], absent: ["Randall"], other: [] });
  });

  it("reads columns written without spaces round the dash", () => {
    // SPMI-2018-0016, July 18, 2019.
    const t = tally("Supervisors Buffington, Higgins, Letourneau, Meyer, Saines, Umstattd, and Volpe - Yes; None-No; Vice Chairman Buona- Absent for the vote; Chairman Randall- Abstained");
    expect(t).toMatchObject({ yes: ["Buffington", "Higgins", "Letourneau", "Meyer", "Saines", "Umstattd", "Volpe"], no: [], absent: ["Buona"], abstain: ["Randall"], other: [] });
  });

  it("keeps a segment it cannot read rather than guessing", () => {
    expect(tally("Supervisors A and B - Yes; illegible").other).toEqual(["illegible"]);
  });
});
