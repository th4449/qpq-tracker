// src/app/api/cron/refresh/route.ts
// Weekly cron endpoint that refreshes all data pipelines.
// Triggered by Vercel's cron scheduler (see vercel.json).
// Protected by CRON_SECRET to prevent unauthorized access.
//
// Pipelines run in sequence to stay within rate limits:
//   1. FEC crypto PAC donations
//   2. FEC all-candidate donations (batched, advances cursor each run)
//   3. FEC Israel lobby independent expenditures
//   4. Congress votes for tracked bills
//   5. FARA filings (active registrations)
//   6. OpenCorporates enrichment (batch of un-enriched orgs)
//   7. OpenSanctions screening (batch of un-screened entities)
//   8. ProPublica Form 990 enrichment (think tank financials and officers)
//
// Each pipeline is wrapped in a try/catch so one failure does not
// prevent the others from running.

import { NextResponse } from "next/server";
import { createIngestClient } from "@/lib/ingest/db";
import { runFecCryptoPacs } from "@/lib/ingest/fec-crypto-pacs";
import { runFecAllCandidates } from "@/lib/ingest/fec-all-candidates";
import { runFecIsraelLobby } from "@/lib/ingest/fec-israel-lobby";
import { runCongressVotes } from "@/lib/ingest/congress-votes";
import { runFaraFilings } from "@/lib/ingest/fara-filings";
import { runOpenCorporates } from "@/lib/ingest/opencorporates";
import { runOpenSanctions } from "@/lib/ingest/opensanctions";
import { runProPublica990 } from "@/lib/ingest/propublica-990";
import { runFecEnergy } from "@/lib/ingest/fec-energy";
import { runFecDefense } from "@/lib/ingest/fec-defense";
import { runFecPharma } from "@/lib/ingest/fec-pharma";
import { runFecTech } from "@/lib/ingest/fec-tech";
import { runFecFinance } from "@/lib/ingest/fec-finance";
import { runFecSugar } from "@/lib/ingest/fec-sugar";
import { runFecCorn } from "@/lib/ingest/fec-corn";
import { runFecUtilities } from "@/lib/ingest/fec-utilities";
import { runFecInsurance } from "@/lib/ingest/fec-insurance";

// Vercel cron sends the CRON_SECRET as an Authorization header.
// Reject requests that do not match.
function verifyCronSecret(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    // If no secret is configured, allow the request (local dev).
    return true;
  }
  const authHeader = request.headers.get("authorization");
  return authHeader === `Bearer ${secret}`;
}

// Log a pipeline result to the cron_log table so we can audit runs.
async function logRun(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  sb: any,
  pipeline: string,
  success: boolean,
  details: Record<string, unknown>,
) {
  try {
    await sb.from("cron_log").insert({
      pipeline,
      success,
      details,
      ran_at: new Date().toISOString(),
    });
  } catch {
    // Non-critical; if the log table does not exist yet, just skip.
  }
}

