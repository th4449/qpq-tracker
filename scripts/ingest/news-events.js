// scripts/ingest/news-events.js
// Populates the news_events table with events from multiple public sources
// that correlate with congressional stock trades. These events appear on the
// "Trades vs News" timeline in the insider trading investigation page.
//
// Sources:
//   1. Congress.gov API — committee hearings and floor votes
//   2. SEC EDGAR — enforcement actions and major filings
//   3. FMP (Financial Modeling Prep) — earnings dates
//   4. FDA — drug approvals and major actions
//   5. USASpending.gov — major defense contract awards
//
// Run from the qpq-tracker folder:
//   node scripts/ingest/news-events.js
//
// Optional env vars:
//   SKIP_CONGRESS=1   — skip Congress.gov source
//   SKIP_SEC=1        — skip SEC EDGAR source
//   SKIP_FMP=1        — skip FMP earnings source
//   SKIP_FDA=1        — skip FDA source
//   SKIP_DEFENSE=1    — skip defense contracts source

const { supabase, sleep } = require("./_lib");

// These keys are optional — sources that need them will be skipped if missing.
const CONGRESS_API_KEY = process.env.CONGRESS_API_KEY || "";
const FMP_API_KEY = process.env.FMP_API_KEY || "";

// Date range — extended through 2025 to capture recent events
const START_DATE = "2023-01-01";
const END_DATE = "2025-12-31";

// Tickers in our trades data, grouped by sector
const TICKER_SECTORS = {
  // Defense
  LMT:  { sectors: ["defense", "insider_trading"], name: "Lockheed Martin" },
  RTX:  { sectors: ["defense", "insider_trading"], name: "Raytheon Technologies" },
  NOC:  { sectors: ["defense", "insider_trading"], name: "Northrop Grumman" },
  BA:   { sectors: ["defense", "insider_trading"], name: "Boeing" },
  HII:  { sectors: ["defense", "insider_trading"], name: "Huntington Ingalls" },
  GD:   { sectors: ["defense", "insider_trading"], name: "General Dynamics" },
  // Tech
  MSFT: { sectors: ["tech_ai", "insider_trading"], name: "Microsoft" },
  NVDA: { sectors: ["tech_ai", "insider_trading"], name: "NVIDIA" },
  AAPL: { sectors: ["tech_ai", "insider_trading"], name: "Apple" },
  GOOGL:{ sectors: ["tech_ai", "insider_trading"], name: "Alphabet" },
  CRM:  { sectors: ["tech_ai", "insider_trading"], name: "Salesforce" },
  TSLA: { sectors: ["tech_ai", "insider_trading"], name: "Tesla" },
  PANW: { sectors: ["tech_ai", "insider_trading"], name: "Palo Alto Networks" },
  // Energy
  CVX:  { sectors: ["energy", "insider_trading"], name: "Chevron" },
  XOM:  { sectors: ["energy", "insider_trading"], name: "ExxonMobil" },
  // Pharma
  PFE:  { sectors: ["pharma", "insider_trading"], name: "Pfizer" },
};

const ALL_TICKERS = Object.keys(TICKER_SECTORS);

// Helpers
let insertCount = 0;
let skipCount = 0;

async function insertNewsEvent({ headline, description, url, event_date, category, sectors, tickers, significance, source }) {
  // Deduplicate by headline + event_date
  const { data: existing } = await supabase
    .from("news_events")
    .select("id")
    .eq("headline", headline)
    .eq("event_date", event_date)
    .maybeSingle();

  if (existing) {
    skipCount++;
    return;
  }

  const { error } = await supabase.from("news_events").insert({
    headline,
    description: description || null,
    url: url || null,
    event_date,
    category,
    sectors: sectors || [],
    tickers: tickers || [],
    significance: significance || 3,
    source: source || null,
  });

  if (error) {
    console.error(`  Error inserting "${headline}":`, error.message);
  } else {
    insertCount++;
  }
}

