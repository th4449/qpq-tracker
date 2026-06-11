#!/usr/bin/env node

// scripts/ingest/seed-dark-money-conduits.js
//
// Seeds known dark money CONDUIT FOUNDATIONS into the QPQ database.
// These are organizations that GIVE money TO 501(c)(4) dark money
// spenders via IRS Schedule I grants. They are the upstream funding
// sources in the dark money chain.
//
// The script verifies each EIN against ProPublica Nonprofit Explorer
// at runtime, falls back to name search if the EIN is wrong, and
// upserts entities tagged with metadata.dark_money_conduit = true.
//
// After running this script, run propublica-schedule-i.js --type all
// to trace Schedule I grants from these conduits into the (c)(4)
// spender network.
//
// Usage:
//   node scripts/ingest/seed-dark-money-conduits.js              # seed all conduits
//   node scripts/ingest/seed-dark-money-conduits.js --dry-run     # preview without writing
//   node scripts/ingest/seed-dark-money-conduits.js --limit 5     # process first N
//   node scripts/ingest/seed-dark-money-conduits.js --skip-verify # skip ProPublica verification (use stored EINs as-is)
//
// Requires SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY in .env.local.

const { supabase, sleep, upsertEntity } = require("./_lib");

const args = process.argv.slice(2);
const DRY_RUN = args.includes("--dry-run");
const LIMIT = args.includes("--limit") ? parseInt(args[args.indexOf("--limit") + 1], 10) : null;
const OFFSET = args.includes("--offset") ? parseInt(args[args.indexOf("--offset") + 1], 10) : 0;
const SKIP_VERIFY = args.includes("--skip-verify");

const PP_BASE = "https://projects.propublica.org/nonprofits/api/v2";

// ── ProPublica API helpers ──────────────────────────────────────────

async function ppFetch(path) {
  const url = `${PP_BASE}${path}`;
  const r = await fetch(url, {
    headers: { "User-Agent": "QPQ-Tracker/1.0 (investigative-database; contact: kristofer@dekleptocracy.org)" },
  });
  if (!r.ok) {
    if (r.status === 429) {
      console.warn("  Rate limited — waiting 30 seconds...");
      await sleep(30000);
      return ppFetch(path);
    }
    throw new Error(`ProPublica ${r.status} for ${path}`);
  }
  await sleep(500); // polite pacing
  return r.json();
}

// Verify an EIN against ProPublica. Returns org data or null.
async function verifyEIN(ein) {
  try {
    const data = await ppFetch(`/organizations/${ein}.json`);
    if (!data || !data.organization) return null;
    return {
      name: data.organization.name,
      ein: String(data.organization.ein),
      city: data.organization.city,
      state: data.organization.state,
      ntee_code: data.organization.ntee_code,
      subsection_code: data.organization.subsection_code,
      ruling_date: data.organization.ruling_date,
      total_revenue: data.organization.income_amount,
      filings_count: (data.filings_with_data || []).length,
    };
  } catch (err) {
    return null;
  }
}

