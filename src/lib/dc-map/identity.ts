// src/lib/dc-map/identity.ts
//
// Identity rules for the data center money map (docs/reports/data-center-map/
// PLAN.md, section 7). A wrong merge puts one person's money or vote on
// another person's name, so the rules are conservative:
//
//   1. Never match on last name alone, or on full name alone.
//   2. A merge needs a matching name plus a second, independent identifier.
//      Person: street address or ZIP from the filing, employer, or a role in
//      a document that also names a registered entity they serve.
//      Organization: SCC entity ID, or name plus registered agent or
//      principal office.
//   3. Nicknames (Mike/Michael, Bill/William) widen the name test only. They
//      are never the second identifier.
//   4. Different middle initials, or different suffixes, are different
//      people. A matching second identifier sends the pair to review (hold),
//      never to a merge.
//   5. Every decision is logged in dc_identity_merges. Hold is the default.
//
// decideIdentity() proposes a row in the shape of dc_identity_merges. A
// merge or distinct decision is written only with a reviewer's name; the
// table's constraints refuse it otherwise.

export type PersonRecord = {
  kind: "person";
  ref: string;
  name: string;
  address?: string | null;
  zip?: string | null;
  employer?: string | null;
  // entities the person serves, from documents that name both
  roleEntityRefs?: readonly string[];
};

export type OrganizationRecord = {
  kind: "organization";
  ref: string;
  name: string;
  sccId?: string | null;
  registeredAgent?: string | null;
  principalOffice?: string | null;
};

export type IdentityRecord = PersonRecord | OrganizationRecord;

export type IdentityDecision = {
  left_ref: string;
  right_ref: string;
  decision: "merge" | "distinct" | "hold";
  identifier_1: string | null;
  identifier_2: string | null;
  note: string;
};

export type ParsedName = {
  first: string | null;
  middle: string | null;
  last: string | null;
  suffix: string | null;
};

// Each group is one given name. A name matches another in its group.
const NICKNAME_GROUPS: readonly (readonly string[])[] = [
  ["michael", "mike", "mick", "mickey"],
  ["william", "bill", "billy", "will", "willie", "liam"],
  ["robert", "bob", "bobby", "rob", "robbie", "bert"],
  ["richard", "rick", "ricky", "dick", "rich"],
  ["charles", "chuck", "charlie", "chas"],
  ["james", "jim", "jimmy", "jamie"],
  ["john", "jack", "johnny", "jon"],
  ["joseph", "joe", "joey"],
  ["thomas", "tom", "tommy"],
  ["edward", "ed", "eddie", "ted", "ned"],
  ["anthony", "tony"],
  ["christopher", "chris"],
  ["daniel", "dan", "danny"],
  ["david", "dave"],
  ["donald", "don"],
  ["gregory", "greg"],
  ["jeffrey", "jeff"],
  ["kenneth", "ken", "kenny"],
  ["lawrence", "larry"],
  ["matthew", "matt"],
  ["nicholas", "nick"],
  ["patrick", "pat"],
  ["peter", "pete"],
  ["ronald", "ron"],
  ["samuel", "sam"],
  ["stephen", "steve", "steven"],
  ["timothy", "tim"],
  ["victor", "vic"],
  ["alexander", "alex"],
  ["andrew", "andy", "drew"],
  ["benjamin", "ben"],
  ["frederick", "fred"],
  ["gerald", "jerry"],
  ["harold", "hal"],
  ["henry", "hank"],
  ["margaret", "maggie", "peggy", "meg", "marge"],
  ["elizabeth", "liz", "beth", "betsy", "betty", "eliza"],
  ["katherine", "kathy", "kate", "katie", "kathryn", "catherine"],
  ["patricia", "pat", "patty", "tricia"],
  ["deborah", "debbie", "deb", "debra"],
  ["jennifer", "jen", "jenny"],
  ["susan", "sue", "susie"],
  ["kristen", "kris", "kristin"],
  ["juliet", "juli", "julie"],
  ["rebecca", "becky"],
  ["barbara", "barb"],
  ["virginia", "ginny"],
];