// ---------------------------------------------------------------------------
// SOURCE 1: Congress.gov API — hearings and votes
// ---------------------------------------------------------------------------
async function ingestCongressEvents() {
  if (process.env.SKIP_CONGRESS === "1") { console.log("Skipping Congress.gov"); return; }
  if (!CONGRESS_API_KEY) { console.log("Skipping Congress.gov (no CONGRESS_API_KEY)"); return; }
  console.log("\n=== Congress.gov: Hearings & Votes ===");

  // Keywords that indicate relevance to our tracked sectors
  // Broad enough to catch hearings/votes that move markets but specific
  // enough to avoid noise
  const COMMITTEE_KEYWORDS = {
    defense: ["armed services", "defense", "military", "veterans", "pentagon", "nato", "weapons", "missile", "fighter jet", "submarine", "navy", "army", "air force", "national guard", "ukraine aid", "israel aid", "foreign aid", "ndaa", "supplemental"],
    tech_ai: ["science", "technology", "commerce", "artificial intelligence", "cybersecurity", "data privacy", "antitrust", "big tech", "tiktok", "chips act", "semiconductor", "broadband", "telecom", "section 230", "social media", "algorithm"],
    energy: ["energy", "natural resources", "environment", "climate", "oil", "gas", "pipeline", "drilling", "offshore", "lng", "epa", "emissions", "carbon", "renewable", "solar", "wind", "electric vehicle", "ev mandate", "permitting"],
    pharma: ["health", "drug pricing", "pharmaceutical", "fda", "medicare", "medicaid", "vaccine", "opioid", "insulin", "prescription", "affordable care", "aca", "public health", "pandemic"],
    finance: ["financial services", "banking", "securities", "sec", "crypto", "digital asset", "stablecoin", "wall street", "dodd-frank", "consumer protection", "student loan", "debt ceiling", "appropriation", "spending bill", "budget", "continuing resolution"],
    trade: ["tariff", "trade", "import", "export", "sanction", "embargo", "customs", "wto", "nafta", "usmca", "china trade", "trade war", "duties", "commerce department"],
  };

  // Fetch recent hearings
  const hearingUrl = `https://api.congress.gov/v3/hearing?api_key=${CONGRESS_API_KEY}&format=json&limit=250&fromDateTime=${START_DATE}T00:00:00Z&toDateTime=${END_DATE}T23:59:59Z`;

  try {
    const resp = await fetch(hearingUrl);
    if (!resp.ok) {
      console.error(`  Congress API hearings error: ${resp.status}`);
      return;
    }
    const data = await resp.json();
    const hearings = data.hearings || [];
    console.log(`  Found ${hearings.length} hearings`);

    for (const h of hearings) {
      const title = String(h.title || h.number || "Untitled hearing");
      const date = h.date || h.updateDate;
      if (!date) continue;
      const eventDate = String(date).slice(0, 10);

      // Figure out which sectors this hearing relates to
      const titleLower = title.toLowerCase();
      const chamberLower = (h.chamber || "").toLowerCase();
      const matchedSectors = [];
      const matchedTickers = [];

      for (const [sector, keywords] of Object.entries(COMMITTEE_KEYWORDS)) {
        if (keywords.some((kw) => titleLower.includes(kw))) {
          matchedSectors.push(sector);
        }
      }

      // Match tickers by company name in the title
      for (const [ticker, info] of Object.entries(TICKER_SECTORS)) {
        if (titleLower.includes(info.name.toLowerCase())) {
          matchedTickers.push(ticker);
          info.sectors.forEach((s) => { if (!matchedSectors.includes(s)) matchedSectors.push(s); });
        }
      }

      if (matchedSectors.length === 0) continue; // Skip unrelated hearings

      matchedSectors.push("insider_trading");
      const uniqueSectors = [...new Set(matchedSectors)];

      const hearingUrl2 = h.url ? h.url.replace("format=xml", "format=json") : null;

      await insertNewsEvent({
        headline: title.length > 200 ? title.slice(0, 197) + "..." : title,
        description: `Congressional hearing — ${chamberLower || "Congress"}`,
        url: hearingUrl2,
        event_date: eventDate,
        category: "congressional_hearing",
        sectors: uniqueSectors,
        tickers: matchedTickers,
        significance: matchedTickers.length > 0 ? 4 : 3,
        source: "congress.gov",
      });
    }
    console.log(`  Hearings processed`);
  } catch (err) {
    console.error("  Congress hearings fetch error:", err.message);
  }

  await sleep(1000);

  // Fetch floor votes (House + Senate)
  for (const chamber of ["house", "senate"]) {
    for (let congress = 118; congress >= 117; congress--) {
      try {
        // Congress.gov API v3 uses /roll-call-vote for vote listings
        const voteUrl = `https://api.congress.gov/v3/vote?congress=${congress}&chamber=${chamber}&api_key=${CONGRESS_API_KEY}&format=json&limit=250`;
        const resp = await fetch(voteUrl);
        if (!resp.ok) {
          console.error(`  Congress API ${chamber} votes error: ${resp.status}`);
          continue;
        }
        const data = await resp.json();
        const votes = data.votes || [];
        console.log(`  Found ${votes.length} ${chamber} votes (${congress}th Congress)`);

        for (const v of votes) {
          const date = v.date || v.updateDate;
          if (!date) continue;
          const eventDate = date.slice(0, 10);
          if (eventDate < START_DATE || eventDate > END_DATE) continue;

          const question = v.question || v.title || "Floor vote";
          const questionLower = question.toLowerCase();
          const matchedSectors = [];
          const matchedTickers = [];

          for (const [sector, keywords] of Object.entries(COMMITTEE_KEYWORDS)) {
            if (keywords.some((kw) => questionLower.includes(kw))) {
              matchedSectors.push(sector);
            }
          }

          for (const [ticker, info] of Object.entries(TICKER_SECTORS)) {
            if (questionLower.includes(info.name.toLowerCase())) {
              matchedTickers.push(ticker);
              info.sectors.forEach((s) => { if (!matchedSectors.includes(s)) matchedSectors.push(s); });
            }
          }

          if (matchedSectors.length === 0) continue;
          matchedSectors.push("insider_trading");

          await insertNewsEvent({
            headline: question.length > 200 ? question.slice(0, 197) + "..." : question,
            description: `${chamber.charAt(0).toUpperCase() + chamber.slice(1)} floor vote — ${v.result || "pending"}`,
            url: v.url || null,
            event_date: eventDate,
            category: "floor_vote",
            sectors: [...new Set(matchedSectors)],
            tickers: matchedTickers,
            significance: matchedTickers.length > 0 ? 4 : 3,
            source: "congress.gov",
          });
        }
      } catch (err) {
        console.error(`  Congress ${chamber} votes error:`, err.message);
      }
      await sleep(500);
    }
  }
}

