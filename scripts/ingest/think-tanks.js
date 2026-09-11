// scripts/ingest/think-tanks.js
// Curated think-tank seed. For each organization it:
//   1. finds the existing entity by EIN (IRS 990 Schedule I grantee rows and
//      earlier seeds carry one), then by exact name among think_tank and
//      organization rows, and otherwise creates it;
//   2. sets type "think_tank", tags the `think_tanks` sector plus an
//      orientation/topic tag, and records the EIN;
//   3. attaches IRS 990 financials from the ProPublica Nonprofit Explorer API
//      (revenue, assets, most recent filing) as entity metadata.
//
// Every EIN below was resolved against ProPublica's organization search on
// 2026-09-09; the ProPublica organization page is recorded as the source for
// the EIN and the financials. Descriptions are deliberately brief and
// factual. No funding relationships are created here — funding on the think
// tank page comes from IRS 990 Schedule I grants (propublica-schedule-i.js),
// which carry a filing citation.
//
// Usage:
//   node scripts/ingest/think-tanks.js
//   node scripts/ingest/think-tanks.js --dry-run
//   node scripts/ingest/think-tanks.js --skip-propublica

const { supabase, sleep } = require("./_lib");

const PP_API = "https://projects.propublica.org/nonprofits/api/v2";
const PP_ORG_PAGE = "https://projects.propublica.org/nonprofits/organizations/";
const USER_AGENT = "PurchasingPolicy.org research bot (contact: info@anticorruptionaction.org)";

