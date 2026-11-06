// src/lib/dc-map/seats.ts
//
// Who held each local seat when they acted (PLAN.md section 10, the money
// view). The map fills an official's district when the official received
// the chosen payer's money in the window of a recorded action.
//
// Local seats are the districts whose lines cover part of Loudoun or Prince
// William on the counties' GIS: House 19 to 30 and Senate 29 to 33 under the
// 2021 plan, in force for the 2024 to 2026 sessions. House 10 and Senate 36
// touch the county line only (under 0.1% of their area) and are left out;
// the House Clerk lists House 10 as "County of Fairfax (part)".
//
// Delegates: each member's "service by session" table on the House Clerk's
// history site. Senators: the Senate's member directory; all five sat in
// the 2025 and 2026 sessions (LIS member files) and were elected in 2023
// for 2024 to 2027. Legislators key by the LIS member number on the roll: a
// member who changed chambers has one for each seat. Prince William's
// supervisors: the board listed on the county's Oct. 20, 2020 agenda, the term
// elected in 2019, and Weir, who voted on the Dec. 13, 2023 rezonings; his
// ELECT reports name the Gainesville District. Loudoun's supervisors: the same
// term, with who sat from the board's copy testes and each district from the
// member's own report to ELECT. The map draws each county's current lines; those
// boards were elected on the lines in force in 2019. Loudoun's Blue Ridge District
// has no current shape, so its seat is listed and not drawn. An earlier Loudoun
// term has no rows until the 2017 to 2019 ELECT folders give its districts.

export type SeatBody = "House" | "Senate" | "Supervisors";

export type Seat = {
  body: SeatBody;
  // As districts.json labels it: "HD 28", "SD 32", "Neabsco". A county
  // chair's is "At-large" and fills the county.
  district: string;
  county: "Loudoun" | "Prince William" | null;
  name: string;
  // The surname the map labels the seat with.
  last: string;
  // Legislators: LIS member number and the sessions held.
  member?: string;
  sessions?: number[];
  // County officials: the official key the vote records use, and the term.
  official_key?: string;
  from?: string;
  to?: string;
  url: string;
  accessed: string;
};

// "Rozia A. Henson, Jr." to "Henson"; two-word surnames are given.
const lastOf = (name: string) => name.replace(/,?\s+(?:Jr|Sr)\.?$/, "").split(/\s+/).pop()!;

const HOUSE = (member: string, name: string, district: number, sessions: number[], id: number, last = lastOf(name)): Seat => ({
  body: "House", district: `HD ${district}`, county: null, name, last, member, sessions,
  url: `https://history.house.virginia.gov/members/${id}`, accessed: "2026-11-03",
});
const SENATE = (member: string, name: string, district: number, sessions: number[], last = lastOf(name)): Seat => ({
  body: "Senate", district: `SD ${district}`, county: null, name, last, member, sessions,
  url: "https://apps.senate.virginia.gov/Senator/index.php", accessed: "2026-11-03",
});
const PWC_2020 = (key: string, name: string, district: string): Seat => ({
  body: "Supervisors", district, county: "Prince William", name, last: lastOf(name), official_key: `Prince William:${key}`, from: "2020-01-01", to: "2023-12-31",
  url: "https://eservice.pwcgov.org/documents/bocs/agendas/2020/1020/4-B.pdf", accessed: "2026-11-03",
});

// Candland and Weir held Gainesville in turn. The date between them only sorts their
// votes, which are a year apart. It is not the day the seat changed hands.
const PWC_GAINESVILLE = (key: string, name: string, from: string, to: string, url: string, accessed: string): Seat => ({
  body: "Supervisors", district: "Gainesville", county: "Prince William", name, last: lastOf(name), official_key: `Prince William:${key}`, from, to, url, accessed,
});
const LOUDOUN_2020 = (key: string, name: string, district: string): Seat => ({
  body: "Supervisors", district, county: "Loudoun", name, last: lastOf(name), official_key: `Loudoun:${key}`, from: "2020-01-01", to: "2023-12-31",
  url: "https://apps.elections.virginia.gov/SBE_CSV/CF/2023_12/", accessed: "2026-11-05",
});