// ---------------------------------------------------------------------------
// SOURCE 2: SEC EDGAR — enforcement actions
// ---------------------------------------------------------------------------
async function ingestSECEvents() {
  if (process.env.SKIP_SEC === "1") { console.log("Skipping SEC EDGAR"); return; }
  console.log("\n=== SEC EDGAR: Enforcement Actions & Filings ===");

  // EDGAR full-text search for our company names
  const companyNames = [...new Set(Object.values(TICKER_SECTORS).map((v) => v.name))];

  for (const company of companyNames) {
    const ticker = Object.entries(TICKER_SECTORS).find(([, v]) => v.name === company)?.[0];
    if (!ticker) continue;
    const info = TICKER_SECTORS[ticker];

    try {
      // EDGAR EFTS full-text search
      const searchUrl = `https://efts.sec.gov/LATEST/search-index?q=%22${encodeURIComponent(company)}%22&dateRange=custom&startdt=${START_DATE}&enddt=${END_DATE}&forms=8-K,10-K,10-Q,SC%2013D,DEF%2014A&from=0&size=20`;

      const resp = await fetch(searchUrl, {
        headers: { "User-Agent": "QPQTracker/1.0 kristofer@dekleptocracy.org" },
      });

      if (!resp.ok) {
        // Try the simpler EFTS endpoint
        const altUrl = `https://efts.sec.gov/LATEST/search-index?q=%22${encodeURIComponent(company)}%22&forms=8-K&from=0&size=10`;
        const altResp = await fetch(altUrl, {
          headers: { "User-Agent": "QPQTracker/1.0 kristofer@dekleptocracy.org" },
        });
        if (!altResp.ok) {
          console.log(`  SEC search failed for ${company}: ${resp.status}`);
          continue;
        }
      }
    } catch (err) {
      console.log(`  SEC search error for ${company}: ${err.message}`);
    }

    // Use the simpler company tickers endpoint instead
    try {
      const tickerUrl = `https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&company=${encodeURIComponent(company)}&type=8-K&dateb=&owner=include&count=20&search_text=&action=getcompany&output=atom`;
      // SEC rate limits aggressively — be polite
      await sleep(1200);
    } catch (err) {
      console.log(`  SEC ticker lookup error: ${err.message}`);
    }
  }

  // Instead of scraping EDGAR (rate-limited), use our FMP key to get SEC filings
  // FMP has an SEC filings endpoint
  if (!FMP_API_KEY) { console.log("  Skipping FMP-based SEC filings (no FMP_API_KEY)"); return; }
  console.log("  Using FMP for SEC filing data...");
  for (const ticker of ALL_TICKERS) {
    const info = TICKER_SECTORS[ticker];
    try {
      const url = `https://financialmodelingprep.com/api/v3/sec_filings/${ticker}?type=8-K&limit=30&apikey=${FMP_API_KEY}`;
      const resp = await fetch(url);
      if (!resp.ok) {
        console.log(`  FMP SEC filings error for ${ticker}: ${resp.status}`);
        continue;
      }
      const filings = await resp.json();
      if (!Array.isArray(filings)) continue;

      let count = 0;
      for (const f of filings) {
        const date = f.fillingDate || f.date;
        if (!date) continue;
        const eventDate = date.slice(0, 10);
        if (eventDate < START_DATE || eventDate > END_DATE) continue;

        const headline = `${info.name} 8-K filing: ${f.description || "Material event disclosure"}`;
        await insertNewsEvent({
          headline: headline.length > 200 ? headline.slice(0, 197) + "..." : headline,
          description: f.description || `SEC 8-K filing by ${info.name}`,
          url: f.finalLink || f.link || null,
          event_date: eventDate,
          category: "sec_filing",
          sectors: [...info.sectors],
          tickers: [ticker],
          significance: 3,
          source: "sec.gov",
        });
        count++;
      }
      console.log(`  ${ticker}: ${count} 8-K filings`);
    } catch (err) {
      console.error(`  FMP SEC error for ${ticker}:`, err.message);
    }
    await sleep(300);
  }
}