const THINK_TANKS = [
  // --- Conservative / free-market / libertarian ---
  { name: "The Heritage Foundation", ein: "237327730", sectors: ["conservative_policy"], description: "Conservative policy research and advocacy organization founded in 1973." },
  { name: "American Enterprise Institute", ein: "530218495", sectors: ["conservative_policy"], description: "Conservative policy research organization founded in 1938." },
  { name: "Cato Institute", ein: "520834693", sectors: ["libertarian_policy"], description: "Libertarian policy research organization founded in 1977." },
  { name: "Manhattan Institute for Policy Research", ein: "132912529", sectors: ["conservative_policy"], description: "Conservative think tank focused on urban policy, education, and economic growth." },
  { name: "Hoover Institution", ein: "941156365", sectors: ["conservative_policy"], description: "Public policy research center at Stanford University founded in 1919." },
  { name: "Hudson Institute", ein: "237336960", sectors: ["conservative_policy", "foreign_policy"], description: "Conservative think tank focused on defense, international relations, and economic policy." },
  { name: "Heartland Institute", ein: "363309812", sectors: ["conservative_policy", "energy"], description: "Free-market think tank known for climate skepticism and deregulation advocacy." },
  { name: "Competitive Enterprise Institute", ein: "521351785", sectors: ["conservative_policy", "deregulation"], description: "Libertarian think tank focused on regulatory policy and free markets." },
  { name: "Federalist Society", ein: "363235550", sectors: ["conservative_policy", "judicial"], description: "Conservative legal organization focused on judicial appointments and constitutional originalism." },
  { name: "Americans for Prosperity Foundation", ein: "521527294", sectors: ["conservative_policy", "deregulation"], description: "Koch-affiliated foundation promoting free-market economics and limited government." },
  { name: "Club for Growth Foundation", ein: "522154037", sectors: ["conservative_policy", "fiscal"], description: "Conservative organization focused on lower taxes, limited government, and free-market policies." },
  { name: "America First Policy Institute", ein: "854202763", sectors: ["conservative_policy"], description: "Conservative policy institute founded in 2021 by former Trump administration officials." },
  { name: "Ethics and Public Policy Center", ein: "521162185", sectors: ["conservative_policy"], description: "Conservative institute founded in 1976 applying religious moral tradition to public policy questions." },
  { name: "Mercatus Center", ein: "541436224", sectors: ["libertarian_policy", "deregulation"], description: "Market-oriented research center at George Mason University focused on regulation and economics." },
  { name: "Reason Foundation", ein: "953298239", sectors: ["libertarian_policy"], description: "Libertarian public policy research organization and publisher of Reason magazine." },
  { name: "R Street Institute", ein: "263477125", sectors: ["conservative_policy", "deregulation"], description: "Center-right policy research organization founded in 2012 focused on regulatory reform." },
  { name: "Pacific Legal Foundation", ein: "942197343", sectors: ["libertarian_policy", "judicial"], description: "Public-interest law firm and policy organization litigating property-rights and separation-of-powers cases." },
  { name: "Institute for Justice", ein: "521744337", sectors: ["libertarian_policy", "judicial"], description: "Libertarian public-interest law firm founded in 1991." },
  { name: "Texas Public Policy Foundation", ein: "742524057", sectors: ["conservative_policy", "energy"], description: "Austin-based conservative think tank founded in 1989." },
  { name: "Goldwater Institute", ein: "860597661", sectors: ["conservative_policy"], description: "Phoenix-based conservative policy and litigation organization founded in 1988." },
  { name: "Mackinac Center for Public Policy", ein: "382701547", sectors: ["conservative_policy"], description: "Michigan free-market think tank founded in 1987." },
  { name: "State Policy Network", ein: "570952531", sectors: ["conservative_policy"], description: "Network organization supporting state-level free-market think tanks." },
  { name: "Tax Foundation", ein: "521703065", sectors: ["fiscal"], description: "Tax policy research organization founded in 1937." },
  { name: "Institute for Energy Research", ein: "760149778", sectors: ["energy", "conservative_policy"], description: "Free-market energy policy research organization." },
  { name: "Foundation for Government Accountability", ein: "452637507", sectors: ["conservative_policy", "health"], description: "Conservative policy organization focused on welfare and health-program eligibility rules." },
  { name: "Center for Immigration Studies", ein: "521449368", sectors: ["conservative_policy"], description: "Research organization advocating lower immigration levels." },
  { name: "Center for Security Policy", ein: "521601976", sectors: ["defense_policy", "conservative_policy"], description: "National security policy organization founded in 1988." },
  { name: "Foundation for Defense of Democracies", ein: "134174402", sectors: ["foreign_policy", "defense_policy"], description: "Foreign policy research institute founded in 2001 focused on national security and sanctions." },
  { name: "Center for the National Interest", ein: "262117013", sectors: ["foreign_policy"], description: "Realist foreign policy think tank founded in 1994 by Richard Nixon." },
  { name: "Independent Institute", ein: "943008370", sectors: ["libertarian_policy"], description: "Oakland-based free-market research institute founded in 1986." },
  { name: "American Action Forum", ein: "270567765", sectors: ["conservative_policy", "fiscal"], description: "Center-right economic policy institute founded in 2010." },
  { name: "National Center for Public Policy Research", ein: "521226614", sectors: ["conservative_policy"], description: "Conservative policy organization founded in 1982 that runs a shareholder-activism program." },
  { name: "Capital Research Center", ein: "521289734", sectors: ["conservative_policy"], description: "Conservative research organization tracking nonprofit and philanthropic funding." },
  { name: "Property and Environment Research Center", ein: "810393444", sectors: ["energy", "libertarian_policy"], description: "Bozeman-based free-market environmental policy research center." },
  { name: "Employment Policies Institute", ein: "521902264", sectors: ["labor", "conservative_policy"], description: "Research organization on minimum-wage and employment policy." },
  { name: "American Compass", ein: "844031579", sectors: ["conservative_policy", "labor"], description: "Conservative economic policy organization founded in 2020 promoting industrial policy." },
  { name: "Conservative Partnership Institute", ein: "821470217", sectors: ["conservative_policy"], description: "Conservative organization founded in 2017 providing training and coordination for congressional staff and allied groups." },
  { name: "Washington Institute for Near East Policy", ein: "521376034", sectors: ["foreign_policy"], description: "Middle East policy research institute founded in 1985." },
  { name: "Jewish Institute for National Security of America", ein: "521233683", sectors: ["defense_policy", "foreign_policy"], description: "National security organization focused on the U.S.-Israel defense relationship." },
  { name: "Paragon Health Institute", ein: "872508858", sectors: ["health", "conservative_policy"], description: "Health policy research institute founded in 2021 by former Trump administration health officials." },
  { name: "Galen Institute", ein: "541770524", sectors: ["health", "conservative_policy"], description: "Free-market health policy research organization." },
  { name: "Pacific Research Institute", ein: "942528433", sectors: ["conservative_policy"], description: "California free-market policy research institute founded in 1979." },
  { name: "Free State Foundation", ein: "743160646", sectors: ["technology", "deregulation"], description: "Free-market telecommunications and internet policy think tank." },
  { name: "Technology Policy Institute", ein: "205835776", sectors: ["technology"], description: "Research institute focused on the economics of technology and internet policy." },
  { name: "Foundation for American Innovation", ein: "472239840", sectors: ["technology"], description: "Technology policy organization, formerly Lincoln Network, focused on innovation and governance." },
  { name: "Bitcoin Policy Institute", ein: "881567390", sectors: ["crypto", "technology"], description: "Research organization focused on bitcoin and digital-asset policy." },
  { name: "Lexington Institute", ein: "541880642", sectors: ["defense_policy"], description: "Arlington-based defense and public policy think tank." },
  { name: "Center for Strategic and Budgetary Assessments", ein: "521930922", sectors: ["defense_policy"], description: "Defense strategy and budget research institute." },

  // --- Centrist / bipartisan / technocratic ---
  { name: "The Brookings Institution", ein: "530196577", sectors: ["centrist_policy"], description: "Centrist public policy research organization founded in 1916." },
  { name: "RAND Corporation", ein: "956055064", sectors: ["defense_policy", "technology"], description: "Nonpartisan research organization focused on defense, health, and technology policy." },
  { name: "Council on Foreign Relations", ein: "131628168", sectors: ["foreign_policy"], description: "Nonpartisan foreign policy think tank founded in 1921." },
  { name: "Center for Strategic and International Studies", ein: "530213689", sectors: ["foreign_policy", "defense_policy"], description: "Bipartisan foreign policy and national security think tank." },
  { name: "Urban Institute", ein: "520880000", sectors: ["centrist_policy"], description: "Nonpartisan economic and social policy research organization." },
  { name: "New America", ein: "311750342", sectors: ["centrist_policy", "technology"], description: "Centrist think tank focused on technology, education, and national security." },
  { name: "Carnegie Endowment for International Peace", ein: "540503502", sectors: ["foreign_policy"], description: "Nonpartisan foreign policy think tank with global presence, founded in 1910." },
  { name: "Bipartisan Policy Center", ein: "731628382", sectors: ["centrist_policy"], description: "Bipartisan policy research organization founded in 2007 by former Senate majority leaders." },
  { name: "Peterson Institute for International Economics", ein: "521226967", sectors: ["centrist_policy", "fiscal"], description: "International economics research institute founded in 1981." },
  { name: "The Aspen Institute", ein: "840399006", sectors: ["centrist_policy"], description: "Nonpartisan convening and policy organization founded in 1949." },
  { name: "Stimson Center", ein: "521640938", sectors: ["foreign_policy", "defense_policy"], description: "Nonpartisan international security research institute founded in 1989." },
  { name: "Milken Institute", ein: "954240775", sectors: ["centrist_policy", "fiscal"], description: "Economic think tank founded in 1991 by financier Michael Milken." },
  { name: "Committee for a Responsible Federal Budget", ein: "521231278", sectors: ["fiscal", "centrist_policy"], description: "Nonpartisan fiscal policy organization focused on deficits and debt." },
  { name: "Third Way", ein: "201734070", sectors: ["centrist_policy"], description: "Center-left policy organization founded in 2005, organized under section 501(c)(4)." },
  { name: "Niskanen Center", ein: "455308952", sectors: ["centrist_policy"], description: "Moderate policy think tank founded in 2014." },
  { name: "Information Technology and Innovation Foundation", ein: "204403497", sectors: ["technology"], description: "Technology and innovation policy think tank founded in 2006." },
  { name: "Middle East Institute", ein: "530204608", sectors: ["foreign_policy"], description: "Washington research institute on the Middle East founded in 1946." },
  { name: "Quincy Institute for Responsible Statecraft", ein: "842285143", sectors: ["foreign_policy"], description: "Foreign policy think tank founded in 2019 promoting military restraint." },
  { name: "National Bureau of Economic Research", ein: "131641075", sectors: ["centrist_policy", "fiscal"], description: "Private nonprofit economic research organization founded in 1920." },
  { name: "Resources for the Future", ein: "530220900", sectors: ["energy", "centrist_policy"], description: "Independent research institute on environmental, energy, and natural-resource economics founded in 1952." },
  { name: "Migration Policy Institute", ein: "522279789", sectors: ["centrist_policy"], description: "Nonpartisan immigration policy research institute founded in 2001." },

  // --- Progressive ---
  { name: "Center for American Progress", ein: "412113062", sectors: ["progressive_policy"], description: "Progressive policy institute founded in 2003." },
  { name: "Economic Policy Institute", ein: "521667728", sectors: ["progressive_policy", "labor"], description: "Progressive think tank focused on economic policy and workers' issues." },
  { name: "Center on Budget and Policy Priorities", ein: "520923831", sectors: ["progressive_policy", "fiscal"], description: "Progressive policy organization focused on fiscal policy and programs for low-income Americans." },
  { name: "Brennan Center for Justice", ein: "133839293", sectors: ["progressive_policy", "judicial"], description: "Law and policy institute at NYU School of Law focused on democracy and justice issues." },
  { name: "Roosevelt Institute", ein: "237213592", sectors: ["progressive_policy"], description: "Progressive economic policy think tank." },
  { name: "Demos", ein: "134105066", sectors: ["progressive_policy"], description: "Progressive public policy organization founded in 2000." },
  { name: "Institute for Policy Studies", ein: "520788947", sectors: ["progressive_policy"], description: "Progressive research institute founded in 1963." },
  { name: "Center for Economic and Policy Research", ein: "522204029", sectors: ["progressive_policy"], description: "Progressive economic research institute founded in 1999." },
  { name: "Washington Center for Equitable Growth", ein: "474464400", sectors: ["progressive_policy", "fiscal"], description: "Research organization on inequality and economic growth founded in 2013." },
  { name: "Open Markets Institute", ein: "822529375", sectors: ["progressive_policy", "technology"], description: "Anti-monopoly research and advocacy organization founded in 2017." },
  { name: "American Economic Liberties Project", ein: "843989657", sectors: ["progressive_policy"], description: "Anti-monopoly policy organization founded in 2020." },
  { name: "Institute on Taxation and Economic Policy", ein: "042688165", sectors: ["progressive_policy", "fiscal"], description: "Tax policy research organization producing state and federal distributional analyses." },
  { name: "World Resources Institute", ein: "521257057", sectors: ["energy"], description: "Global environmental and climate research organization founded in 1982." },
  { name: "Center for Progressive Reform", ein: "352182224", sectors: ["progressive_policy", "deregulation"], description: "Network of scholars focused on regulatory policy and public protections." },

  // --- Crypto policy organizations ---
  { name: "Coin Center", ein: "474712115", sectors: ["crypto", "technology"], description: "Nonprofit research and advocacy center focused on cryptocurrency and blockchain policy." },
  { name: "Blockchain Association", ein: "832358641", sectors: ["crypto", "technology"], description: "Trade association representing the blockchain industry in Washington, DC." },
  { name: "Chamber of Digital Commerce", ein: "812096367", sectors: ["crypto", "technology"], description: "Trade association promoting the acceptance and use of digital assets and blockchain." },
];

