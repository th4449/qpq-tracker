// scripts/ingest/federal-register.js
//
// Phase 5 P5-T3 + P5-T4. Pulls documents from federalregister.gov
// and maps them to rows in `policy_outcomes`. The Federal Register is
// the canonical source for federal rulemaking — this dramatically
// expands the regulation coverage in the tracker beyond the 64 rules
// we previously had from regulations.gov public comments.
//
// Each Federal Register document becomes one policy_outcomes row with:
//   - type:      regulation | executive_order
//   - status:    proposed | passed | enacted | dismissed
//   - title:     the document's title
//   - description: the abstract
//   - date:      publication_date
//   - official_url: the html_url on federalregister.gov
//   - metadata.fr_document_number: stable Federal Register ID
//   - metadata.fr_action_raw: the raw action string ("Final rule.", etc.)
//   - metadata.rule_action: classified — finalized | proposed | withdrawn | repealed | amended
//   - metadata.fr_agencies: array of agency names
//   - metadata.fr_effective_on: effective date when set
//   - sectors: tagged using keyword whitelist on title + abstract
//
// PLUS the script now creates investigative edges:
//   1. Agency entity (upsert by external_ids.fr_agency_slug, dedupes
//      against existing CFTC/BIS/CFPB variants).
//   2. Agency -> rule relationship (issued_rule | proposed_rule |
//      shaped_policy | took_regulatory_action depending on rule_action).
//   3. Lobbying cross-link: any existing lobbying_filing whose
//      bills_referenced array mentions this rule's RIN or FR citation
//      gets a lobbied_for relationship from its client to the rule.
//
// Free API, no key required. Default fetch is the last 90 days; pass
// --since YYYY-MM-DD or --year 2024 to scope. Rate-limited politely.
//
// Usage:
//   node scripts/ingest/federal-register.js                         # last 90 days
//   node scripts/ingest/federal-register.js --since 2024-01-01      # since this date
//   node scripts/ingest/federal-register.js --year 2024             # one calendar year
//   node scripts/ingest/federal-register.js --max-pages 5           # cap pagination
//   node scripts/ingest/federal-register.js --dry-run               # don't write
//   node scripts/ingest/federal-register.js --no-edges              # skip agency/lobbying edges

const { supabase, sleep } = require("./_lib");

const BASE = "https://www.federalregister.gov/api/v1";
const DELAY_MS = 600;
const PER_PAGE = 100;

// Document types we care about.
//   RULE      = final rule
//   PRORULE   = proposed rule
//   PRESDOCU  = presidential document (executive orders, proclamations)
//   NOTICE    = agency notice (skipped by default; high noise)
const DOC_TYPES = ["RULE", "PRORULE", "PRESDOCU"];


// ---------------------------------------------------------------------------
// Sector keyword whitelist. Same playbook as 014_sector_scrub.sql and
// lda-all-sectors.js — only tag a sector when the title or abstract
// matches a sector-specific pattern. Keeps tags accurate even when
// pulling thousands of rules.
//
// Migration 397 (2026-12-08) rewrote these. The old list matched generic
// words case-insensitively: "EAR" and "combat" made defense rules of DEA
// and FAA documents, "emission" and "pipeline" made energy rules of any
// air or vehicle rule, "ICE" matched "ICE vehicles", "union" matched credit
// unions, "food and drug" made agriculture rules of every FDA notice.
// Acronyms now match case-sensitively (`cs`); phrases case-insensitively
// (`ci`). The issuing agency is never a sector signal.
// ---------------------------------------------------------------------------
const SECTOR_KEYWORDS = {
  crypto: {
    ci: /\b(crypto(currenc(y|ies)|[- ]assets?)?|bitcoin|blockchain|stablecoins?|digital assets?|distributed ledger|tokeniz(ed|ation))\b/i,
    // The NRC's "critical digital assets" are plant computer systems.
    strip: /\bcritical digital assets?\b/gi,
  },
  defense: {
    // Not "munitions" alone (unexploded munitions on a wind lease) or
    // "NDAA" alone (civilian rules that carry out one NDAA section).
    ci: /\b(defense procurement|defense acquisition|defense federal acquisition regulation|defense industrial base|munitions list|munitions (industry|manufacturers?|production)|missiles?|nuclear weapons?|warships?|armaments?|weapons? systems?|military (equipment|procurement|contracts?|contractors?))\b/i,
    cs: /\b(ITAR|DFARS)\b/,
  },
  pharmaceuticals: {
    ci: /\b(drug pricing|drug labeling|drug manufacturers?|generic drugs?|biosimilars?|clinical trials?|prescription drugs?|medicare part d|drug rebates?|pharmacy benefits?|pharmaceuticals?|fda approval)\b/i,
    cs: /\bPBMs?\b/,
  },
  energy_fossil_fuels: {
    ci: /\b(oil and (natural )?gas|petroleum|methane|fossil fuels?|fracking|hydraulic fracturing|refiner(y|ies)|coal|natural gas|carbon capture|crude oil|offshore (oil|drilling)|oil (spills?|pipelines?|wells?|drilling|leasing)|gas pipelines?|hazardous liquid pipelines?|pipeline safety)\b/i,
    cs: /\bLNG\b/,
    strip: /\bother than coal( and oil shale)?\b/gi,
  },
  tech_ai: {
    ci: /\b(artificial intelligence|machine learning|automated decision|tiktok|section 230|kids online|data privacy|facial recognition|broadband|net neutrality|semiconductors?|social media|online platforms?|spectrum (auctions?|bands?|sharing)|wireless spectrum)\b/i,
  },
  finance_banking: {
    ci: /\b(basel iii|capital requirements?|dodd-frank|securities exchange act|broker-dealers?|investment advisers?|bank holding compan(y|ies)|systemically important|stress tests?|overdraft|credit cards?|swap dealers?|insured depository institutions?)\b/i,
    // Not "payment system": Medicare's prospective and incentive payment
    // systems and USDA's poultry grower payment systems matched it (397h).
    cs: /\b(CFPB|SIFMA|FDIC)\b/,
  },
  insurance: {
    ci: /\b(insurance|insurers?|health plans?|medicare advantage|prior authorization|managed care|aca marketplace|risk adjustment|reinsurance|underwriters?)\b/i,
    // Phrases that contain "insurance" but are not the insurance industry.
    strip: /\b(federal deposit insurance( corporation)?|deposit insurance|share insurance|unemployment insurance|social insurance)\b/gi,
  },
  utilities: {
    ci: /\b(electric utilit(y|ies)|public utilit(y|ies)|grid reliability|reliability standards?|bulk[- ]power system|bulk electric system|transmission planning|wholesale electricity|nuclear power|water utilit(y|ies)|generator interconnection)\b/i,
    cs: /\b(FERC|PURPA|NERC)\b/,
  },
  sugar: {
    ci: /\b(sugar program|sugar quotas?|sugar imports?|sweeteners?|high fructose corn syrup|sugar ?beets?|sugar ?cane|cane sugar|beet sugar|raw sugar|refined sugar|added sugars?)\b/i,
    cs: /\bHFCS\b/,
  },
  corn: {
    ci: /\b(renewable fuel standard|ethanol|corn)\b/i,
    cs: /\b(RFS|E15|E85)\b/,
  },
  agriculture: {
    ci: /\b(agricultural marketing|crop insurance|pesticides?|fertilizers?|farm credit|conservation reserve)\b/i,
  },
  housing: {
    ci: /\b(fair housing|public housing|community reinvestment|mortgages?|freddie mac|fannie mae)\b/i,
    cs: /\b(HUD|HMDA|FHA|GSEs?)\b/,
  },
  immigration: {
    ci: /\b(immigrant visas?|nonimmigrants?|asylum|naturalization|removal proceedings?|temporary protected status|deferred action for childhood arrivals|immigration and customs enforcement|citizenship and immigration services|border security|border patrol)\b/i,
    cs: /\b(H-1B|H-2A|H-2B|TPS|DACA)\b/,
  },
  labor: {
    ci: /\b(collective bargaining|overtime|minimum wage|gig workers?|independent contractors?|workplace safety|labor unions?|unionized|union representation|fair labor standards)\b/i,
    cs: /\b(NLRB|OSHA)\b/,
  },
  environment: {
    ci: /\b(environmental impact|endangered species|wetlands|clean air act|clean water|hazardous waste|superfund)\b/i,
    cs: /\b(NEPA|RCRA|TSCA)\b/,
  },
};