// ---------------------------------------------------------------------------
// SOURCE 3: FMP — Earnings dates and earnings surprises
// ---------------------------------------------------------------------------
async function ingestEarningsEvents() {
  if (process.env.SKIP_FMP === "1") { console.log("Skipping FMP earnings"); return; }
  if (!FMP_API_KEY) { console.log("Skipping FMP earnings (no FMP_API_KEY)"); return; }
  console.log("\n=== FMP: Earnings Dates ===");

  for (const ticker of ALL_TICKERS) {
    const info = TICKER_SECTORS[ticker];
    try {
      // Historical earnings
      const url = `https://financialmodelingprep.com/api/v3/historical/earning_calendar/${ticker}?apikey=${FMP_API_KEY}`;
      const resp = await fetch(url);
      if (!resp.ok) {
        console.log(`  FMP earnings error for ${ticker}: ${resp.status}`);
        continue;
      }
      const earnings = await resp.json();
      if (!Array.isArray(earnings)) continue;

      let count = 0;
      for (const e of earnings) {
        const eventDate = e.date;
        if (!eventDate || eventDate < START_DATE || eventDate > END_DATE) continue;

        const beat = e.eps !== null && e.epsEstimated !== null
          ? (e.eps > e.epsEstimated ? "beat" : e.eps < e.epsEstimated ? "missed" : "met")
          : null;
        const surprise = beat ? ` (${beat} estimates)` : "";
        const headline = `${info.name} earnings report${surprise}`;
        const desc = e.eps !== null
          ? `EPS: $${e.eps} vs est. $${e.epsEstimated || "N/A"}. Revenue: $${e.revenue ? (e.revenue / 1e9).toFixed(2) + "B" : "N/A"}`
          : `Quarterly earnings report for ${info.name}`;

        await insertNewsEvent({
          headline,
          description: desc,
          url: null,
          event_date: eventDate,
          category: "earnings",
          sectors: [...info.sectors],
          tickers: [ticker],
          significance: beat === "beat" || beat === "missed" ? 4 : 3,
          source: "fmp",
        });
        count++;
      }
      console.log(`  ${ticker}: ${count} earnings dates`);
    } catch (err) {
      console.error(`  FMP earnings error for ${ticker}:`, err.message);
    }
    await sleep(300);
  }
}

// ---------------------------------------------------------------------------
// SOURCE 4: FDA — Drug approvals (for pharma tickers)
// ---------------------------------------------------------------------------
async function ingestFDAEvents() {
  if (process.env.SKIP_FDA === "1") { console.log("Skipping FDA"); return; }
  console.log("\n=== FDA: Drug Approvals ===");

  // openFDA API for drug approvals
  const pharmaCompanies = {
    PFE: ["pfizer"],
  };

  for (const [ticker, searchTerms] of Object.entries(pharmaCompanies)) {
    const info = TICKER_SECTORS[ticker];
    for (const term of searchTerms) {
      try {
        const url = `https://api.fda.gov/drug/drugsfda.json?search=sponsor_name:"${term}"+AND+submissions.submission_status_date:[${START_DATE.replace(/-/g, "")}+TO+${END_DATE.replace(/-/g, "")}]&limit=50`;
        const resp = await fetch(url);
        if (!resp.ok) {
          console.log(`  FDA API error for ${term}: ${resp.status}`);
          continue;
        }
        const data = await resp.json();
        const results = data.results || [];
        console.log(`  Found ${results.length} FDA results for ${term}`);

        let count = 0;
        for (const drug of results) {
          const brandName = drug.products?.[0]?.brand_name || drug.sponsor_name || term;
          const submissions = drug.submissions || [];

          for (const sub of submissions) {
            const dateStr = sub.submission_status_date;
            if (!dateStr || dateStr.length < 8) continue;
            const eventDate = `${dateStr.slice(0, 4)}-${dateStr.slice(4, 6)}-${dateStr.slice(6, 8)}`;
            if (eventDate < START_DATE || eventDate > END_DATE) continue;

            const action = sub.submission_status || "action";
            const headline = `FDA ${action} — ${brandName} (${info.name})`;

            await insertNewsEvent({
              headline: headline.length > 200 ? headline.slice(0, 197) + "..." : headline,
              description: `${sub.submission_type || "Submission"} ${sub.submission_number || ""} for ${brandName}. Status: ${action}`,
              url: null,
              event_date: eventDate,
              category: "fda_action",
              sectors: [...info.sectors],
              tickers: [ticker],
              significance: action.toLowerCase().includes("approval") ? 5 : 3,
              source: "fda.gov",
            });
            count++;
          }
        }
        console.log(`  ${ticker}: ${count} FDA actions`);
      } catch (err) {
        console.error(`  FDA error for ${term}:`, err.message);
      }
      await sleep(500);
    }
  }
}