// Descriptions an ingest wrote from a grant line, which the curated text replaces.
const PLACEHOLDER_DESCRIPTION = /grant in \d{4}|^Lobbying firm|^\d{3}\(c\)|^501|^Nonprofit organization\. Received|^N\/A organization/i;

function thinkTankKey(name) {
  return "think_tank_" + name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/_+$/, "");
}

function parseArgs(argv) {
  return { dryRun: argv.includes("--dry-run"), skipProPublica: argv.includes("--skip-propublica") };
}

async function fetchProPublicaOrg(ein) {
  try {
    const res = await fetch(`${PP_API}/organizations/${ein}.json`, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
      signal: AbortSignal.timeout(30000),
    });
    if (!res.ok) {
      console.warn(`  ProPublica returned ${res.status} for EIN ${ein}`);
      return null;
    }
    const data = await res.json();
    return data.organization || null;
  } catch (err) {
    console.warn(`  ProPublica fetch failed for EIN ${ein}: ${err.message}`);
    return null;
  }
}

function financialsFrom(org) {
  const meta = {
    propublica_id: org.id,
    total_revenue: org.income_amount,
    total_assets: org.asset_amount,
    tax_period: org.tax_period,
    ntee_code: org.ntee_code,
    ruling_date: org.ruling_date,
    subsection_code: org.subsection_code,
    classification_codes: org.classification_codes,
    state: org.state,
    city: org.city,
  };
  const filings = org.filings_with_data || [];
  if (filings.length > 0) {
    const latest = filings[0];
    meta.latest_filing_year = latest.tax_prd_yr;
    meta.latest_total_revenue = latest.totrevenue;
    meta.latest_total_expenses = latest.totfuncexpns;
    meta.latest_total_assets_eoy = latest.totassetsend;
    meta.latest_total_liabilities_eoy = latest.totliabend;
    meta.latest_officer_comp = latest.compnsatncurrofcr;
  }
  return Object.fromEntries(Object.entries(meta).filter(([, v]) => v !== undefined));
}