// Every sector this classifier can assign. Tags outside this set (curated
// tags such as trump_inc) are not the loader's to remove.
const CLASSIFIER_SECTORS = Object.keys(SECTOR_KEYWORDS);

function classifySectors(text) {
  if (!text) return [];
  const matched = [];
  for (const [sector, { ci, cs, strip }] of Object.entries(SECTOR_KEYWORDS)) {
    const t = strip ? text.replace(strip, " ") : text;
    if ((ci && ci.test(t)) || (cs && cs.test(t))) matched.push(sector);
  }
  return matched;
}


// ---------------------------------------------------------------------------
// Rule-action classifier. Reads the document's action field (and, for a
// few cases, its title) to say what the document itself does.
//
// Migration 397 (2026-12-08) rewrote this. The old version returned
// "withdrawn" or "repealed" whenever the action or title contained a word
// like withdraw, rescission or removal, so the deregulation page counted
// petition notices ("Notification of petition; reopening of the comment
// period"), proposals ("Proposed withdrawal of final rules"), corrections,
// delays, "Withdrawal Liability" rules and presidential withdrawals of
// offshore areas from leasing as completed rollbacks. The rules now:
//   * a petition notice is "petition", whatever the petition asks for;
//   * a document that proposes or announces a later action is a proposal,
//     even when what it proposes is a withdrawal or a rescission;
//   * "withdrawn" is a document that withdraws a proposed rule, a final or
//     direct final rule, guidance, or ends a rulemaking. withdrawnItem()
//     says which ("proposal" or "rule");
//   * "repealed" is a final rule or final action that removes, rescinds,
//     repeals or revokes a rule. Corrections, technical amendments, delays,
//     stays and confirmations of effective dates are not repeals;
//   * presidential documents and FAA airspace designations are never
//     withdrawn or repealed here.
// ---------------------------------------------------------------------------
const normText = (s) => String(s || "").toLowerCase().replace(/\s+/g, " ").trim();