// ---------------------------------------------------------------------------
// SOURCE 5: USASpending.gov — Major defense contract awards
// ---------------------------------------------------------------------------
async function ingestDefenseContracts() {
  if (process.env.SKIP_DEFENSE === "1") { console.log("Skipping defense contracts"); return; }
  console.log("\n=== USASpending.gov: Defense Contracts ===");

  const defenseContractors = {
    LMT: "lockheed martin",
    RTX: "raytheon",
    NOC: "northrop grumman",
    BA: "boeing",
    HII: "huntington ingalls",
    GD: "general dynamics",
  };

  for (const [ticker, searchName] of Object.entries(defenseContractors)) {
    const info = TICKER_SECTORS[ticker];
    try {
      // USASpending advanced search API
      const body = {
        filters: {
          recipient_search_text: [searchName],
          time_period: [{ start_date: START_DATE, end_date: END_DATE }],
          award_type_codes: ["A", "B", "C", "D"], // Contracts only
          agencies: [{ type: "awarding", tier: "toptier", name: "Department of Defense" }],
        },
        fields: [
          "Award ID", "Recipient Name", "Start Date", "Award Amount",
          "Description", "Awarding Agency", "Award Type",
        ],
        page: 1,
        limit: 30,
        sort: "Award Amount",
        order: "desc",
      };

      const resp = await fetch("https://api.usaspending.gov/api/v2/search/spending_by_award/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      if (!resp.ok) {
        console.log(`  USASpending error for ${searchName}: ${resp.status}`);
        continue;
      }

      const data = await resp.json();
      const results = data.results || [];
      console.log(`  Found ${results.length} contracts for ${searchName}`);

      let count = 0;
      for (const award of results) {
        const date = award["Start Date"];
        if (!date) continue;
        const eventDate = date.slice(0, 10);
        if (eventDate < START_DATE || eventDate > END_DATE) continue;

        const amount = award["Award Amount"];
        const amountStr = amount ? `$${(amount / 1e6).toFixed(1)}M` : "";
        const desc = award["Description"] || "Defense contract";
        const headline = `${info.name} awarded ${amountStr} DoD contract`;

        await insertNewsEvent({
          headline: headline.length > 200 ? headline.slice(0, 197) + "..." : headline,
          description: desc.length > 300 ? desc.slice(0, 297) + "..." : desc,
          url: null,
          event_date: eventDate,
          category: "defense_contract",
          sectors: ["defense", "insider_trading"],
          tickers: [ticker],
          significance: amount > 500_000_000 ? 5 : amount > 100_000_000 ? 4 : 3,
          source: "usaspending.gov",
        });
        count++;
      }
      console.log(`  ${ticker}: ${count} contracts inserted`);
    } catch (err) {
      console.error(`  USASpending error for ${searchName}:`, err.message);
    }
    await sleep(500);
  }
}

