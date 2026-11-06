// src/lib/dc-map/names.ts
//
// People's names as the map shows them: no middle initials ("Jeremy S.
// McPike" reads "Jeremy McPike"), a leading initial dropped when a first
// name follows ("C. Todd Gilbert" reads "Todd Gilbert"), a nickname used
// when the record gives only initials before it ("J.D. \"Danny\" Diggs"
// reads "Danny Diggs"). A name that is initials only before the surname
// ("A.C. Cordoza") is the name the member uses and stays.
//
// Two members' records carry an earlier surname, read from the General
// Assembly's own records on 2026-11-03:
//   * Senator Emily M. Jordan was Delegate Emily M. Brewer (House Clerk's
//     member history 9964: spouse Andrew Jordan; the Senate's member page
//     S116: born in Wyandot County, Ohio, married to Andrew Jordan, House
//     2018 to 2024). Gifts to "Brewer for Delegate - Emily" are the senator's.
//   * Delegate Ellen H. McLaughlin (LIS member H0350; House Clerk's member
//     history 10012) is "Ellen H. Campbell" in the database and in the 2025
//     member file.

const INITIAL = /^(?:[A-Z]\.)+$|^[A-Z]$/;

const FORMER: Record<string, { name: string; formerly: string }> = {
  "Virginia:5a61a2d0-c7df-4bf7-9ce8-cb54dffb760d": { name: "Emily Jordan", formerly: "Emily Brewer" },
  "Virginia:97679db1-da0a-4626-a90c-5bac37367cd2": { name: "Ellen McLaughlin", formerly: "Ellen Campbell" },
};

export function displayName(name: string, key?: string): string {
  if (key && FORMER[key]) return FORMER[key].name;
  const plain = name.replace(/\s+\(Virginia (?:candidate|legislator)\)$/, "").trim();
  const nick = plain.match(/"([^"]+)"/)?.[1];
  const tokens = plain.replace(/\s*"[^"]+"\s*/, " ").trim().split(/\s+/);
  // The surname and any suffix stay as written.
  const suffixAt = tokens.findIndex((t, i) => i > 0 && /^(?:Jr|Sr|II|III|IV)\.?$/.test(t));
  const end = suffixAt > 0 ? suffixAt - 1 : tokens.length - 1;
  const given = tokens.slice(0, end);
  const rest = tokens.slice(end);
  const words = given.filter((t) => !INITIAL.test(t));
  if (nick && !words.length) return [nick, ...rest].join(" ");
  if (!words.length) return plain.replace(/\s*"[^"]+"\s*/, " ").trim();
  return [...words, ...(nick ? [`"${nick}"`] : []), ...rest].join(" ").replace(/\s+,/, ",");
}

export function formerName(key: string): string | null {
  return FORMER[key]?.formerly ?? null;
}