export async function GET(request: Request) {
  // Auth check
  if (!verifyCronSecret(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const sb = createIngestClient();
  const fecKey = process.env.OPENFEC_API_KEY;
  const congressKey = process.env.CONGRESS_API_KEY;
  const ocToken = process.env.OPENCORPORATES_API_TOKEN;
  const osKey = process.env.OPENSANCTIONS_API_KEY;
  const results: Record<string, unknown> = {};
  const startTime = Date.now();

  // 1. FEC Crypto PACs
  if (fecKey) {
    try {
      const r = await runFecCryptoPacs(sb, fecKey);
      results.fec_crypto_pacs = { success: true, donations: r.donations };
      await logRun(sb, "fec_crypto_pacs", true, r);
    } catch (e) {
      results.fec_crypto_pacs = { success: false, error: (e as Error).message };
      await logRun(sb, "fec_crypto_pacs", false, { error: (e as Error).message });
    }
  } else {
    results.fec_crypto_pacs = { skipped: true, reason: "OPENFEC_API_KEY not set" };
  }

  // 2. FEC All Candidates (batched)
  if (fecKey) {
    try {
      const r = await runFecAllCandidates(sb, fecKey);
      results.fec_all_candidates = {
        success: true,
        donations: r.donations,
        membersProcessed: r.membersProcessed,
      };
      await logRun(sb, "fec_all_candidates", true, r);
    } catch (e) {
      results.fec_all_candidates = { success: false, error: (e as Error).message };
      await logRun(sb, "fec_all_candidates", false, { error: (e as Error).message });
    }
  } else {
    results.fec_all_candidates = { skipped: true, reason: "OPENFEC_API_KEY not set" };
  }

  // 3. FEC Israel Lobby
  if (fecKey) {
    try {
      const r = await runFecIsraelLobby(sb, fecKey);
      results.fec_israel_lobby = { success: true, ...r };
      await logRun(sb, "fec_israel_lobby", true, r);
    } catch (e) {
      results.fec_israel_lobby = { success: false, error: (e as Error).message };
      await logRun(sb, "fec_israel_lobby", false, { error: (e as Error).message });
    }
  } else {
    results.fec_israel_lobby = { skipped: true, reason: "OPENFEC_API_KEY not set" };
  }

  // 4. Congress Votes
  if (congressKey) {
    try {
      const r = await runCongressVotes(sb, congressKey);
      results.congress_votes = { success: true, votes: r.votes };
      await logRun(sb, "congress_votes", true, r);
    } catch (e) {
      results.congress_votes = { success: false, error: (e as Error).message };
      await logRun(sb, "congress_votes", false, { error: (e as Error).message });
    }
  } else {
    results.congress_votes = { skipped: true, reason: "CONGRESS_API_KEY not set" };
  }

  // 5. FARA Filings
  try {
    const r = await runFaraFilings(sb);
    results.fara_filings = {
      success: true,
      entities: r.entities,
      relationships: r.relationships,
    };
    await logRun(sb, "fara_filings", true, r);
  } catch (e) {
    results.fara_filings = { success: false, error: (e as Error).message };
    await logRun(sb, "fara_filings", false, { error: (e as Error).message });
  }

  // 6. OpenCorporates enrichment (batch)
  if (ocToken) {
    try {
      const r = await runOpenCorporates(sb, ocToken);
      results.opencorporates = { success: true, ...r };
      await logRun(sb, "opencorporates", true, r);
    } catch (e) {
      results.opencorporates = { success: false, error: (e as Error).message };
      await logRun(sb, "opencorporates", false, { error: (e as Error).message });
    }
  } else {
    results.opencorporates = { skipped: true, reason: "OPENCORPORATES_API_TOKEN not set" };
  }

  // 7. OpenSanctions screening (batch)
  if (osKey) {
    try {
      const r = await runOpenSanctions(sb, osKey);
      results.opensanctions = { success: true, ...r };
      await logRun(sb, "opensanctions", true, r);
    } catch (e) {
      results.opensanctions = { success: false, error: (e as Error).message };
      await logRun(sb, "opensanctions", false, { error: (e as Error).message });
    }
  } else {
    results.opensanctions = { skipped: true, reason: "OPENSANCTIONS_API_KEY not set" };
  }

  // 8. FEC Energy sector PAC contributions
  if (fecKey) {
    try {
      const r = await runFecEnergy(sb, fecKey);
      results.fec_energy = { success: true, ...r };
      await logRun(sb, "fec_energy", true, r);
    } catch (e) {
      results.fec_energy = { success: false, error: (e as Error).message };
      await logRun(sb, "fec_energy", false, { error: (e as Error).message });
    }
  } else {
    results.fec_energy = { skipped: true, reason: "OPENFEC_API_KEY not set" };
  }

  // 9. FEC Defense sector PAC contributions
  if (fecKey) {
    try {
      const r = await runFecDefense(sb, fecKey);
      results.fec_defense = { success: true, ...r };
      await logRun(sb, "fec_defense", true, r);
    } catch (e) {
      results.fec_defense = { success: false, error: (e as Error).message };
      await logRun(sb, "fec_defense", false, { error: (e as Error).message });
    }
  } else {
    results.fec_defense = { skipped: true, reason: "OPENFEC_API_KEY not set" };
  }

  // 10. FEC Pharma sector PAC contributions
  if (fecKey) {
    try {
      const r = await runFecPharma(sb, fecKey);
      results.fec_pharma = { success: true, ...r };
      await logRun(sb, "fec_pharma", true, r);
    } catch (e) {
      results.fec_pharma = { success: false, error: (e as Error).message };
      await logRun(sb, "fec_pharma", false, { error: (e as Error).message });
    }
  } else {
    results.fec_pharma = { skipped: true, reason: "OPENFEC_API_KEY not set" };
  }

  // 11. FEC Tech/AI sector PAC contributions
  if (fecKey) {
    try {
      const r = await runFecTech(sb, fecKey);
      results.fec_tech = { success: true, ...r };
      await logRun(sb, "fec_tech", true, r);
    } catch (e) {
      results.fec_tech = { success: false, error: (e as Error).message };
      await logRun(sb, "fec_tech", false, { error: (e as Error).message });
    }
  } else {
    results.fec_tech = { skipped: true, reason: "OPENFEC_API_KEY not set" };
  }

  // 12. FEC Finance/Banking sector PAC contributions
  if (fecKey) {
    try {
      const r = await runFecFinance(sb, fecKey);
      results.fec_finance = { success: true, ...r };
      await logRun(sb, "fec_finance", true, r);
    } catch (e) {
      results.fec_finance = { success: false, error: (e as Error).message };
      await logRun(sb, "fec_finance", false, { error: (e as Error).message });
    }
  } else {
    results.fec_finance = { skipped: true, reason: "OPENFEC_API_KEY not set" };
  }

  // 13. FEC Sugar sector PAC contributions
  if (fecKey) {
    try {
      const r = await runFecSugar(sb, fecKey);
      results.fec_sugar = { success: true, ...r };
      await logRun(sb, "fec_sugar", true, r);
    } catch (e) {
      results.fec_sugar = { success: false, error: (e as Error).message };
      await logRun(sb, "fec_sugar", false, { error: (e as Error).message });
    }
  } else {
    results.fec_sugar = { skipped: true, reason: "OPENFEC_API_KEY not set" };
  }

  // 14. FEC Corn sector PAC contributions
  if (fecKey) {
    try {
      const r = await runFecCorn(sb, fecKey);
      results.fec_corn = { success: true, ...r };
      await logRun(sb, "fec_corn", true, r);
    } catch (e) {
      results.fec_corn = { success: false, error: (e as Error).message };
      await logRun(sb, "fec_corn", false, { error: (e as Error).message });
    }
  } else {
    results.fec_corn = { skipped: true, reason: "OPENFEC_API_KEY not set" };
  }

  // 15. FEC Utilities sector PAC contributions
  if (fecKey) {
    try {
      const r = await runFecUtilities(sb, fecKey);
      results.fec_utilities = { success: true, ...r };
      await logRun(sb, "fec_utilities", true, r);
    } catch (e) {
      results.fec_utilities = { success: false, error: (e as Error).message };
      await logRun(sb, "fec_utilities", false, { error: (e as Error).message });
    }
  } else {
    results.fec_utilities = { skipped: true, reason: "OPENFEC_API_KEY not set" };
  }

  // 16. FEC Insurance sector PAC contributions
  if (fecKey) {
    try {
      const r = await runFecInsurance(sb, fecKey);
      results.fec_insurance = { success: true, ...r };
      await logRun(sb, "fec_insurance", true, r);
    } catch (e) {
      results.fec_insurance = { success: false, error: (e as Error).message };
      await logRun(sb, "fec_insurance", false, { error: (e as Error).message });
    }
  } else {
    results.fec_insurance = { skipped: true, reason: "OPENFEC_API_KEY not set" };
  }

  // 17. ProPublica Form 990 enrichment (no API key needed)
  try {
    const r = await runProPublica990(sb);
    results.propublica_990 = { success: true, ...r };
    await logRun(sb, "propublica_990", true, r);
  } catch (e) {
    results.propublica_990 = { success: false, error: (e as Error).message };
    await logRun(sb, "propublica_990", false, { error: (e as Error).message });
  }

  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
  return NextResponse.json({
    ok: true,
    elapsed_seconds: elapsed,
    pipelines: results,
  });
}

// Prevent Next.js from prerendering this route at build time.
export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

// Vercel cron needs a max duration hint for Pro plans.
// Hobby plan max is 60s; Pro is 300s.
export const maxDuration = 300;