export const SEATS: Seat[] = [
  HOUSE("H0365", "Rozia A. Henson, Jr.", 19, [2024, 2025, 2026], 10041),
  HOUSE("H0340", "Michelle Lopes Maldonado", 20, [2024, 2025, 2026], 10005),
  HOUSE("H0382", "Joshua E. Thomas", 21, [2024, 2025, 2026], 10022),
  HOUSE("H0373", "Ian T. Lovejoy", 22, [2024, 2025], 10023),
  HOUSE("H0297", "Elizabeth R. Guzman", 22, [2026], 9960),
  HOUSE("H0330", "Candi Mundon King", 23, [2024, 2025, 2026], 9991, "Mundon King"),
  HOUSE("H0404", "Margaret A. Franklin", 23, [2026], 10060),
  HOUSE("H0227", "Luke E. Torian", 24, [2024, 2025, 2026], 8678),
  HOUSE("H0343", "Briana D. Sewell", 25, [2024, 2025, 2026], 10007),
  HOUSE("H0381", "Kannan Srinivasan", 26, [2024], 10036),
  HOUSE("H0385", "JJ Singh", 26, [2025, 2026], 10050),
  HOUSE("H0380", "Atoosa R. Reaser", 27, [2024, 2025, 2026], 10029),
  HOUSE("H0301", "David A. Reid", 28, [2024, 2025, 2026], 9961),
  HOUSE("H0374", "Marty Martinez", 29, [2024, 2025, 2026], 10028),
  HOUSE("H0367", "Geary Higgins", 30, [2024, 2025], 10037),
  HOUSE("H0395", "John Chilton McAuliff", 30, [2026], 10071),
  SENATE("S0098", "Jeremy S. McPike", 29, [2024, 2025, 2026]),
  SENATE("S0126", "Danica A. Roem", 30, [2024, 2025, 2026]),
  SENATE("S0125", "Russet Perry", 31, [2024, 2025, 2026]),
  SENATE("S0133", "Kannan Srinivasan", 32, [2025, 2026]),
  SENATE("S0117", "Jennifer D. Carroll Foy", 33, [2024, 2025, 2026], "Carroll Foy"),
  PWC_2020("wheeler", "Ann B. Wheeler", "At-large"),
  PWC_2020("angry", "Victor S. Angry", "Neabsco"),
  PWC_2020("franklin", "Margaret Angela Franklin", "Woodbridge"),
  PWC_2020("lawson", "Jeanine M. Lawson", "Brentsville"),
  PWC_2020("vega", "Yesli Vega", "Coles"),
  PWC_2020("boddye", "Kenny A. Boddye", "Occoquan"),
  PWC_2020("bailey", "Andrea O. Bailey", "Potomac"),
  PWC_GAINESVILLE("candland", "Peter Candland", "2020-01-01", "2022-12-31", "https://eservice.pwcgov.org/documents/bocs/agendas/2020/1020/4-B.pdf", "2026-11-03"),
  PWC_GAINESVILLE("weir", "Bob Weir", "2023-01-01", "2023-12-31", "https://apps.elections.virginia.gov/SBE_CSV/CF/2023_12/", "2026-11-05"),
  LOUDOUN_2020("randall", "Phyllis Randall", "At-large"),
  LOUDOUN_2020("briskman", "Juli Briskman", "Algonkian"),
  LOUDOUN_2020("turner", "Mike Turner", "Ashburn"),
  LOUDOUN_2020("buffington", "Tony Buffington", "Blue Ridge"),
  LOUDOUN_2020("glass", "Sylvia Glass", "Broad Run"),
  LOUDOUN_2020("kershner", "Caleb Kershner", "Catoctin"),
  LOUDOUN_2020("letourneau", "Matt Letourneau", "Dulles"),
  LOUDOUN_2020("umstattd", "Kristen Umstattd", "Leesburg"),
  LOUDOUN_2020("saines", "Koran Saines", "Sterling"),
];

// The local seat an official held on a date: a legislator by LIS member
// number and session year, a county official by key and term. Null for a
// seat outside the two counties.
export function seatOf(official: { key: string; member?: string | null }, date: string | null | undefined): Seat | null {
  if (!date) return null;
  const year = Number(date.slice(0, 4));
  return SEATS.find((s) => (official.member && s.member === official.member && s.sessions?.includes(year))
    || (s.official_key === official.key && s.from! <= date && date <= s.to!)) ?? null;
}

export const SEAT_WORD: Record<SeatBody, string> = { House: "Delegate", Senate: "Senator", Supervisors: "Supervisor" };

// "District 28" for "HD 28" or "SD 28"; a supervisor district keeps its name.
export const districtWord = (district: string) => district.replace(/^[HS]D (\d+)$/, "District $1");

// "Delegate, District 28", "Supervisor, Neabsco District", "Chair at-large, Prince William".
export function seatLabel(s: Seat): string {
  if (s.body === "Supervisors") return s.district === "At-large" ? `Chair at-large, ${s.county}` : `Supervisor, ${s.district} District`;
  return `${SEAT_WORD[s.body]}, ${districtWord(s.district)}`;
}