const PROPOSAL_LABEL_RE = /^(proposed|notice of proposed|advanced? notice of proposed|supplemental notice of proposed|notification of proposed|notice of intent|anprm|nprm)\b/;
// A proposal or announcement of a later rollback. "Withdrawal of proposed
// rescission" is a completed withdrawal, not a proposal.
const PROPOSED_ROLLBACK_RE = /(?<!withdrawal of )\bproposed (partial )?(withdrawal|rescission|repeal|removal|revocation|confirmation)\b|\b(upcoming|planned) (partial )?(rescission|recission|repeal|removal)\b/;
const PETITION_RE = /\bpetitions?\b/;
const FINAL_RULE_LABEL_RE = /^(final|direct final|interim final|temporary final) (rule|regulations?)\b/;
const WITHDRAW_RE = /\bwithdraw(al|als|n|s|ing)?\b|\btermination of (the )?rulemaking/;
// A withdrawal that does not end anything: the agency withdraws and
// reissues or reproposes, or withdraws a hearing notice on a live proposal.
const NOT_A_WITHDRAWAL_RE = /\bre-?issuance\b|\breproposal\b|\bre-?propos(e|ed|ing)\b|^notice of (public )?hearing/;
// A proposal-labelled action that also proposes something new: "proposed
// rule and withdrawal of proposed rule", "notice of proposed rulemaking,
// notice of public hearing, and withdrawal of ...", or any action that
// schedules a hearing.
const MIXED_PROPOSAL_RE = /^[^;]*\band (partial )?withdrawal\b|\bhearing\b/;
const TITLE_WITHDRAWAL_RE = /(^|[;:\u2013\u2014-] ?)withdrawal of /;
const FINAL_GATE_RE = /^(final|direct final|interim final|interim rule|interim|temporary final|temporary interim|interpretive rule|policy statement)\b|\bcongressional review act\b|\bcra revocation\b|^notification of rescissions?\b|^rescission of\b|^final rescission\b/;
const REPEAL_WORD_RE = /\b(repeal(s|ed|ing)?|rescissions?|recissions?|rescind(s|ed|ing)?|revocations?|revok(e|es|ed|ing)|remov(al|e|es|ed|ing)|congressional disapproval)\b/;
// Follow-up documents and removals that keep a rule in force.
const NOT_A_REPEAL_RE = /\b(corrections?|correcting amendments?|technical amendments?|technical corrections?|delay of (the )?effective date|postponement of (the )?effective date|confirmation of (the )?effective date|extension of (the )?(public )?comment period|reopening of (the )?comment period|notification of stay|stay of|response to comments|denial|removal of (an? )?(administrative )?stay|removal of temporary regulations|removal of (the )?expiration date)\b/;
// In a title, a removal word counts when it leads the title or a segment
// ("Removal of ...", "Airworthiness Directives; Removal", "...-Rescission
// of ..."). "Repeal", "rescission" and "revocation" also count mid-title
// unless joined with "and" to a new rule ("...Standards; and Repeal of the
// Affordable Clean Energy Rule" set new standards). A mid-title "removal"
// does not count: "Additions to the Entity List and Removal of an Entity",
// "Withholding of Removal", "Removal Proceedings".
const TITLE_REPEAL_RE = /(^|[;:\u2013\u2014-] ?)(partial )?(repeal(ing)?|rescission|recission|rescind(ing)?|removal|remov(e|ing)|revocation|revok(e|ing))\b|(?<!\b(and|the|to|of) )\b(repeal|rescission|revocation)\b(?!,)|\b(repeal|rescission|removal|revocation)\.?$/;
// Revoking or withdrawing a permission (an authorization, approval,
// registration, license or tolerance) restricts; it does not remove a rule.
const PERMISSION_REVOKED_RE = /\b(revocation|revoking|removal|withdrawal|withdrawing) of (the )?(an? )?(authorizations?|approvals?|registrations?|certifications?|licen[cs]es?|tolerances?|exemptions?|validated end-user)\b(?! requirements?)|\brevok(e|es|ed|ing) (the |an? )?(exemptions?|tolerances?)\b|\btolerance revocations?\b/;

// FAA airspace and route designations (Class E airspace, VOR and jet routes,
// restricted areas). Revoking one redraws the airspace map; it does not lift
// a rule on a regulated party, so it is never counted as a rollback.
const AIRSPACE_RE = /\b(airspace|federal airways?|colored federal airways?|jet routes?|air traffic service \(ats\) routes?|ats routes?|area navigation routes?|rnav routes?|restricted areas?|reporting points?)\b/;

function classifyRuleAction(doc) {
  const kind = docKind(doc);
  const action = normText(doc.action);
  const title = normText(doc.title);
  const combined = action + " " + title;
  const amendment = /\bamendment\b|\bamending\b|\bamends\b/.test(combined);
  const fallback = () => {
    if (amendment) return "amended";
    if (kind === "PRORULE") return "proposed";
    if (kind === "RULE") return "finalized";
    if (kind === "PRESDOCU") return "executive_action";
    return null;
  };

  if (kind === "PRESDOCU") return fallback();

  // 1. Petition notices. A petition asks the agency to act; filing it,
  //    reopening comment on it or denying it changes no rule.
  if (PETITION_RE.test(action) && !FINAL_RULE_LABEL_RE.test(action)) return "petition";

  // 2. Proposals, including proposals to withdraw or rescind.
  const proposal = () => (amendment ? "amended" : "proposed");
  if (PROPOSED_ROLLBACK_RE.test(action)) return proposal();
  if (PROPOSAL_LABEL_RE.test(action)) {
    const withdrawsTheProposal =
      WITHDRAW_RE.test(action) && !MIXED_PROPOSAL_RE.test(action) && !NOT_A_WITHDRAWAL_RE.test(action);
    return withdrawsTheProposal ? "withdrawn" : proposal();
  }

  // Airspace designations: proposals are labelled as above, but a final
  // airspace document is never a completed withdrawal or repeal.
  if (AIRSPACE_RE.test(title)) return fallback();

  // 3. Completed withdrawals.
  if (WITHDRAW_RE.test(action) && !NOT_A_WITHDRAWAL_RE.test(action)) return "withdrawn";
  // A final document with no action text is gated by its type.
  const finalDoc = action ? FINAL_GATE_RE.test(action) : kind === "RULE";
  const titleCounts = !NOT_A_REPEAL_RE.test(action) && !PERMISSION_REVOKED_RE.test(title);
  if (finalDoc && titleCounts && TITLE_WITHDRAWAL_RE.test(title)) return "withdrawn";

  // 4. Completed repeals: a final document that removes or rescinds a rule.
  if (finalDoc && !NOT_A_REPEAL_RE.test(action)) {
    if (REPEAL_WORD_RE.test(action) || (titleCounts && TITLE_REPEAL_RE.test(title))) return "repealed";
  }

  return fallback();
}