// ---------------------------------------------------------------------------
// SOURCE 6: FMP — Major stock price events (big movers)
// ---------------------------------------------------------------------------
async function ingestPriceMovers() {
  if (process.env.SKIP_PRICE === "1") { console.log("Skipping price movers"); return; }
  if (!FMP_API_KEY) { console.log("Skipping price movers (no FMP_API_KEY)"); return; }
  console.log("\n=== FMP: Major Price Moves ===");

  for (const ticker of ALL_TICKERS) {
    const info = TICKER_SECTORS[ticker];
    try {
      const url = `https://financialmodelingprep.com/api/v3/historical-price-full/${ticker}?from=${START_DATE}&to=${END_DATE}&apikey=${FMP_API_KEY}`;
      const resp = await fetch(url);
      if (!resp.ok) {
        console.log(`  FMP price history error for ${ticker}: ${resp.status}`);
        continue;
      }
      const data = await resp.json();
      const historical = data.historical || [];

      let count = 0;
      for (const day of historical) {
        if (!day.date || !day.changePercent) continue;
        const pctMove = Math.abs(day.changePercent);
        if (pctMove < 5) continue; // Only flag moves of 5% or more

        const direction = day.changePercent > 0 ? "surged" : "dropped";
        const headline = `${info.name} (${ticker}) ${direction} ${pctMove.toFixed(1)}%`;

        await insertNewsEvent({
          headline,
          description: `${info.name} stock ${direction} ${pctMove.toFixed(1)}% on ${day.date}. Close: $${day.close?.toFixed(2)}, Volume: ${day.volume?.toLocaleString()}`,
          url: null,
          event_date: day.date,
          category: "price_move",
          sectors: [...info.sectors],
          tickers: [ticker],
          significance: pctMove > 10 ? 5 : pctMove > 7 ? 4 : 3,
          source: "fmp",
        });
        count++;
      }
      console.log(`  ${ticker}: ${count} major price moves (>5%)`);
    } catch (err) {
      console.error(`  FMP price error for ${ticker}:`, err.message);
    }
    await sleep(300);
  }
}