// Search ProPublica by name if EIN verification fails.
function normalizeName(name) {
  return (name || "")
    .toLowerCase()
    .replace(/\b(inc|llc|corp|ltd|co|the|of|for|and|in|on|to|a)\b/g, "")
    .replace(/[^a-z0-9 ]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

// Sanity check: does the ProPublica name for a "verified" EIN actually
// look like the organization we seeded? Without this, a wrong suspected
// EIN silently creates a mis-tagged entity under the WRONG name (this
// happened: EIN 814540235 resolved to "Informed Consent Action Network"
// but was seeded as Stand Together Trust with a Koch-network
// description). Token-overlap fuzzy match, concatenation-aware.
//
// Known acceptable alias: EIN 311640316 returns "Donor Advised
// Charitable Giving" — Schwab Charitable Fund's renamed legal entity
// (DAFgiving360).
const EIN_NAME_ALIASES = { "311640316": true };

function namesRoughlyMatch(seedName, searchName, ppName, ein) {
  if (EIN_NAME_ALIASES[String(ein)]) return true;
  const tok = (s) => normalizeName(s).split(" ").filter(w => w.length > 1);
  for (const candidate of [seedName, searchName].filter(Boolean)) {
    const a = tok(candidate);
    const b = tok(ppName);
    if (a.length === 0 || b.length === 0) continue;
    const aFlat = a.join("");
    const bFlat = b.join("");
    if (aFlat === bFlat || aFlat.includes(bFlat) || bFlat.includes(aFlat)) return true;
    const overlap = a.filter(w => b.includes(w)).length;
    if (overlap / a.length >= 0.6) return true;
  }
  return false;
}

async function searchByName(name) {
  try {
    const data = await ppFetch(`/search.json?q=${encodeURIComponent(name)}`);
    const results = data.organizations || [];
    if (results.length === 0) return null;

    const nameNorm = normalizeName(name);
    let best = null;
    let bestScore = 0;

    for (const r of results.slice(0, 10)) {
      const rNorm = normalizeName(r.name);
      let score = 0;

      if (rNorm === nameNorm) {
        return {
          name: r.name, ein: String(r.ein), city: r.city,
          state: r.state, ntee_code: r.ntee_code, score: "exact",
        };
      }
      if (rNorm.includes(nameNorm) || nameNorm.includes(rNorm)) score = 3;

      const nameWords = nameNorm.split(" ").filter(w => w.length > 2);
      const rWords = rNorm.split(" ").filter(w => w.length > 2);
      const overlap = nameWords.filter(w => rWords.includes(w)).length;
      const ratio = nameWords.length > 0 ? overlap / nameWords.length : 0;
      if (ratio > 0.6) score = Math.max(score, 2);

      if (score > bestScore) { bestScore = score; best = r; }
    }

    if (best && bestScore >= 2) {
      return {
        name: best.name, ein: String(best.ein), city: best.city,
        state: best.state, ntee_code: best.ntee_code,
        score: bestScore === 3 ? "substring" : "word_overlap",
      };
    }
    return null;
  } catch (err) {
    console.warn(`  Name search failed for "${name}": ${err.message}`);
    return null;
  }
}

// ── Master list of known dark money conduit foundations ──────────────
//
// Sources for this list include investigative reporting from ProPublica,
// OpenSecrets, Sludge, the Campaign Legal Center, the Brennan Center for
// Justice, and the Center for Media and Democracy. EINs are suspected
// and verified at runtime against ProPublica.
//
// Structure:
//   name         — legal name of the organization
//   suspected_ein — EIN from research (verified at runtime)
//   search_name  — alternative search name if the legal name is hard to match
//   category     — conservative | liberal | bipartisan | daf
//   description  — what the org does in the dark money ecosystem
//   tier         — 1 (major known conduit), 2 (significant), 3 (secondary)

const CONDUIT_FOUNDATIONS = [

  // ═══════════════════════════════════════════════════════════════════
  // CONSERVATIVE CONDUITS
  // ═══════════════════════════════════════════════════════════════════

  // Tier 1 — Major conservative dark money conduits
  {
    name: "DonorsTrust",
    suspected_ein: "522166327",
    category: "conservative",
    tier: 1,
    description: "Donor-advised fund described as the dark money ATM of the conservative movement. Has channeled over $1 billion to conservative nonprofits since 1999. Schedule I filings list hundreds of grantee organizations including major (c)(4) advocacy groups.",
  },
  {
    name: "Donors Capital Fund",
    suspected_ein: "541934032",
    category: "conservative",
    tier: 1,
    description: "Sister organization of DonorsTrust for grants over $1 million. Handles the largest anonymous conservative donations. Together with DonorsTrust, the primary vehicle for anonymous conservative political giving.",
  },
  {
    name: "Charles Koch Foundation",
    suspected_ein: "480918408",
    search_name: "Charles Koch",
    category: "conservative",
    tier: 1,
    description: "Koch network foundation. Funds free-market think tanks and advocacy organizations including Americans for Prosperity, LIBRE Initiative, and other (c)(4)s in the Koch political network.",
  },
  {
    name: "Charles Koch Institute",
    suspected_ein: "274022703",
    require_ein: true, // renamed to Stand Together Trust; name search would mis-match
    category: "conservative",
    tier: 1,
    description: "Koch network policy and advocacy institute. Funds research and advocacy organizations in the Koch political network. Works alongside Charles Koch Foundation to fund (c)(4) advocacy groups.",
  },
  {
    name: "Stand Together Trust",
    // Original suspected_ein 814540235 was WRONG — it belongs to
    // Informed Consent Action Network. Corrected EIN verified via
    // ProPublica search June 2026: Stand Together Trust, Arlington VA.
    suspected_ein: "463508366",
    require_ein: true, // name search once matched an unrelated "Stand Together" in WA
    category: "conservative",
    tier: 1,
    description: "Formerly the Seminar Network, the Koch donor network coordination hub. Funds conservative advocacy organizations and (c)(4)s across the Koch network. Central node in conservative dark money infrastructure.",
  },
  {
    name: "Freedom Partners Chamber of Commerce",
    suspected_ein: "454411556",
    require_ein: true, // name search once matched unrelated "Freedom School Partners Inc"
    category: "conservative",
    tier: 1,
    description: "Koch network 501(c)(6) business league that served as primary funding vehicle for Koch political network. Distributed hundreds of millions to conservative (c)(4)s before restructuring.",
  },

  // Tier 2 — Major conservative foundations
  {
    name: "Lynde and Harry Bradley Foundation",
    // Original suspected_ein 390921261 did not resolve; corrected EIN
    // verified via ProPublica search June 2026 (Milwaukee, WI).
    suspected_ein: "396037928",
    require_ein: true, // name search once matched an unrelated CA "Bradley Foundation"
    category: "conservative",
    tier: 1,
    description: "Milwaukee-based conservative foundation with $900M+ endowment. Major funder of Heritage Foundation, Federalist Society, American Enterprise Institute, and state-level (c)(4) advocacy groups.",
  },
  {
    name: "Sarah Scaife Foundation",
    suspected_ein: "250445943",
    category: "conservative",
    tier: 2,
    description: "Scaife family foundation. Historical funder of conservative think tanks and advocacy organizations. Funded Heritage Foundation, Cato Institute, and state policy network groups.",
  },
  {
    name: "Searle Freedom Trust",
    suspected_ein: "366019510",
    category: "conservative",
    tier: 2,
    description: "Libertarian-conservative foundation. Funds free-market policy organizations and (c)(4) advocacy groups including Americans for Prosperity Foundation and state-level organizations.",
  },
  {
    name: "Mercer Family Foundation",
    suspected_ein: "208827883",
    require_ein: true, // three unrelated "Mercer Family Foundation"s exist — never name-match
    category: "conservative",
    tier: 2,
    description: "Robert and Rebekah Mercer family foundation. Major funder of Breitbart, Government Accountability Institute, and conservative (c)(4) advocacy organizations.",
  },
  {
    name: "National Christian Foundation",
    suspected_ein: "581493949",
    search_name: "National Christian Foundation",
    category: "conservative",
    tier: 1,
    description: "One of the largest donor-advised fund sponsors in the US. Has channeled billions to conservative and religious advocacy organizations including (c)(4) groups active in politics.",
  },
  {
    name: "Richard and Helen DeVos Foundation",
    // Original suspected_ein 386087665 was WRONG — it belongs to the
    // Matilda R Wilson Fund. Corrected EIN verified via ProPublica
    // search June 2026 (Grand Rapids, MI).
    suspected_ein: "456659303",
    require_ein: true, // name search once matched Daniel & Pamella Devos Foundation
    category: "conservative",
    tier: 2,
    description: "DeVos family foundation. Funds school choice, free-market, and conservative advocacy organizations. Connected to Amway fortune and conservative political network.",
  },
  {
    name: "Ed Uihlein Family Foundation",
    // Original suspected_ein 364467909 did not resolve; corrected EIN
    // verified via ProPublica search June 2026 (Lake Forest, IL).
    suspected_ein: "205723621",
    require_ein: true, // name search once matched David V Uihlein Foundation
    category: "conservative",
    tier: 2,
    description: "Uline shipping fortune. Major funder of conservative and Republican-aligned (c)(4) advocacy groups. Richard and Elizabeth Uihlein are top conservative political donors.",
  },
  {
    name: "Adolph Coors Foundation",
    suspected_ein: "846043380",
    search_name: "Coors Foundation",
    category: "conservative",
    tier: 2,
    description: "Coors brewing family foundation. Historical funder of Heritage Foundation, Federalist Society, and conservative advocacy infrastructure.",
  },
  {
    name: "John M Olin Foundation",
    suspected_ein: "136025258",
    require_ein: true, // dissolved 2005, not on ProPublica; name search once matched Milt Olin Foundation
    category: "conservative",
    tier: 2,
    description: "Major historical funder of conservative legal and policy infrastructure. Funded Federalist Society founding, law and economics programs, and conservative think tanks. Spent down endowment by 2005 but grants shaped current network.",
  },
  {
    name: "85 Fund",
    // Original suspected_ein 843439792 did not resolve; corrected EIN
    // verified via ProPublica search June 2026 ("The 85 Fund").
    suspected_ein: "202466871",
    require_ein: true,
    category: "conservative",
    tier: 1,
    description: "Leonard Leo-linked dark money hub. Renamed from Judicial Education Project. Funnels money to conservative judicial and policy advocacy (c)(4)s including Judicial Crisis Network and Concord Fund.",
  },
  {
    name: "Concord Fund",
    suspected_ein: "475765957",
    search_name: "Concord Fund",
    category: "conservative",
    tier: 1,
    description: "Formerly Judicial Crisis Network. Leonard Leo-linked (c)(4) that received $17M anonymous donation to support Brett Kavanaugh confirmation. Major conservative judicial advocacy dark money group.",
  },
  {
    name: "Wellspring Committee",
    suspected_ein: "272885084",
    search_name: "Wellspring Committee",
    category: "conservative",
    tier: 2,
    description: "Conservative dark money conduit linked to Koch and Leonard Leo networks. Received and distributed tens of millions to conservative (c)(4)s before dissolving.",
  },
  {
    name: "Heritage Foundation",
    suspected_ein: "520629708",
    category: "conservative",
    tier: 2,
    description: "Conservative think tank and policy organization. While primarily a policy shop, also makes grants to aligned (c)(4) advocacy organizations. Project 2025 coordinator.",
  },

  // ═══════════════════════════════════════════════════════════════════
  // LIBERAL / PROGRESSIVE CONDUITS
  // ═══════════════════════════════════════════════════════════════════

  // Tier 1 — Arabella Advisors network
  {
    name: "Sixteen Thirty Fund",
    suspected_ein: "264486735",
    category: "liberal",
    tier: 1,
    description: "Arabella Advisors-managed 501(c)(4). The largest liberal dark money conduit. Reported over $400 million in a single cycle. Funds progressive advocacy campaigns and pop-up organizations.",
  },
  {
    name: "New Venture Fund",
    suspected_ein: "205806345",
    category: "liberal",
    tier: 1,
    description: "Arabella Advisors-managed 501(c)(3). The largest Arabella entity by revenue. Fiscal sponsor for hundreds of progressive projects. Grants to (c)(4) advocacy organizations.",
  },
  {
    name: "Hopewell Fund",
    suspected_ein: "474541679",
    category: "liberal",
    tier: 1,
    description: "Arabella Advisors-managed 501(c)(3). Newer addition to the Arabella network. Fiscal sponsor for progressive projects and grants to (c)(4) advocacy groups.",
  },
  {
    name: "Windward Fund",
    suspected_ein: "475765957",
    search_name: "Windward Fund",
    category: "liberal",
    tier: 1,
    description: "Arabella Advisors-managed 501(c)(3). Part of the Arabella dark money network. Fiscal sponsor for progressive advocacy projects.",
  },
  {
    name: "North Fund",
    suspected_ein: "844765498",
    category: "liberal",
    tier: 1,
    description: "Arabella Advisors-managed 501(c)(4). Newest Arabella entity, created to handle (c)(4) political advocacy work. Complements the Sixteen Thirty Fund.",
  },

  // Tier 1 — Other major liberal conduits
  {
    name: "Tides Foundation",
    suspected_ein: "510198509",
    category: "liberal",
    tier: 1,
    description: "Major progressive fiscal sponsor and grantmaker. Routes hundreds of millions annually to progressive nonprofits and (c)(4) advocacy organizations. One of the oldest progressive dark money conduits.",
  },
  {
    name: "Tides Center",
    suspected_ein: "943213100",
    search_name: "Tides Center",
    category: "liberal",
    tier: 2,
    description: "Sister organization of Tides Foundation. Fiscal sponsor for progressive nonprofit projects. Provides administrative infrastructure for advocacy organizations.",
  },
  {
    name: "Open Society Foundations",
    suspected_ein: "137029285",
    search_name: "Open Society",
    category: "liberal",
    tier: 1,
    description: "George Soros philanthropy network. $1.2B+ annual spending on democracy, justice, and governance. Funds progressive (c)(4) advocacy organizations globally and domestically.",
  },
  {
    name: "Open Society Policy Center",
    suspected_ein: "522301655",
    search_name: "Open Society Policy",
    category: "liberal",
    tier: 1,
    description: "501(c)(4) arm of the Soros network. Conducts and funds lobbying and political advocacy. Complements the Open Society Foundations' (c)(3) grantmaking.",
  },
  {
    name: "Ford Foundation",
    suspected_ein: "131684331",
    category: "liberal",
    tier: 2,
    description: "$16B+ endowment. One of the largest foundations in the US. Funds progressive advocacy organizations, civil rights groups, and some (c)(4) entities working on democracy and governance.",
  },
  {
    name: "Sea Change Foundation",
    suspected_ein: "262840159",
    search_name: "Sea Change Foundation",
    category: "liberal",
    tier: 2,
    description: "Major climate advocacy dark money conduit. Funded by anonymous donors, grants to climate-focused (c)(4) organizations. Investigated by Senate Republicans for potential foreign funding connections.",
  },
  {
    name: "Energy Foundation",
    suspected_ein: "943126848",
    category: "liberal",
    tier: 2,
    description: "Major climate and energy policy funder. Grants to clean energy and climate advocacy organizations including (c)(4) groups. Key node in the environmental advocacy funding network.",
  },
  {
    name: "Rockefeller Brothers Fund",
    suspected_ein: "131760106",
    search_name: "Rockefeller Brothers",
    category: "liberal",
    tier: 2,
    description: "Rockefeller family foundation. Funds democratic governance, climate, and peacebuilding advocacy. Grants to (c)(4) organizations working on climate and democracy issues.",
  },
  {
    name: "Silicon Valley Community Foundation",
    suspected_ein: "205205488",
    search_name: "Silicon Valley Community",
    category: "liberal",
    tier: 2,
    description: "One of the largest community foundations in the US. DAF sponsor used by tech billionaires. Grants to political advocacy organizations on both sides but leans progressive.",
  },
  {
    name: "MacArthur Foundation",
    suspected_ein: "237093598",
    search_name: "MacArthur Foundation",
    category: "liberal",
    tier: 2,
    description: "John D. and Catherine T. MacArthur Foundation. $14.5B+ endowment. Funds criminal justice reform, climate, and democracy advocacy. Some grants to (c)(4) advocacy organizations.",
  },

  // ═══════════════════════════════════════════════════════════════════
  // BIPARTISAN / MAJOR DONOR-ADVISED FUNDS
  // ═══════════════════════════════════════════════════════════════════

  {
    name: "Schwab Charitable Fund",
    suspected_ein: "311640316",
    category: "daf",
    tier: 1,
    description: "One of the largest DAF sponsors in the US. Channels billions annually including to political (c)(4) organizations on both sides. Donor anonymity makes this a major dark money conduit.",
  },
  {
    name: "Fidelity Investments Charitable Gift Fund",
    suspected_ein: "110303001",
    search_name: "Fidelity Charitable",
    category: "daf",
    tier: 1,
    description: "The largest DAF sponsor in the US by total grants. Billions in annual grantmaking. Used by donors across the political spectrum to make anonymous grants to (c)(4) advocacy groups.",
  },
  {
    name: "National Philanthropic Trust",
    suspected_ein: "237825575", // corrected Jun 10 2026 via ProPublica search (was 232339646, NOT_FOUND),
    search_name: "National Philanthropic Trust",
    category: "daf",
    tier: 2,
    description: "Independent DAF sponsor. Billions in assets under management. Used for anonymous giving to political nonprofits. Growing share of dark money flows through independent DAF sponsors.",
  },
  {
    name: "Vanguard Charitable Endowment Program",
    suspected_ein: "232888152",
    search_name: "Vanguard Charitable",
    category: "daf",
    tier: 2,
    description: "Major DAF sponsor affiliated with Vanguard. Significant dark money flows through Vanguard DAFs to (c)(4) political advocacy organizations on both sides.",
  },
  {
    name: "Goldman Sachs Philanthropy Fund",
    suspected_ein: "133561063", // EIN UNVERIFIED Jun 10 2026 — no ProPublica result — verify legal name,
    search_name: "Goldman Sachs Philanthropy",
    category: "daf",
    tier: 2,
    description: "Wall Street DAF sponsor. Used by Goldman Sachs executives and clients for anonymous charitable giving including to political nonprofits.",
  },
  {
    name: "BNY Mellon Charitable Gift Fund",
    suspected_ein: "300748315", // corrected Jun 10 2026 via ProPublica search (was 134217233, NOT_FOUND),
    search_name: "BNY Mellon Charitable",
    category: "daf",
    tier: 3,
    description: "Bank of New York Mellon DAF program. Used for anonymous giving to political and advocacy nonprofits.",
  },
  {
    name: "Morgan Stanley Global Impact Funding Trust",
    suspected_ein: "463745464", // EIN UNVERIFIED Jun 10 2026 — candidates 527082731 / 833051191,
    search_name: "Morgan Stanley Global Impact",
    category: "daf",
    tier: 3,
    description: "Morgan Stanley DAF program. Growing DAF platform used for anonymous giving including to political advocacy organizations.",
  },

  // ═══════════════════════════════════════════════════════════════════
  // ADDITIONAL CONDUITS — IDENTIFIED THROUGH INVESTIGATIONS
  // ═══════════════════════════════════════════════════════════════════

  {
    name: "Americans for Prosperity Foundation",
    suspected_ein: "521527294",
    search_name: "Americans for Prosperity",
    category: "conservative",
    tier: 2,
    description: "Koch network (c)(3) foundation arm. Funds the Americans for Prosperity (c)(4). Key node in the Koch political spending infrastructure.",
  },
  // NOTE: a previous "Donors Trust" entry with suspected_ein 541934032 was
  // removed here — that EIN belongs to Donors Capital Fund Inc (already in
  // this list as "Donors Capital Fund"), and DonorsTrust itself (EIN
  // 52-2166327) is the first entry above. Verified against ProPublica
  // by scripts/ingest/verify-conduit-eins.js.
  {
    name: "Claude R Lambe Charitable Foundation",
    suspected_ein: "480966258", // EIN UNVERIFIED Jun 10 2026 — spent down/terminated — likely remove,
    search_name: "Lambe Foundation",
    category: "conservative",
    tier: 2,
    description: "Koch family foundation (Claude Lambe was a Koch Industries co-owner). Funded conservative advocacy organizations before spending down.",
  },
  {
    name: "American Enterprise Institute",
    suspected_ein: "530218495", // corrected Jun 10 2026 via ProPublica search (was 530220910, NOT_FOUND),
    search_name: "American Enterprise Institute",
    category: "conservative",
    tier: 3,
    description: "Conservative think tank. While primarily a policy research organization, also makes grants and serves as a conduit for conservative policy advocacy funding.",
  },
  {
    name: "Federalist Society",
    suspected_ein: "363235550",
    search_name: "Federalist Society",
    category: "conservative",
    tier: 2,
    description: "Conservative legal society. Central node in the conservative judicial appointment network. Receives and channels funding for judicial advocacy campaigns.",
  },
  {
    name: "League of Conservation Voters",
    suspected_ein: "521733698", // corrected Jun 10 2026 via ProPublica search (was 521733763, NOT_FOUND),
    search_name: "League of Conservation Voters",
    category: "liberal",
    tier: 2,
    description: "Environmental advocacy 501(c)(4). Both receives and channels dark money for climate and environmental election campaigns.",
  },
  {
    name: "Center for American Progress Action Fund",
    suspected_ein: "300192708", // corrected Jun 10 2026 via ProPublica search (was 300486986, NOT_FOUND),
    search_name: "Center American Progress Action",
    category: "liberal",
    tier: 2,
    description: "Progressive 501(c)(4) advocacy organization. Receives foundation grants and channels funding for progressive policy advocacy. Connected to Democratic policy infrastructure.",
  },
  {
    name: "Wyss Foundation",
    suspected_ein: "562199886", // EIN UNVERIFIED Jun 10 2026 — candidates 251823874 / 931010019,
    search_name: "Wyss Foundation",
    category: "liberal",
    tier: 1,
    description: "Hansjorg Wyss family foundation. Major funder of progressive dark money network. Funded Sixteen Thirty Fund, New Venture Fund, and other Arabella entities. Over $400M in grants to progressive advocacy.",
  },
  {
    name: "Bauman Family Foundation",
    suspected_ein: "521627791", // EIN UNVERIFIED Jun 10 2026 — candidates 133119290 / 203652113,
    search_name: "Bauman Foundation",
    category: "liberal",
    tier: 3,
    description: "Progressive family foundation. Funds democracy reform, environmental, and civil liberties advocacy organizations including (c)(4) groups.",
  },
  {
    name: "William and Flora Hewlett Foundation",
    suspected_ein: "941655673",
    search_name: "Hewlett Foundation",
    category: "liberal",
    tier: 2,
    description: "Major foundation ($13B+ endowment). Funds climate, education, and democracy advocacy. Makes grants to (c)(4) organizations working on climate and governance issues.",
  },
  {
    name: "David and Lucile Packard Foundation",
    suspected_ein: "942278431",
    search_name: "Packard Foundation",
    category: "liberal",
    tier: 2,
    description: "Major foundation ($8B+ endowment). Funds climate, ocean conservation, and reproductive health advocacy. Grants to (c)(4) organizations in environmental and health policy.",
  },
  {
    name: "Bloomberg Philanthropies",
    suspected_ein: "205765570", // EIN UNVERIFIED Jun 10 2026 — no ProPublica result — verify legal name,
    search_name: "Bloomberg Philanthropies",
    category: "liberal",
    tier: 1,
    description: "Michael Bloomberg charitable organization. Funds gun control, climate, and public health advocacy. Major funder of Everytown for Gun Safety and climate (c)(4)s.",
  },
  {
    name: "Emerson Collective",
    suspected_ein: "900789647", // EIN UNVERIFIED Jun 10 2026 — LLC, not a 990 filer — likely remove,
    search_name: "Emerson Collective",
    category: "liberal",
    tier: 2,
    description: "Laurene Powell Jobs organization. Structured as an LLC (not a foundation), funds progressive advocacy including immigration, education, and climate through both (c)(3) and (c)(4) channels.",
  },
  {
    name: "Pierre Omidyar Network",
    suspected_ein: "262342157", // EIN UNVERIFIED Jun 10 2026 — LLC/network, verify 990 filer entity,
    search_name: "Omidyar Network",
    category: "liberal",
    tier: 2,
    description: "eBay founder Pierre Omidyar philanthropy. Funds democracy, governance, and digital rights advocacy. Makes grants to (c)(4) organizations working on media and democracy.",
  },
  {
    name: "Arnold Ventures",
    suspected_ein: "811868219", // EIN UNVERIFIED Jun 10 2026 — LLC since 2019 — likely remove or use Laura and John Arnold Foundation,
    search_name: "Arnold Ventures",
    category: "bipartisan",
    tier: 2,
    description: "Laura and John Arnold philanthropy. Funds criminal justice, health, and education reform across partisan lines. Makes grants to both progressive and conservative advocacy organizations.",
  },
];

// ── Metadata tagging ───────────────────────────────────────────────
//
// Conduit tag conventions (do not change without checking consumers):
//   metadata.dark_money_conduit = "true"   — all seeded conduits
//   metadata.conduit_category   = category — conservative | liberal | bipartisan | daf
//   metadata.conduit_candidate  = "true"   — DAF sponsors only (grants need
//                                            extra review before entity creation)
//   metadata.entity_source      = "dark_money_conduit_seed"
//
// NEVER write metadata.dark_money_filer here — that tag is reserved for
// organizations that actually filed FEC Form 5/9 (see 089_dark_money_schema
// and fec-dark-money ingestion). A conduit foundation is not an FEC filer.
function buildConduitTags(f, verifiedEIN, matchMethod, ppData) {
  return {
    ein: verifiedEIN,
    ein_source: matchMethod,
    dark_money_conduit: "true",
    conduit_category: f.category,
    conduit_tier: f.tier,
    ...(f.category === "daf" ? { conduit_candidate: "true" } : {}),
    entity_source: "dark_money_conduit_seed",
    ...(ppData ? {
      pp_ntee_code: ppData.ntee_code,
      pp_state: ppData.state,
      pp_subsection: ppData.subsection_code,
    } : {}),
  };
}

// ── Main processing ─────────────────────────────────────────────────

async function main() {
  console.log("╔════════════════════════════════════════════════════════════════╗");
  console.log("║   Dark Money Conduit Foundations — Seed Script                ║");
  console.log("╠════════════════════════════════════════════════════════════════╣");
  console.log(`║   Started: ${new Date().toISOString().padEnd(50)}║`);
  if (DRY_RUN) console.log("║   Mode: --dry-run (preview only)                              ║");
  if (SKIP_VERIFY) console.log("║   Mode: --skip-verify (use suspected EINs as-is)              ║");
  if (LIMIT) console.log(`║   Limit: ${String(LIMIT).padEnd(52)}║`);
  console.log(`║   Total conduits in list: ${String(CONDUIT_FOUNDATIONS.length).padEnd(36)}║`);
  console.log("╚════════════════════════════════════════════════════════════════╝\n");

  let foundations = [...CONDUIT_FOUNDATIONS];
  if (OFFSET) foundations = foundations.slice(OFFSET);
  if (LIMIT) foundations = foundations.slice(0, LIMIT);

  const stats = {
    total: foundations.length,
    verified: 0,
    name_matched: 0,
    not_found: 0,
    already_exists: 0,
    created: 0,
    updated: 0,
    errors: 0,
  };

  const results = [];

  for (let i = 0; i < foundations.length; i++) {
    const f = foundations[i];
    const label = `[${i + 1}/${foundations.length}]`;
    console.log(`${label} ${f.name} (${f.category}, tier ${f.tier})`);

    let verifiedEIN = null;
    let verifiedName = null;
    let matchMethod = null;
    let ppData = null;

    if (SKIP_VERIFY && f.suspected_ein) {
      // Trust the suspected EIN without verification
      verifiedEIN = f.suspected_ein;
      verifiedName = f.name;
      matchMethod = "unverified";
      console.log(`  Using unverified EIN: ${verifiedEIN}`);
    } else if (f.suspected_ein) {
      // Step 1: Try to verify the suspected EIN
      console.log(`  Verifying EIN ${f.suspected_ein}...`);
      ppData = await verifyEIN(f.suspected_ein);

      // Guard: an EIN that resolves to a DIFFERENT organization is a
      // wrong EIN, not a verification. Fall back to name search.
      if (ppData && !namesRoughlyMatch(f.name, f.search_name, ppData.name, ppData.ein)) {
        console.log(`  EIN ${f.suspected_ein} resolves to "${ppData.name}" which does not match "${f.name}" — wrong EIN, falling back to name search`);
        ppData = null;
      }

      if (ppData) {
        verifiedEIN = ppData.ein;
        verifiedName = ppData.name;
        matchMethod = "ein_verified";
        console.log(`  Verified: ${ppData.name} (${ppData.city || "?"}, ${ppData.state || "?"}) — ${ppData.filings_count} filings`);
        stats.verified++;
      } else if (f.require_ein) {
        // Names too ambiguous to auto-match — never fall back to name
        // search for this entry (see comments in the conduit list).
        console.log(`  EIN not found on ProPublica and require_ein is set — skipping (manual EIN research needed)`);
        stats.not_found++;
        results.push({ ...f, status: "not_found" });
        continue;
      } else {
        // EIN didn't resolve — try name search
        console.log(`  EIN not found on ProPublica — searching by name...`);
        const searchTerm = f.search_name || f.name;
        const nameResult = await searchByName(searchTerm);

        if (nameResult) {
          verifiedEIN = nameResult.ein;
          verifiedName = nameResult.name;
          matchMethod = `name_search_${nameResult.score}`;
          console.log(`  Found: ${nameResult.name} (EIN ${nameResult.ein}) [${nameResult.score}]`);
          stats.name_matched++;
        } else {
          console.log(`  Not found on ProPublica`);
          stats.not_found++;
          results.push({ ...f, status: "not_found" });
          continue;
        }
      }
    } else if (f.require_ein) {
      console.log(`  No suspected EIN and require_ein is set — skipping (manual EIN research needed)`);
      stats.not_found++;
      results.push({ ...f, status: "not_found" });
      continue;
    } else {
      // No suspected EIN — search by name only
      const searchTerm = f.search_name || f.name;
      console.log(`  Searching by name: "${searchTerm}"...`);
      const nameResult = await searchByName(searchTerm);

      if (nameResult) {
        verifiedEIN = nameResult.ein;
        verifiedName = nameResult.name;
        matchMethod = `name_search_${nameResult.score}`;
        console.log(`  Found: ${nameResult.name} (EIN ${nameResult.ein}) [${nameResult.score}]`);
        stats.name_matched++;
      } else {
        console.log(`  Not found on ProPublica`);
        stats.not_found++;
        results.push({ ...f, status: "not_found" });
        continue;
      }
    }

    // Check if entity already exists in QPQ — find by EIN FIRST
    // (external_ids->>ein or metadata->>ein), then internal_key.
    // This makes the seed idempotent: re-runs merge tags into the
    // existing row instead of creating duplicates.
    const internalKey = `irs990_ein_${verifiedEIN}`;
    const { data: existing } = await supabase
      .from("entities")
      .select("id, name, metadata, external_ids")
      .or(`external_ids->>ein.eq.${verifiedEIN},metadata->>ein.eq.${verifiedEIN},external_ids->>internal_key.eq.${internalKey}`)
      .limit(1);

    if (existing && existing.length > 0) {
      const ex = existing[0];
      const meta = ex.metadata || {};
      console.log(`  Already in QPQ: "${ex.name}" (id: ${ex.id.slice(0, 8)}...)`);

      // MERGE the conduit tags into the existing metadata (never replace
      // wholesale — other ingest scripts store their own keys here).
      const tags = buildConduitTags(f, verifiedEIN, matchMethod, ppData);
      const mergedMeta = { ...meta, ...tags };
      const mergedExt = { ...(ex.external_ids || {}), ein: verifiedEIN };
      if (!mergedExt.internal_key) mergedExt.internal_key = internalKey;

      const needsUpdate = Object.keys(tags).some(
        (k) => JSON.stringify(meta[k]) !== JSON.stringify(tags[k])
      ) || (ex.external_ids || {}).ein !== verifiedEIN;

      if (needsUpdate && !DRY_RUN) {
        const { error: updErr } = await supabase.from("entities").update({
          metadata: mergedMeta,
          external_ids: mergedExt,
        }).eq("id", ex.id);
        if (updErr) {
          console.warn(`  Update failed: ${updErr.message}`);
          stats.errors++;
        } else {
          console.log(`  Tagged as dark_money_conduit (merged metadata)`);
          stats.updated++;
        }
      } else if (needsUpdate && DRY_RUN) {
        console.log(`  Would merge conduit tags into existing entity`);
        stats.updated++;
      } else {
        stats.already_exists++;
      }

      results.push({ ...f, ein: verifiedEIN, ppName: verifiedName, matchMethod, status: "exists", entityId: ex.id });
      continue;
    }

    // Create new entity
    if (DRY_RUN) {
      console.log(`  Would create: ${verifiedName || f.name} (EIN ${verifiedEIN})`);
      results.push({ ...f, ein: verifiedEIN, ppName: verifiedName, matchMethod, status: "would_create" });
      continue;
    }

    try {
      const entityId = await upsertEntity({
        name: verifiedName || f.name,
        type: "organization",
        description: f.description,
        internal_key: internalKey,
        metadata: buildConduitTags(f, verifiedEIN, matchMethod, ppData),
        external_ids: {
          ein: verifiedEIN,
        },
      });

      if (entityId) {
        console.log(`  Created entity: ${entityId.slice(0, 8)}...`);
        stats.created++;
        results.push({ ...f, ein: verifiedEIN, ppName: verifiedName, matchMethod, status: "created", entityId });
      } else {
        console.warn(`  Failed to create entity`);
        stats.errors++;
        results.push({ ...f, ein: verifiedEIN, ppName: verifiedName, matchMethod, status: "error" });
      }
    } catch (err) {
      console.error(`  Error creating entity: ${err.message}`);
      stats.errors++;
      results.push({ ...f, ein: verifiedEIN, status: "error", error: err.message });
    }
  }

  // ── Summary ───────────────────────────────────────────────────────
  console.log("\n════════════════════════════════════════════════════════════════");
  console.log("  SUMMARY");
  console.log("════════════════════════════════════════════════════════════════");
  console.log(`  Total in list:      ${stats.total}`);
  console.log(`  EINs verified:      ${stats.verified}`);
  console.log(`  Name-matched:       ${stats.name_matched}`);
  console.log(`  Not found:          ${stats.not_found}`);
  console.log(`  Already in QPQ:     ${stats.already_exists}`);
  console.log(`  Tagged as conduit:  ${stats.updated}`);
  console.log(`  Newly created:      ${stats.created}`);
  console.log(`  Errors:             ${stats.errors}`);
  console.log(`  Finished: ${new Date().toISOString()}`);
  console.log("════════════════════════════════════════════════════════════════\n");

  // Category breakdown
  const byCat = {};
  for (const r of results) {
    const cat = r.category || "unknown";
    if (!byCat[cat]) byCat[cat] = { total: 0, found: 0 };
    byCat[cat].total++;
    if (r.ein) byCat[cat].found++;
  }
  console.log("By category:");
  for (const [cat, counts] of Object.entries(byCat)) {
    console.log(`  ${cat}: ${counts.found}/${counts.total} with EINs`);
  }

  // Print entities ready for Schedule I processing
  const readyForScheduleI = results.filter(r => r.ein && r.status !== "not_found" && r.status !== "error");
  if (readyForScheduleI.length > 0) {
    console.log(`\n${readyForScheduleI.length} entities ready for Schedule I processing.`);
    if (DRY_RUN) {
      console.log("\nDry run — no changes written. Re-run without --dry-run to create entities.");
    } else {
      console.log("\nNext step — run Schedule I ingestion on all entities with EINs:");
      console.log("  node scripts/ingest/propublica-schedule-i.js --type all --hops 3");
      console.log("\nOr process specific high-value conduits first:");
      for (const r of readyForScheduleI.filter(x => x.tier === 1).slice(0, 5)) {
        console.log(`  node scripts/ingest/propublica-schedule-i.js --ein ${r.ein}    # ${r.name}`);
      }
    }
  }

  // Print not-found for manual research
  const notFound = results.filter(r => r.status === "not_found");
  if (notFound.length > 0) {
    console.log(`\n${notFound.length} not found on ProPublica (may need manual EIN lookup):`);
    for (const r of notFound) {
      console.log(`  ${r.name} (suspected EIN: ${r.suspected_ein || "none"})`);
    }
  }
}

// Export the conduit list so other scripts (verify-conduit-eins.js)
// can reuse it without triggering a seed run.
module.exports = { CONDUIT_FOUNDATIONS };

if (require.main === module) {
  main().catch((err) => {
    console.error("Fatal error:", err);
    process.exit(1);
  });
}