// For a withdrawn document: was the thing withdrawn a proposal (a proposed
// rule, an NPRM, a rulemaking) or a rule already issued (a final or direct
// final rule, guidance, a determination)? Null for anything else.
function withdrawnItem(doc) {
  if (classifyRuleAction(doc) !== "withdrawn") return null;
  const action = normText(doc.action);
  const title = normText(doc.title);
  if (/propos|\bn?prm\b|\banprm\b|rulemaking|notice of intent/.test(action)) return "proposal";
  if (/\bproposed\b/.test(title) && !/\bfinal rule\b/.test(action)) return "proposal";
  // Withdrawing a document that removed a rule puts the rule back. That is
  // not a rollback, so it gets its own label and stays off /deregulation.
  const withdrawnTitle = title.replace(/[;:,\u2013\u2014-] ?(partial )?withdrawals?\b.*$/, "").trim();
  if (TITLE_REPEAL_RE.test(withdrawnTitle)) return "repeal";
  if (/\b(final|interim|guidance|policy statement|regulatory guide|determination|interpretive)\b/.test(action)) return "rule";
  const kind = docKind(doc);
  if (kind === "PRORULE") return "proposal";
  if (kind === "RULE") return "rule";
  return /\b(proposed rule|notice of proposed|rulemaking)\b/.test(title) ? "proposal" : "rule";
}


// ---------------------------------------------------------------------------
// Migration 278 (sections 1 and 2, audit of 2026-10-22). The API labels a
// document's type "Rule", "Proposed Rule" or "Presidential Document"; the
// RULE / PRORULE / PRESDOCU codes are only accepted in the request filter.
// Comparing the label against the codes never matched, so every document was
// stored with status 'introduced' and type 'regulation', and 1,428
// presidential documents were typed as regulations. docKind() accepts both.
// ---------------------------------------------------------------------------
const DOC_KIND_BY_LABEL = {
  "RULE": "RULE", "PRORULE": "PRORULE", "PRESDOCU": "PRESDOCU", "NOTICE": "NOTICE",
  "Rule": "RULE", "Proposed Rule": "PRORULE", "Presidential Document": "PRESDOCU", "Notice": "NOTICE",
};

function docKind(doc) {
  return DOC_KIND_BY_LABEL[String(doc.type || "").trim()] || null;
}


// ---------------------------------------------------------------------------
// Status mapping for our policy_outcomes.status enum. The action text
// decides, as migration 278's repair did: a final rule (final, direct final,
// interim final, temporary final, interim) is in force; a proposed rule or a
// notice of proposed rulemaking is proposed; anything else (notices,
// guidance, corrections, withdrawals) stays 'introduced'. A signed
// presidential document is in force.
// ---------------------------------------------------------------------------
const FINAL_ACTION_RE = /^(final|direct final|interim final|temporary final|interim)\b/i;
const PROPOSED_ACTION_RE = /^(proposed|notice of proposed|advance notice|supplemental notice)\b/i;

function mapStatus(doc) {
  if (docKind(doc) === "PRESDOCU") return "enacted";
  const action = String(doc.action || "").trim();
  if (FINAL_ACTION_RE.test(action)) return "enacted";
  if (PROPOSED_ACTION_RE.test(action)) return "proposed";
  return "introduced";
}


// A presidential document is an executive_order when its subtype says so
// (proclamations, memoranda, notices and determinations are executive_action).
function mapType(doc) {
  if (docKind(doc) === "PRESDOCU") {
    return String(doc.subtype || "").trim() === "Executive Order" ? "executive_order" : "executive_action";
  }
  return "regulation";
}


// ---------------------------------------------------------------------------
// Map our internal rule_action to the relationship_type used for the
// agency -> outcome edge. Withdrawals and repeals use shaped_policy
// (closest fit) — the precise action is in metadata.
//
// A petition notice publishes someone else's request; the agency issued
// and proposed nothing. It used to fall through to issued_rule, and
// /regulatory counts issued_rule edges as rules the agency issued. It now
// gets took_regulatory_action (migration 369), which counts as neither.
// ---------------------------------------------------------------------------
function relationshipTypeForRuleAction(ruleAction) {
  if (ruleAction === "proposed") return "proposed_rule";
  if (ruleAction === "withdrawn" || ruleAction === "repealed") return "shaped_policy";
  if (ruleAction === "petition") return "took_regulatory_action";
  // finalized | amended | executive_action all represent the agency
  // shipping the rule.
  return "issued_rule";
}


// ---------------------------------------------------------------------------
// Federal Register API caller with pagination.
// ---------------------------------------------------------------------------
async function fetchPage(opts) {
  const { since, until, types, page } = opts;
  const url = new URL(`${BASE}/documents.json`);
  url.searchParams.set("per_page", String(PER_PAGE));
  url.searchParams.set("page", String(page));
  url.searchParams.set("order", "newest");
  for (const t of types) url.searchParams.append("conditions[type][]", t);
  if (since) url.searchParams.set("conditions[publication_date][gte]", since);
  if (until) url.searchParams.set("conditions[publication_date][lte]", until);
  // The fields[] array param is appended manually for each field.
  const fieldList = [
    "document_number","title","abstract","publication_date","effective_on",
    "type","action","html_url","citation","agencies","regulation_id_numbers",
    "docket_ids",
    // Presidential documents (migration 278, section 2).
    "subtype","signing_date","presidential_document_number","executive_order_number",
  ];
  for (const f of fieldList) url.searchParams.append("fields[]", f);

  const r = await fetch(url, {
    headers: { Accept: "application/json", "User-Agent": "qpq-tracker/1.0" },
    signal: AbortSignal.timeout(45000),
  });
  if (!r.ok) {
    const body = await r.text().catch(() => "");
    throw new Error(`Federal Register ${r.status}: ${body.slice(0, 200)}`);
  }
  await sleep(DELAY_MS);
  return r.json();
}