const ENTITY_COLUMNS = "id, name, type, description, sectors, external_ids, metadata";

function preferThinkTank(rows) {
  return [...rows].sort((a, b) => (a.type === "think_tank" ? 0 : 1) - (b.type === "think_tank" ? 0 : 1));
}

async function findByEin(ein) {
  const { data, error } = await supabase
    .from("entities")
    .select(ENTITY_COLUMNS)
    .or(`external_ids->>ein.eq.${ein},metadata->>ein.eq.${ein}`)
    .limit(10);
  if (error) throw error;
  return preferThinkTank(data || [])[0] || null;
}

async function findByName(name) {
  const literal = name.replace(/[\\%_]/g, (c) => `\\${c}`);
  const { data, error } = await supabase
    .from("entities")
    .select(ENTITY_COLUMNS)
    .in("type", ["think_tank", "organization"])
    .ilike("name", literal)
    .limit(10);
  if (error) throw error;
  return preferThinkTank(data || [])[0] || null;
}

async function findThinkTankNamed(name, excludeId) {
  const literal = name.replace(/[\\%_]/g, (c) => `\\${c}`);
  const { data, error } = await supabase
    .from("entities")
    .select("id, name")
    .eq("type", "think_tank")
    .ilike("name", literal)
    .limit(5);
  if (error) throw error;
  return (data || []).find((r) => r.id !== excludeId) || null;
}