const SUFFIXES = new Set(["jr", "sr", "ii", "iii", "iv", "v"]);
const PREFIXES = new Set(["mr", "mrs", "ms", "miss", "dr", "hon", "rev"]);
const ORG_SUFFIXES = new Set(["llc", "inc", "incorporated", "corp", "corporation", "co", "company", "lp", "llp", "ltd", "pllc", "pc"]);

function clean(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[.]/g, "")
    .replace(/[^a-z0-9,'\- ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function parsePersonName(raw: string): ParsedName {
  let s = clean(raw);
  let suffix: string | null = null;
  // "Last, First Middle" unless the part after the comma is only a suffix
  const commaParts = s.split(",").map((p) => p.trim()).filter(Boolean);
  if (commaParts.length >= 2 && !SUFFIXES.has(commaParts[1])) {
    const rest = commaParts.slice(2).filter((p) => SUFFIXES.has(p));
    if (rest.length) suffix = rest[0];
    s = `${commaParts[1]} ${commaParts[0]}`;
  } else {
    s = commaParts.join(" ");
  }
  let tokens = s.split(" ").filter(Boolean);
  tokens = tokens.filter((t, i) => !(i === 0 && PREFIXES.has(t)));
  if (tokens.length && SUFFIXES.has(tokens[tokens.length - 1])) {
    suffix = suffix ?? tokens[tokens.length - 1];
    tokens = tokens.slice(0, -1);
  }
  if (tokens.length === 0) return { first: null, middle: null, last: null, suffix };
  if (tokens.length === 1) return { first: null, middle: null, last: tokens[0], suffix };
  return {
    first: tokens[0],
    middle: tokens.length > 2 ? tokens.slice(1, -1).join(" ") : null,
    last: tokens[tokens.length - 1],
    suffix,
  };
}

function nicknameKey(first: string): string {
  const group = NICKNAME_GROUPS.find((g) => g.includes(first));
  return group ? group[0] : first;
}

function firstNamesCompatible(a: string, b: string): boolean {
  if (a === b) return true;
  // pat is both patrick and patricia: any shared group is enough to widen
  return NICKNAME_GROUPS.some((g) => g.includes(a) && g.includes(b));
}

export type NameComparison =
  | { result: "incomplete" }
  | { result: "different"; reason: string }
  | { result: "conflict"; reason: string }
  | { result: "match"; key: string };

export function compareNames(a: string, b: string): NameComparison {
  const x = parsePersonName(a);
  const y = parsePersonName(b);
  if (!x.last || !y.last) return { result: "incomplete" };
  if (x.last !== y.last) return { result: "different", reason: "last names differ" };
  // a missing or one-letter first name leaves only the last name (rule 1)
  if (!x.first || !y.first || x.first.length < 2 || y.first.length < 2) return { result: "incomplete" };
  if (!firstNamesCompatible(x.first, y.first)) return { result: "different", reason: "first names differ" };
  if (x.suffix && y.suffix && x.suffix !== y.suffix) return { result: "conflict", reason: `suffixes differ (${x.suffix}, ${y.suffix})` };
  if (x.middle && y.middle && x.middle[0] !== y.middle[0]) {
    return { result: "conflict", reason: `middle initials differ (${x.middle[0]}, ${y.middle[0]})` };
  }
  return { result: "match", key: `${nicknameKey(x.first)} ${x.last}` };
}

const STREET_WORDS: Record<string, string> = {
  street: "st", avenue: "ave", road: "rd", drive: "dr", boulevard: "blvd", lane: "ln", court: "ct",
  place: "pl", parkway: "pkwy", highway: "hwy", suite: "ste", north: "n", south: "s", east: "e", west: "w",
};

export function normalizeAddress(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const s = clean(raw)
    .replace(/,/g, " ")
    .replace(/\bp\s*o\s+box\b/g, "po box")
    .split(" ")
    .filter(Boolean)
    .map((w) => STREET_WORDS[w] ?? w)
    .join(" ");
  return s || null;
}

export function normalizeZip(raw: string | null | undefined): string | null {
  const m = raw?.match(/\b(\d{5})(?:-\d{4})?\b/);
  return m ? m[1] : null;
}

export function normalizeOrgName(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const tokens = clean(raw)
    .replace(/,/g, " ")
    .replace(/\bl l c\b/g, "llc")
    .split(" ")
    .filter(Boolean);
  while (tokens.length > 1 && ORG_SUFFIXES.has(tokens[tokens.length - 1])) tokens.pop();
  const s = tokens.join(" ");
  return s || null;
}

// Second identifiers for a person, strongest first. Each is independent of
// the name.
function personIdentifiers(a: PersonRecord, b: PersonRecord): string[] {
  const found: string[] = [];
  const addrA = normalizeAddress(a.address);
  if (addrA && addrA === normalizeAddress(b.address)) found.push(`address:${addrA}`);
  const empA = normalizeOrgName(a.employer);
  if (empA && empA === normalizeOrgName(b.employer)) found.push(`employer:${empA}`);
  const shared = (a.roleEntityRefs ?? []).find((r) => (b.roleEntityRefs ?? []).includes(r));
  if (shared) found.push(`role:${shared}`);
  const zipA = normalizeZip(a.zip ?? a.address);
  if (zipA && zipA === normalizeZip(b.zip ?? b.address)) found.push(`zip:${zipA}`);
  return found;
}

function decidePerson(a: PersonRecord, b: PersonRecord): Omit<IdentityDecision, "left_ref" | "right_ref"> {
  const names = compareNames(a.name, b.name);
  if (names.result === "different") {
    return { decision: "distinct", identifier_1: null, identifier_2: null, note: names.reason };
  }
  if (names.result === "incomplete") {
    return { decision: "hold", identifier_1: null, identifier_2: null, note: "name test incomplete: last name alone never matches" };
  }
  const ids = personIdentifiers(a, b);
  if (names.result === "conflict") {
    return ids.length
      ? { decision: "hold", identifier_1: null, identifier_2: ids[0], note: `${names.reason}, but ${ids[0]} matches: review` }
      : { decision: "distinct", identifier_1: null, identifier_2: null, note: names.reason };
  }
  if (ids.length === 0) {
    return { decision: "hold", identifier_1: `name:${names.key}`, identifier_2: null, note: "name matches; no second identifier" };
  }
  return { decision: "merge", identifier_1: `name:${names.key}`, identifier_2: ids[0], note: `name and ${ids[0].split(":")[0]} match` };
}

function decideOrganization(a: OrganizationRecord, b: OrganizationRecord): Omit<IdentityDecision, "left_ref" | "right_ref"> {
  const sccA = a.sccId?.trim().toUpperCase() || null;
  const sccB = b.sccId?.trim().toUpperCase() || null;
  const nameA = normalizeOrgName(a.name);
  const nameB = normalizeOrgName(b.name);
  if (sccA && sccB) {
    if (sccA !== sccB) return { decision: "distinct", identifier_1: null, identifier_2: null, note: "SCC entity IDs differ" };
    // an SCC ID is unique to the entity; the names are logged as the second field
    return { decision: "merge", identifier_1: `scc:${sccA}`, identifier_2: `names:${nameA} | ${nameB}`, note: "SCC entity IDs match" };
  }
  if (!nameA || nameA !== nameB) {
    return { decision: "hold", identifier_1: null, identifier_2: null, note: "names differ and no SCC entity ID on both" };
  }
  const agentA = normalizeOrgName(a.registeredAgent);
  if (agentA && agentA === normalizeOrgName(b.registeredAgent)) {
    return { decision: "merge", identifier_1: `name:${nameA}`, identifier_2: `registered_agent:${agentA}`, note: "name and registered agent match" };
  }
  const officeA = normalizeAddress(a.principalOffice);
  if (officeA && officeA === normalizeAddress(b.principalOffice)) {
    return { decision: "merge", identifier_1: `name:${nameA}`, identifier_2: `principal_office:${officeA}`, note: "name and principal office match" };
  }
  return { decision: "hold", identifier_1: `name:${nameA}`, identifier_2: null, note: "name matches; no second identifier" };
}

export function decideIdentity(left: IdentityRecord, right: IdentityRecord): IdentityDecision {
  const refs = { left_ref: left.ref, right_ref: right.ref };
  if (left.kind !== right.kind) {
    return { ...refs, decision: "distinct", identifier_1: null, identifier_2: null, note: "a person and an organization" };
  }
  return left.kind === "person"
    ? { ...refs, ...decidePerson(left, right as PersonRecord) }
    : { ...refs, ...decideOrganization(left, right as OrganizationRecord) };
}