// ---------------------------------------------------------------------------
// SOURCE 7: White House — Executive orders, memoranda, proclamations
// Uses the Federal Register API which indexes all presidential documents
// ---------------------------------------------------------------------------
async function ingestWhiteHouseActions() {
  if (process.env.SKIP_WHITEHOUSE === "1") { console.log("Skipping White House"); return; }
  console.log("\n=== Federal Register: White House Executive Actions ===");

  // Keywords mapping executive actions to sectors and tickers
  const EXEC_SECTOR_MAP = {
    defense: {
      keywords: ["defense", "military", "armed forces", "national security", "weapons", "missile", "nato", "ukraine", "israel", "iran", "china military", "taiwan", "pacific deterrence", "munitions"],
      tickers: ["LMT", "RTX", "NOC", "BA", "HII", "GD"],
    },
    tech_ai: {
      keywords: ["artificial intelligence", "cybersecurity", "technology", "semiconductor", "chips", "tiktok", "data privacy", "quantum", "broadband", "telecom", "social media", "section 230", "antitrust", "big tech"],
      tickers: ["MSFT", "NVDA", "AAPL", "GOOGL", "CRM", "TSLA", "PANW"],
    },
    energy: {
      keywords: ["energy", "petroleum", "oil", "gas", "pipeline", "drilling", "offshore", "climate", "emissions", "carbon", "renewable", "solar", "wind", "electric vehicle", "ev", "epa", "lng", "strategic petroleum"],
      tickers: ["CVX", "XOM", "TSLA"],
    },
    pharma: {
      keywords: ["drug", "pharmaceutical", "medicare", "medicaid", "vaccine", "health", "fda", "prescription", "insulin", "opioid", "public health", "pandemic", "aca"],
      tickers: ["PFE"],
    },
    trade: {
      keywords: ["tariff", "trade", "import", "export", "sanction", "embargo", "customs", "duties", "china trade", "trade agreement", "trade war", "commerce"],
      tickers: ALL_TICKERS, // Tariffs affect everything
    },
  };

  // Presidential document types to fetch
  const docTypes = ["presidential_order", "executive_order", "proclamation", "memorandum"];

  for (const docType of docTypes) {
    try {
      // Federal Register API — free, no key needed
      const url = `https://www.federalregister.gov/api/v1/documents.json?conditions%5Bpresidential_document_type%5D=${docType}&conditions%5Bpublication_date%5D%5Bgte%5D=${START_DATE}&conditions%5Bpublication_date%5D%5Blte%5D=${END_DATE}&per_page=100&order=newest`;

      const resp = await fetch(url);
      if (!resp.ok) {
        console.log(`  Federal Register error for ${docType}: ${resp.status}`);
        continue;
      }
      const data = await resp.json();
      const results = data.results || [];
      console.log(`  Found ${results.length} ${docType.replace(/_/g, " ")}s`);

      for (const doc of results) {
        const title = doc.title || "Untitled executive action";
        const titleLower = title.toLowerCase();
        const abstract = (doc.abstract || "").toLowerCase();
        const combined = titleLower + " " + abstract;
        const eventDate = doc.publication_date;
        if (!eventDate) continue;

        const matchedSectors = [];
        const matchedTickers = [];

        for (const [sector, config] of Object.entries(EXEC_SECTOR_MAP)) {
          if (config.keywords.some((kw) => combined.includes(kw))) {
            matchedSectors.push(sector);
            config.tickers.forEach((t) => { if (!matchedTickers.includes(t)) matchedTickers.push(t); });
          }
        }

        // Always include if it mentions a company by name
        for (const [ticker, info] of Object.entries(TICKER_SECTORS)) {
          if (combined.includes(info.name.toLowerCase())) {
            matchedTickers.push(ticker);
            info.sectors.forEach((s) => { if (!matchedSectors.includes(s)) matchedSectors.push(s); });
          }
        }

        if (matchedSectors.length === 0) continue;
        matchedSectors.push("insider_trading");

        const typeLabel = docType.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

        await insertNewsEvent({
          headline: `${typeLabel}: ${title}`.slice(0, 200),
          description: doc.abstract ? doc.abstract.slice(0, 300) : `White House ${typeLabel}`,
          url: doc.html_url || doc.pdf_url || null,
          event_date: eventDate,
          category: "executive_action",
          sectors: [...new Set(matchedSectors)],
          tickers: [...new Set(matchedTickers)],
          significance: matchedTickers.length > 3 ? 5 : matchedTickers.length > 0 ? 4 : 3,
          source: "federalregister.gov",
        });
      }
    } catch (err) {
      console.error(`  Federal Register ${docType} error:`, err.message);
    }
    await sleep(500);
  }

  // Also fetch significant regulatory actions (proposed and final rules)
  // from agencies that directly affect our tracked companies
  const agencies = [
    { slug: "department-of-defense", sector: "defense", tickers: ["LMT", "RTX", "NOC", "BA", "HII", "GD"] },
    { slug: "environmental-protection-agency", sector: "energy", tickers: ["CVX", "XOM"] },
    { slug: "food-and-drug-administration", sector: "pharma", tickers: ["PFE"] },
    { slug: "securities-and-exchange-commission", sector: "finance", tickers: ALL_TICKERS },
    { slug: "federal-trade-commission", sector: "tech_ai", tickers: ["MSFT", "NVDA", "AAPL", "GOOGL", "CRM"] },
  ];

  console.log("  Fetching significant agency rules...");
  for (const agency of agencies) {
    try {
      const url = `https://www.federalregister.gov/api/v1/documents.json?conditions%5Bagencies%5D%5B%5D=${agency.slug}&conditions%5Btype%5D%5B%5D=RULE&conditions%5Bsignificant%5D=1&conditions%5Bpublication_date%5D%5Bgte%5D=${START_DATE}&conditions%5Bpublication_date%5D%5Blte%5D=${END_DATE}&per_page=50&order=newest`;

      const resp = await fetch(url);
      if (!resp.ok) continue;
      const data = await resp.json();
      const results = data.results || [];

      let count = 0;
      for (const doc of results) {
        const title = doc.title || "Untitled rule";
        const eventDate = doc.publication_date;
        if (!eventDate) continue;

        await insertNewsEvent({
          headline: `${agency.slug.split("-").map((w) => w[0].toUpperCase() + w.slice(1)).join(" ")} rule: ${title}`.slice(0, 200),
          description: doc.abstract ? doc.abstract.slice(0, 300) : `Significant regulatory action`,
          url: doc.html_url || null,
          event_date: eventDate,
          category: "regulatory_action",
          sectors: [agency.sector, "insider_trading"],
          tickers: agency.tickers,
          significance: 4,
          source: "federalregister.gov",
        });
        count++;
      }
      console.log(`  ${agency.slug}: ${count} significant rules`);
    } catch (err) {
      console.error(`  Agency rules error for ${agency.slug}:`, err.message);
    }
    await sleep(500);
  }
}