function mergedFields(tt, existing, financials) {
  const key = thinkTankKey(tt.name);
  const existingSectors = existing && Array.isArray(existing.sectors) ? existing.sectors : [];
  const sectors = Array.from(new Set([...existingSectors, "think_tanks", ...tt.sectors]));
  const external_ids = {
    ...((existing && existing.external_ids) || {}),
    ein: tt.ein,
    think_tank_key: key,
  };
  if (!external_ids.internal_key) external_ids.internal_key = key;
  const metadata = {
    ...((existing && existing.metadata) || {}),
    ...financials,
    ein: tt.ein,
    seeded_by: "think-tanks.js",
    seeded_at: new Date().toISOString().slice(0, 10),
    description_source: `${PP_ORG_PAGE}${tt.ein}`,
  };
  const keepDescription =
    existing && existing.description && !PLACEHOLDER_DESCRIPTION.test(existing.description);
  return {
    type: "think_tank",
    description: keepDescription ? existing.description : tt.description,
    sectors,
    external_ids,
    metadata,
  };
}

async function applyThinkTank(tt, existing, financials, dryRun) {
  const fields = mergedFields(tt, existing, financials);

  if (!existing) {
    if (dryRun) return { action: "create" };
    const { data, error } = await supabase
      .from("entities")
      .insert({ name: tt.name, ...fields })
      .select("id")
      .single();
    if (error) throw error;
    return { action: "create", id: data.id };
  }

  if (dryRun) return { action: existing.type === "think_tank" ? "update" : "retype", id: existing.id };
  const { error } = await supabase.from("entities").update(fields).eq("id", existing.id);
  if (!error) return { action: existing.type === "think_tank" ? "update" : "retype", id: existing.id };

  // (lower(name), type) is unique: retyping an organization row collides when
  // a think_tank row of the same name already exists. Merge the organization
  // row into it (edges included) and apply the fields to the survivor.
  if (error.code === "23505") {
    const survivor = await findThinkTankNamed(existing.name, existing.id);
    if (survivor) {
      const { error: mergeErr } = await supabase.rpc("merge_entities", {
        p_duplicate: existing.id,
        p_canonical: survivor.id,
      });
      if (mergeErr) throw mergeErr;
      const { data: refreshed } = await supabase
        .from("entities")
        .select(ENTITY_COLUMNS)
        .eq("id", survivor.id)
        .single();
      const { error: retryErr } = await supabase
        .from("entities")
        .update(mergedFields(tt, refreshed, financials))
        .eq("id", survivor.id);
      if (retryErr) throw retryErr;
      return { action: "merge", id: survivor.id };
    }
  }
  throw error;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  console.log(`=== Think Tank seed (${THINK_TANKS.length} organizations)${opts.dryRun ? " — DRY RUN" : ""} ===\n`);

  const eins = new Set();
  for (const tt of THINK_TANKS) {
    if (eins.has(tt.ein)) throw new Error(`Duplicate EIN in seed: ${tt.ein} (${tt.name})`);
    eins.add(tt.ein);
  }

  const counts = { create: 0, update: 0, retype: 0, merge: 0, propublica: 0 };
  for (const tt of THINK_TANKS) {
    const existing = (await findByEin(tt.ein)) || (await findByName(tt.name));

    let financials = {};
    if (!opts.skipProPublica) {
      const org = await fetchProPublicaOrg(tt.ein);
      if (org) {
        counts.propublica++;
        financials = financialsFrom(org);
      }
      await sleep(300);
    }

    const result = await applyThinkTank(tt, existing, financials, opts.dryRun);
    counts[result.action]++;
    console.log(
      `${result.action.padEnd(7)} ${tt.name}` +
        (existing ? ` (matched ${existing.type} "${existing.name}")` : "") +
        (financials.latest_total_revenue ? ` — 990 revenue $${Number(financials.latest_total_revenue).toLocaleString()} (${financials.latest_filing_year})` : ""),
    );
  }

  console.log("\n--- Summary ---");
  console.log(`Created: ${counts.create}  Updated: ${counts.update}  Retyped from organization: ${counts.retype}  Merged pairs: ${counts.merge}`);
  console.log(`ProPublica financials attached: ${counts.propublica}/${THINK_TANKS.length}`);
  if (opts.dryRun) {
    console.log("Dry run — nothing written.");
    return;
  }
  // The page reads a cached payload (migration 159); rebuild it now rather
  // than wait for the nightly job. Best effort.
  const { error } = await supabase.rpc("refresh_page_payload_caches");
  if (error) console.warn(`Page cache refresh left to the nightly job: ${error.message}`);
  else console.log("Page cache refreshed.");
}

main().catch((err) => {
  console.error("Fatal:", err.message || err);
  process.exit(1);
});