// ---------------------------------------------------------------------------
// Agency entity upsert.
//
// The agency entity table is already a mess (CFTC has 12 dupes, BIS has 3,
// "Centers for Medicare & Medicaid Services" exists alongside "Centers for
// Medicare and Medicaid Services"). To stop making it worse:
//
//   1. Try to find an existing entity by external_ids.fr_agency_slug.
//   2. If no match, fuzzy-match by name (stripping "Department of",
//      "Office of", parens, ampersand vs "and", trailing commas).
//      When a match is found, write the slug onto it so the next pass
//      finds it in step 1.
//   3. Only create a new entity when both lookups fail.
//
// Returns the entity id, or null on failure.
// ---------------------------------------------------------------------------
function normalizeAgencyName(name) {
  if (!name) return "";
  return String(name)
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/\bdepartment of\b/g, "")
    .replace(/\boffice of\b/g, "")
    .replace(/\(.*?\)/g, "")
    .replace(/[,.;]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

const _agencyCache = new Map(); // slug -> entity_id, normalizedName -> entity_id

async function upsertAgency(agency, dryRun) {
  if (!agency || !agency.name) return null;
  const slug = agency.slug || null;
  const name = agency.name;
  const normName = normalizeAgencyName(agency.raw_name || name);

  // 0. In-process cache.
  if (slug && _agencyCache.has(`slug:${slug}`)) {
    return _agencyCache.get(`slug:${slug}`);
  }
  if (_agencyCache.has(`name:${normName}`)) {
    return _agencyCache.get(`name:${normName}`);
  }

  // 1. Slug lookup.
  if (slug) {
    const { data: bySlug } = await supabase
      .from("entities")
      .select("id")
      .filter("external_ids->>fr_agency_slug", "eq", slug)
      .limit(1)
      .maybeSingle();
    if (bySlug) {
      _agencyCache.set(`slug:${slug}`, bySlug.id);
      _agencyCache.set(`name:${normName}`, bySlug.id);
      return bySlug.id;
    }
  }

  // 2. Fuzzy name lookup. Pull a small set of government-body-like rows
  //    matching on a stripped trigram and compare normalized names.
  const fuzzyTerm = name.replace(/[^A-Za-z0-9 ]/g, "").slice(0, 60);
  if (fuzzyTerm.length >= 3) {
    const { data: candidates } = await supabase
      .from("entities")
      .select("id, name, external_ids, type")
      .in("type", ["government_body", "legislative_body", "organization"])
      .ilike("name", `%${fuzzyTerm.slice(0, 30)}%`)
      .limit(25);
    if (candidates && candidates.length > 0) {
      for (const c of candidates) {
        if (normalizeAgencyName(c.name) === normName) {
          // Found a match. Write the slug onto it so future runs find
          // it in step 1.
          if (!dryRun && slug) {
            const newExternal = { ...(c.external_ids || {}), fr_agency_slug: slug };
            await supabase.from("entities")
              .update({ external_ids: newExternal })
              .eq("id", c.id);
          }
          _agencyCache.set(`name:${normName}`, c.id);
          if (slug) _agencyCache.set(`slug:${slug}`, c.id);
          return c.id;
        }
      }
    }
  }

  // 3. Create new entity. Only happens when both lookups fail.
  if (dryRun) {
    return null;
  }
  const insertRow = {
    name,
    type: "government_body",
    description: `Federal agency. Imported from federalregister.gov${slug ? ` (slug: ${slug})` : ""}.`,
    external_ids: slug ? { fr_agency_slug: slug } : {},
    metadata: { source: "federal_register", fr_agency_url: agency.url || null },
  };
  const { data: created, error } = await supabase
    .from("entities")
    .insert(insertRow)
    .select("id")
    .maybeSingle();
  if (error) {
    console.warn(`  agency insert error (${name}): ${error.message.slice(0, 120)}`);
    return null;
  }
  if (created) {
    if (slug) _agencyCache.set(`slug:${slug}`, created.id);
    _agencyCache.set(`name:${normName}`, created.id);
    return created.id;
  }
  return null;
}


// ---------------------------------------------------------------------------
// Insert one agency -> outcome relationship if it doesn't already exist.
// ---------------------------------------------------------------------------
async function upsertAgencyEdge(agencyId, outcomeId, ruleAction, doc, dryRun) {
  if (!agencyId || !outcomeId) return null;
  const relType = relationshipTypeForRuleAction(ruleAction);

  // Check for existing identical edge.
  const { data: existing } = await supabase
    .from("relationships")
    .select("id")
    .eq("source_entity_id", agencyId)
    .eq("target_outcome_id", outcomeId)
    .eq("relationship_type", relType)
    .limit(1)
    .maybeSingle();
  if (existing) return { action: "exists", id: existing.id };

  if (dryRun) return { action: "would-insert" };

  const desc = ruleAction === "withdrawn"
    ? (withdrawnItem(doc) === "proposal" ? "Withdrew the proposal before finalizing it." : "Withdrew an issued rule.")
    : ruleAction === "petition"
    ? "Published notice of a petition."
    : ruleAction === "repealed"
    ? "Repealed or rescinded the rule."
    : ruleAction === "proposed"
    ? "Proposed the rule for public comment."
    : ruleAction === "amended"
    ? "Amended an existing rule."
    : "Issued the rule.";

  const { data: inserted, error } = await supabase
    .from("relationships")
    .insert({
      source_entity_id: agencyId,
      target_outcome_id: outcomeId,
      relationship_type: relType,
      description: desc,
      date: doc.publication_date || null,
      source_url: doc.html_url || null,
      metadata: {
        source: "federal_register",
        fr_document_number: doc.document_number,
        rule_action: ruleAction,
      },
    })
    .select("id")
    .maybeSingle();
  if (error) {
    console.warn(`  agency edge insert error: ${error.message.slice(0, 160)}`);
    return null;
  }
  return inserted ? { action: "inserted", id: inserted.id } : null;
}


// ---------------------------------------------------------------------------
// Cross-link existing lobbying filings to the rule.
//
// LDA filings store topic labels in `bills_referenced` rather than
// regulation identifiers. Empirically: top values are "march-in",
// "PBM", "sugar program", "methane rule", "Basel III", "NDAA",
// "prior authorization", "renewable fuel standard", "CHIPS",
// "AUKUS", etc. Zero filings contain a RIN or FR citation.
//
// This matcher uses a curated topic -> contextual-keyword map and
// only fires when all three hold:
//   (a) the lobbying filing's bills_referenced array contains the
//       topic term (exact element match, case-insensitive)
//   (b) the rule's title or abstract contains the contextual keyword
//       — usually with word boundaries to prevent false positives
//       like "sugar" matching a chlorpyrifos rule, or "late fee"
//       matching a phonorecord royalty rule.
//   (c) the filing's specific-issues text names this rule: its title,
//       a docket ID, a RIN or its FR citation (filingNamesRule).
//       Added in migration 398. bills_referenced holds the LDA loader's
//       search term, which the loader once stored for any filing the
//       search returned: "1071" for NEA's S. 1071, "methane rule" for
//       Earthjustice's H.R. 4072, which was linked to the Greenhouse Gas
//       Reporting Rule.
//
// Mirrors supabase/migrations-archive/041_lobbying_to_fr_rule_topical_links.sql
// which backfilled the existing 18,000+ FR outcomes. New ingest runs
// just need to apply the same matching to whatever FR documents they
// touch.
// ---------------------------------------------------------------------------

// Each entry: [topicTerm in bills_referenced (lowercased), regex on title|abstract].
// Keep this list tight — accuracy over recall, per the project rule
// "be sure it will not connect to the incorrect PAC."
const LOBBYING_TOPIC_MAP = [
  ["ndaa", /\bNDAA\b/i],
  ["aukus", /\bAUKUS\b/i],
  ["methane rule", /\bmethane\b/i],
  ["lng export", /\b(LNG|liquefied natural gas)\b/i],
  ["basel iii", /\bBasel\s*(III|3)\b/i],
  ["renewable fuel standard", /\b(RFS|renewable fuel standard)\b/i],
  ["e15", /\bE15\b/i],
  ["chips", /\bCHIPS\s+(Act|funding|program)?\b/i],
  ["prior authorization", /prior authorization/i],
  ["insulin", /\binsulin\b/i],
  ["overdraft", /\boverdraft\b/i],
  ["march-in", /\bmarch[- ]in\b/i],
  ["1071", /section\s+1071/i],
  ["star rating", /star rating/i],
  ["tiktok", /\bTikTok\b/i],
  ["vogtle", /\bVogtle\b/i],
  ["pbm", /\b(PBM|pharmacy benefit manager)\b/i],
  ["grid reliability", /\bgrid reliability\b/i],
  ["grid modernization", /\bgrid modernization\b/i],
  ["clean energy credit", /\bclean energy (tax )?credit\b/i],
  ["sugar program", /\bsugar\s+(program|allocation|quota|import)\b/i],
  ["sugar quota", /\bsugar\s+(program|allocation|quota|import)\b/i],
  ["sugar import", /\bsugar\s+(program|allocation|quota|import)\b/i],
  ["farm bill", /\b(farm bill|conservation reserve program)\b/i],
  ["medicare advantage", /\bMedicare Advantage\b/i],
];

// Lowercase, punctuation to spaces, one space between words.
function normalizeForMatch(text) {
  return String(text || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

// True when the filing text names this Federal Register document: the
// first 80 characters of its title (without a trailing "; Correction" or
// comment-period notice), one of its docket IDs or RINs, or its FR
// citation ("88 FR 50282"). Titles under 20 characters are too generic to
// count on their own.
function filingNamesRule(filingText, doc) {
  const text = normalizeForMatch(filingText);
  if (!text || !doc) return false;
  const has = (needle) => {
    const n = normalizeForMatch(needle);
    return n.length > 0 && ` ${text} `.includes(` ${n} `);
  };
  const bareTitle = String(doc.title || "")
    .replace(/;\s*(correction|extension of (the )?comment period|reopening of (the )?comment period)\.?\s*$/i, "");
  const titleKey = normalizeForMatch(bareTitle).slice(0, 80).trim();
  if (titleKey.length >= 20 && text.includes(titleKey)) return true;
  for (const id of [...(doc.docket_ids || []), ...(doc.regulation_id_numbers || [])]) {
    if (has(id)) return true;
  }
  if (doc.citation && has(doc.citation)) return true;
  return false;
}

function topicsMatchingRule(doc) {
  const haystack = `${doc.title || ""} ${doc.abstract || ""}`;
  const matched = [];
  for (const [topicTerm, regex] of LOBBYING_TOPIC_MAP) {
    if (regex.test(haystack)) matched.push(topicTerm);
  }
  return matched;
}

async function linkLobbyingFilings(outcomeId, doc, dryRun) {
  const topics = topicsMatchingRule(doc);
  if (topics.length === 0) return { matched: 0, inserted: 0 };

  // Pull all filings whose bills_referenced overlaps with our matched
  // topics. The Supabase JS client supports the array overlap operator
  // via .overlaps(); we lowercase-compare in JS afterward to avoid
  // case-sensitivity gaps in different filings.
  const matched = [];
  for (const topic of topics) {
    const { data: filings, error } = await supabase
      .from("lobbying_filings")
      .select("id, client_entity_id, registrant_entity_id, bills_referenced, specific_issues, source_url, filing_year")
      .overlaps("bills_referenced", [topic, topic.toUpperCase(), topic[0].toUpperCase() + topic.slice(1)])
      .limit(2000);
    if (error) continue;
    if (!filings) continue;
    for (const f of filings) {
      const refs = (f.bills_referenced || []).map((b) => String(b).toLowerCase());
      if (refs.includes(topic) && filingNamesRule(f.specific_issues, doc)) {
        matched.push({ ...f, _topic: topic });
      }
    }
  }

  // Dedupe by client entity — one lobbied_for per client per rule.
  const byClient = new Map();
  for (const f of matched) {
    const cid = f.client_entity_id || f.registrant_entity_id;
    if (!cid) continue;
    if (!byClient.has(cid)) byClient.set(cid, f);
  }

  let inserted = 0;
  for (const [clientId, f] of byClient.entries()) {
    const { data: existing } = await supabase
      .from("relationships")
      .select("id")
      .eq("source_entity_id", clientId)
      .eq("target_outcome_id", outcomeId)
      .eq("relationship_type", "lobbied_for")
      .limit(1)
      .maybeSingle();
    if (existing) continue;
    if (dryRun) { inserted++; continue; }

    const { error } = await supabase.from("relationships").insert({
      source_entity_id: clientId,
      target_outcome_id: outcomeId,
      relationship_type: "lobbied_for",
      description: `Lobbied on ${f._topic} — matched LDA filing topic to Federal Register rule.`,
      date: doc.publication_date || null,
      source_url: f.source_url || doc.html_url || null,
      metadata: {
        source: "federal_register_topical_xref",
        fr_document_number: doc.document_number,
        lobbying_filing_id: f.id,
        topic_term: f._topic,
      },
    });
    if (!error) inserted++;
    else console.warn(`  lobbying edge insert error: ${error.message.slice(0, 160)}`);
  }
  return { matched: matched.length, inserted, clients: byClient.size };
}


// ---------------------------------------------------------------------------
// Upsert one policy_outcomes row from a Federal Register document.
// Idempotent on metadata.fr_document_number — re-running the script does
// not create duplicates.
// ---------------------------------------------------------------------------
async function upsertOutcome(doc, dryRun) {
  if (!doc.document_number || !doc.title) return null;

  const sectors = classifySectors(`${doc.title} ${doc.abstract || ""}`);
  const ruleAction = classifyRuleAction(doc);
  const status = mapStatus(doc);
  const outcomeType = mapType(doc);
  const agencies = (doc.agencies || []).map((a) => a.name).filter(Boolean);

  // Look up an existing row by fr_document_number first.
  const { data: existing } = await supabase
    .from("policy_outcomes")
    .select("id, sectors, metadata")
    .filter("metadata->>fr_document_number", "eq", doc.document_number)
    .maybeSingle();

  // A presidential document is dated by its signing; the publication date
  // and the document numbers go in metadata (migration 278, section 2).
  const presidential = docKind(doc) === "PRESDOCU";
  const row = {
    title: doc.title.slice(0, 1000),
    description: (doc.abstract || "").slice(0, 4000),
    type: outcomeType,
    status,
    date: (presidential && doc.signing_date) || doc.publication_date || null,
    official_url: doc.html_url || null,
    metadata: {
      source: "federal_register",
      fr_document_number: doc.document_number,
      fr_citation: doc.citation || null,
      fr_action_raw: doc.action || null,
      rule_action: ruleAction,
      ...(ruleAction === "withdrawn" ? { withdrawn_item: withdrawnItem(doc) } : {}),
      fr_effective_on: doc.effective_on || null,
      fr_agencies: agencies,
      fr_regulation_id_numbers: doc.regulation_id_numbers || [],
      ...(presidential ? {
        presidential_document_type: doc.subtype || null,
        presidential_document_number: doc.presidential_document_number || null,
        executive_order_number: doc.executive_order_number || null,
        signing_date: doc.signing_date || null,
        publication_date: doc.publication_date || null,
      } : {}),
    },
  };

  if (dryRun) {
    return { action: existing ? "would-update" : "would-insert", id: existing ? existing.id : null, title: doc.title.slice(0, 60), ruleAction, sectors, status, type: outcomeType, date: row.date };
  }

  if (existing) {
    // Merge into the stored metadata rather than replace it: corrections
    // recorded by migrations (status_corrected_from, the migration 397
    // rule_action and sector notes, an editor's rule_effect) must survive a
    // re-run. withdrawn_item is dropped when the document is no longer a
    // withdrawal.
    const metadata = { ...(existing.metadata || {}), ...row.metadata };
    if (ruleAction !== "withdrawn") delete metadata.withdrawn_item;
    // Sectors are re-derived on every run, so a tag the classifier no longer
    // gives is removed. Tags outside the classifier's set (curated ones) are
    // kept, and a data-center study row keeps its hand-set tags.
    const curated = (existing.sectors || []).filter((s) => !CLASSIFIER_SECTORS.includes(s));
    const nextSectors = (existing.metadata || {}).data_center_study
      ? existing.sectors || []
      : Array.from(new Set([...sectors, ...curated]));
    const { error } = await supabase.from("policy_outcomes")
      .update({ ...row, metadata, sectors: nextSectors }).eq("id", existing.id);
    if (error) console.warn(`  update error: ${error.message.slice(0, 120)}`);
    return { action: "updated", id: existing.id, title: row.title, ruleAction };
  } else {
    const insertRow = sectors.length > 0 ? { ...row, sectors } : row;
    const { data: inserted, error } = await supabase
      .from("policy_outcomes")
      .insert(insertRow)
      .select("id")
      .maybeSingle();
    if (error) {
      // If the sectors column doesn't exist, retry without it.
      if (/sectors/.test(error.message)) {
        const { data: fb, error: e2 } = await supabase
          .from("policy_outcomes").insert(row).select("id").maybeSingle();
        if (e2) console.warn(`  insert error: ${e2.message.slice(0, 120)}`);
        return fb ? { action: "inserted", id: fb.id, title: row.title, ruleAction } : null;
      }
      console.warn(`  insert error: ${error.message.slice(0, 120)}`);
      return null;
    }
    return inserted ? { action: "inserted", id: inserted.id, title: row.title, ruleAction } : null;
  }
}


// ---------------------------------------------------------------------------
// Process one Federal Register document end to end:
//   - upsert outcome
//   - upsert agency entities, link them to the outcome
//   - cross-link existing lobbying filings to the outcome
// ---------------------------------------------------------------------------
async function processDocument(doc, dryRun, withEdges) {
  const outcomeResult = await upsertOutcome(doc, dryRun);
  if (!outcomeResult || !outcomeResult.id) {
    return { outcomeResult, edges: { agency: 0, lobbying: 0 } };
  }
  const outcomeId = outcomeResult.id;
  const ruleAction = outcomeResult.ruleAction || classifyRuleAction(doc);

  let agencyEdges = 0;
  let lobbyingEdges = 0;

  if (withEdges) {
    // Agency entities + edges.
    const agencies = doc.agencies || [];
    for (const agency of agencies) {
      const agencyId = await upsertAgency(agency, dryRun);
      if (!agencyId) continue;
      const edge = await upsertAgencyEdge(agencyId, outcomeId, ruleAction, doc, dryRun);
      if (edge && (edge.action === "inserted" || edge.action === "would-insert")) {
        agencyEdges++;
      }
    }

    // Lobbying cross-links.
    const lobbyResult = await linkLobbyingFilings(outcomeId, doc, dryRun);
    lobbyingEdges = lobbyResult.inserted || 0;
  }

  return { outcomeResult, edges: { agency: agencyEdges, lobbying: lobbyingEdges } };
}


// ---------------------------------------------------------------------------
// Cron logging
// ---------------------------------------------------------------------------
async function logRun(success, details) {
  await supabase.from("cron_log").insert({ pipeline: "federal_register", success, details })
    .then(() => null, () => null);
}


// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main() {
  const args = process.argv.slice(2);
  const argVal = (flag) => {
    const i = args.indexOf(flag);
    return i >= 0 ? args[i + 1] : null;
  };
  const dryRun = args.includes("--dry-run");
  const noEdges = args.includes("--no-edges");
  const sinceArg = argVal("--since");
  const untilArg = argVal("--until");
  const yearArg = argVal("--year");
  const maxPagesArg = argVal("--max-pages");
  const maxPages = maxPagesArg ? parseInt(maxPagesArg, 10) : 50;

  let since = sinceArg;
  let until = untilArg;
  if (yearArg) {
    since = `${yearArg}-01-01`;
    until = `${yearArg}-12-31`;
  }
  if (!since && !yearArg) {
    // Default: last 90 days.
    const d = new Date();
    d.setDate(d.getDate() - 90);
    since = d.toISOString().slice(0, 10);
  }

  console.log("=== Federal Register ingestion ===");
  console.log(`  Window: ${since} -> ${until || "today"}`);
  console.log(`  Types:  ${DOC_TYPES.join(", ")}`);
  console.log(`  Max pages: ${maxPages}`);
  console.log(`  Dry run: ${dryRun}`);
  console.log(`  Edges:   ${noEdges ? "DISABLED" : "agency + lobbying cross-link"}\n`);

  const counts = { inserted: 0, updated: 0, skipped: 0 };
  const ruleActionCounts = {};
  const sectorCounts = {};
  const edgeCounts = { agency: 0, lobbying: 0 };

  let page = 1;
  while (page <= maxPages) {
    let payload;
    try {
      payload = await fetchPage({ since, until, types: DOC_TYPES, page });
    } catch (e) {
      console.error(`Page ${page} fetch error: ${e.message}`);
      break;
    }
    const docs = payload.results || [];
    if (docs.length === 0) {
      console.log(`Page ${page}: no documents (end of range).`);
      break;
    }
    console.log(`Page ${page}: ${docs.length} documents`);

    for (const doc of docs) {
      const { outcomeResult, edges } = await processDocument(doc, dryRun, !noEdges);
      if (!outcomeResult) { counts.skipped++; continue; }
      if (outcomeResult.action === "inserted" || outcomeResult.action === "would-insert") counts.inserted++;
      else if (outcomeResult.action === "updated" || outcomeResult.action === "would-update") counts.updated++;
      const ra = classifyRuleAction(doc);
      if (ra) ruleActionCounts[ra] = (ruleActionCounts[ra] || 0) + 1;
      const sectors = classifySectors(`${doc.title} ${doc.abstract || ""}`);
      for (const s of sectors) sectorCounts[s] = (sectorCounts[s] || 0) + 1;
      edgeCounts.agency += edges.agency;
      edgeCounts.lobbying += edges.lobbying;
    }

    // Stop early if API said this was the last page.
    if (page >= (payload.total_pages || page)) break;
    page++;
  }

  console.log("\n=== SUMMARY ===");
  console.log(`Outcomes inserted: ${counts.inserted}`);
  console.log(`Outcomes updated:  ${counts.updated}`);
  console.log(`Outcomes skipped:  ${counts.skipped}`);
  console.log(`Agency edges:      ${edgeCounts.agency}`);
  console.log(`Lobbying edges:    ${edgeCounts.lobbying}`);
  console.log(`Rule actions:`, ruleActionCounts);
  console.log(`Sectors:`, sectorCounts);

  if (!dryRun) {
    await logRun(true, { ...counts, edgeCounts, ruleActionCounts, sectorCounts, since, until });
  }
}


if (require.main === module) {
  main().catch(async (err) => {
    console.error("Fatal:", err);
    await logRun(false, { error: err.message });
    process.exit(1);
  });
}

module.exports = {
  docKind, mapStatus, mapType, classifyRuleAction, withdrawnItem, relationshipTypeForRuleAction,
  classifySectors, CLASSIFIER_SECTORS,
  SECTOR_KEYWORDS, topicsMatchingRule, filingNamesRule,
};