// ---------------------------------------------------------------------------
// SOURCE 8: Congress.gov — Bill actions (introductions, committee passage,
// conference reports) that move markets before the vote
// ---------------------------------------------------------------------------
async function ingestBillActions() {
  if (process.env.SKIP_BILLS === "1") { console.log("Skipping bill actions"); return; }
  if (!CONGRESS_API_KEY) { console.log("Skipping bill actions (no CONGRESS_API_KEY)"); return; }
  console.log("\n=== Congress.gov: Bill Actions ===");

  // High-profile bills to track individually — these are the ones
  // that moved markets and are most likely to correlate with trades
  const TRACKED_BILLS = [
    // Defense
    { congress: 118, type: "hr", number: 2670, label: "FY2024 NDAA", sectors: ["defense"], tickers: ["LMT", "RTX", "NOC", "BA", "HII", "GD"] },
    { congress: 117, type: "hr", number: 7900, label: "FY2023 NDAA", sectors: ["defense"], tickers: ["LMT", "RTX", "NOC", "BA", "HII", "GD"] },
    { congress: 118, type: "hr", number: 815, label: "Ukraine/Israel supplemental", sectors: ["defense"], tickers: ["LMT", "RTX", "NOC", "BA", "GD"] },
    // Tech
    { congress: 118, type: "hr", number: 7521, label: "TikTok ban (Protecting Americans from Foreign Adversary Controlled Applications)", sectors: ["tech_ai"], tickers: ["GOOGL", "MSFT", "AAPL"] },
    { congress: 117, type: "hr", number: 4346, label: "CHIPS and Science Act", sectors: ["tech_ai"], tickers: ["NVDA", "MSFT", "AAPL", "GOOGL"] },
    // Energy
    { congress: 117, type: "hr", number: 5376, label: "Inflation Reduction Act", sectors: ["energy", "pharma"], tickers: ["CVX", "XOM", "TSLA", "PFE"] },
    // Finance / Debt ceiling
    { congress: 118, type: "hr", number: 3746, label: "Fiscal Responsibility Act (debt ceiling)", sectors: ["finance"], tickers: ALL_TICKERS },
    // Pharma
    { congress: 118, type: "s", number: 1339, label: "Pharmacy Benefit Manager Reform", sectors: ["pharma"], tickers: ["PFE"] },
  ];

  for (const bill of TRACKED_BILLS) {
    try {
      const url = `https://api.congress.gov/v3/bill/${bill.congress}/${bill.type}/${bill.number}/actions?api_key=${CONGRESS_API_KEY}&format=json&limit=100`;
      const resp = await fetch(url);
      if (!resp.ok) {
        console.log(`  Congress API error for ${bill.label}: ${resp.status}`);
        continue;
      }
      const data = await resp.json();
      const actions = data.actions || [];
      console.log(`  ${bill.label}: ${actions.length} actions`);

      for (const action of actions) {
        const date = action.actionDate;
        if (!date) continue;
        if (date < START_DATE || date > END_DATE) continue;

        const text = action.text || action.type || "Action taken";
        const actionLower = text.toLowerCase();

        // Determine significance based on the action type
        // Higher significance = more likely to move markets
        let significance = 2;
        let category = "bill_action";

        if (actionLower.includes("passed") || actionLower.includes("agreed to")) {
          significance = 5;
          category = "bill_passage";
        } else if (actionLower.includes("signed by president") || actionLower.includes("became public law")) {
          significance = 5;
          category = "bill_signed";
        } else if (actionLower.includes("committee") && (actionLower.includes("reported") || actionLower.includes("ordered"))) {
          significance = 4;
          category = "committee_action";
        } else if (actionLower.includes("introduced") || actionLower.includes("referred")) {
          significance = 3;
          category = "bill_introduced";
        } else if (actionLower.includes("conference") || actionLower.includes("amendment")) {
          significance = 3;
        } else if (actionLower.includes("veto") || actionLower.includes("pocket")) {
          significance = 5;
          category = "veto";
        }

        // Skip low-significance procedural actions
        if (significance < 3) continue;

        await insertNewsEvent({
          headline: `${bill.label}: ${text}`.slice(0, 200),
          description: `${bill.type.toUpperCase()} ${bill.number} (${bill.congress}th Congress) — ${text}`,
          url: `https://congress.gov/bill/${bill.congress}th-congress/${bill.type === "hr" ? "house-bill" : "senate-bill"}/${bill.number}`,
          event_date: date,
          category,
          sectors: [...bill.sectors, "insider_trading"],
          tickers: bill.tickers,
          significance,
          source: "congress.gov",
        });
      }
    } catch (err) {
      console.error(`  Bill actions error for ${bill.label}:`, err.message);
    }
    await sleep(500);
  }
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main() {
  console.log("News Events Ingestion");
  console.log(`Date range: ${START_DATE} to ${END_DATE}`);
  console.log(`Tracking ${ALL_TICKERS.length} tickers: ${ALL_TICKERS.join(", ")}`);
  console.log("");

  await ingestCongressEvents();
  await ingestBillActions();
  await ingestWhiteHouseActions();
  await ingestSECEvents();
  await ingestEarningsEvents();
  await ingestFDAEvents();
  await ingestDefenseContracts();
  await ingestPriceMovers();

  console.log("\n=== Done ===");
  console.log(`Inserted: ${insertCount} events`);
  console.log(`Skipped (duplicates): ${skipCount}`);
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
