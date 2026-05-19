#!/usr/bin/env bash

# scripts/run-all.sh
#
# Master runner for QPQ Tracker data ingestion and cleanup.
# Sequences every script in dependency order. Each step logs to
# logs/ with a timestamp so you can resume after a failure.
#
# Usage:
#   ./scripts/run-all.sh              # run everything from the beginning
#   ./scripts/run-all.sh --from 5     # resume from step 5
#   ./scripts/run-all.sh --dry-run    # pass --dry-run to every script that supports it
#   ./scripts/run-all.sh --step 7     # run only step 7
#
# Prerequisites:
#   - cd into the qpq-tracker directory first
#   - .env.local must have all required keys (see check below)
#   - npm install must have been run
#   - Supabase migrations must be current (step 1 handles this)

set -euo pipefail

# ---------------------------------------------------------------------------
# Parse arguments
# ---------------------------------------------------------------------------
FROM_STEP=1
ONLY_STEP=""
DRY_RUN=""

while [[ $# -gt 0 ]]; do
  case "$1" in
    --from)   FROM_STEP="$2"; shift 2 ;;
    --step)   ONLY_STEP="$2"; shift 2 ;;
    --dry-run) DRY_RUN="--dry-run"; shift ;;
    *) echo "Unknown arg: $1"; exit 1 ;;
  esac
done

# ---------------------------------------------------------------------------
# Setup
# ---------------------------------------------------------------------------
LOGDIR="logs/run-all-$(date +%Y%m%d-%H%M%S)"
mkdir -p "$LOGDIR"

GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m'

pass() { echo -e "${GREEN}PASS${NC} Step $1 — $2"; }
fail() { echo -e "${RED}FAIL${NC} Step $1 — $2 (see $LOGDIR/step-$1.log)"; }
skip() { echo -e "${YELLOW}SKIP${NC} Step $1 — $2"; }

should_run() {
  local step=$1
  if [[ -n "$ONLY_STEP" ]]; then
    [[ "$step" == "$ONLY_STEP" ]]
  else
    [[ "$step" -ge "$FROM_STEP" ]]
  fi
}

run_step() {
  local step=$1
  local label=$2
  shift 2
  local logfile="$LOGDIR/step-$step.log"

  if ! should_run "$step"; then
    skip "$step" "$label"
    return 0
  fi

  echo ""
  echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
  echo "  Step $step — $label"
  echo "  $(date '+%Y-%m-%d %H:%M:%S')"
  echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"

  if "$@" 2>&1 | tee "$logfile"; then
    pass "$step" "$label"
    echo "$step $label PASS $(date)" >> "$LOGDIR/summary.txt"
  else
    fail "$step" "$label"
    echo "$step $label FAIL $(date)" >> "$LOGDIR/summary.txt"
    echo ""
    echo "To resume from the next step, run:"
    echo "  ./scripts/run-all.sh --from $((step + 1))"
    exit 1
  fi
}

# ---------------------------------------------------------------------------
# Env var check
# ---------------------------------------------------------------------------
echo ""
echo "Checking .env.local for required keys..."

MISSING=0
for KEY in NEXT_PUBLIC_SUPABASE_URL SUPABASE_SERVICE_ROLE_KEY FEC_API_KEY OPENFEC_API_KEY CONGRESS_API_KEY; do
  if grep -q "^${KEY}=" .env.local 2>/dev/null; then
    echo "  $KEY — found"
  else
    echo -e "  ${RED}$KEY — MISSING${NC}"
    MISSING=1
  fi
done

# Optional keys (scripts degrade gracefully without them)
for KEY in REGULATIONS_GOV_API_KEY OPENCORPORATES_API_TOKEN OPENSANCTIONS_API_KEY FMP_API_KEY FINNHUB_API_KEY; do
  if grep -q "^${KEY}=" .env.local 2>/dev/null; then
    echo "  $KEY — found"
  else
    echo -e "  ${YELLOW}$KEY — missing (optional, step will skip gracefully)${NC}"
  fi
done

if [[ "$MISSING" -eq 1 ]]; then
  echo ""
  echo "Required keys missing. Add them to .env.local and retry."
  exit 1
fi

echo ""
echo "All required keys present. Starting ingestion pipeline."
echo "Logs will be written to $LOGDIR/"
echo ""

# ═══════════════════════════════════════════════════════════════════════════
#  PHASE A — Database migrations and structural setup
# ═══════════════════════════════════════════════════════════════════════════

run_step 1 "Apply pending Supabase migrations (remote)" \
  npx supabase db push --linked

# ═══════════════════════════════════════════════════════════════════════════
#  PHASE B — Cleanup scripts (fast, no external API calls)
# ═══════════════════════════════════════════════════════════════════════════

run_step 2 "Normalize entity names" \
  node scripts/cleanup/normalize-entity-names.js $DRY_RUN

run_step 3 "Backfill description sources" \
  node scripts/cleanup/backfill-description-sources.js $DRY_RUN

run_step 4 "Enrich relationship descriptions" \
  node scripts/cleanup/enrich-relationship-descriptions.js $DRY_RUN

run_step 5 "Assign sector tags to untagged entities" \
  node scripts/cleanup/assign-sector-tags.js $DRY_RUN

run_step 6 "Add corporate structure edges (subsidiary, parent, owned_by)" \
  node scripts/cleanup/corporate-structure-edges.js $DRY_RUN

# ═══════════════════════════════════════════════════════════════════════════
#  PHASE C — Congress.gov ingestion (free API, moderate rate limit)
# ═══════════════════════════════════════════════════════════════════════════

run_step 7 "Refresh Congress member roster" \
  node scripts/ingest/congress-members.js

run_step 8 "Add legislator held_office and committee membership edges" \
  node scripts/ingest/congress-legislator-edges.js

run_step 9 "Refresh Congressional votes" \
  node scripts/ingest/congress-votes.js

run_step 10 "Refresh Congressional bills" \
  node scripts/ingest/congress-bills.js

# ═══════════════════════════════════════════════════════════════════════════
#  PHASE D — FEC ingestion (rate-limited, longest phase)
#  FEC allows ~1000 requests/hr with a key. Each step respects this.
# ═══════════════════════════════════════════════════════════════════════════

run_step 11 "PAC relationship backfill (funded_by edges from top donors)" \
  node scripts/ingest/pac-relationship-backfill.js $DRY_RUN

run_step 12 "FEC PAC disbursements (Schedule B + E outflows) — top 50" \
  node scripts/ingest/fec-pac-outflows.js --top 50

run_step 13 "FEC PAC inflows (Schedule A receipts) — AIPAC smoke test" \
  node scripts/ingest/fec-pac-inflows.js --pac AIPAC --max-pages 50

run_step 14 "FEC PAC inflows — top 25 PACs by outflow (3-4 hours)" \
  node scripts/ingest/fec-pac-inflows.js --top 25

run_step 15 "FEC all-candidates donation refresh" \
  node scripts/ingest/fec-all-candidates.js

run_step 16 "Election results refresh" \
  node scripts/ingest/election-results.js

# ═══════════════════════════════════════════════════════════════════════════
#  PHASE E — Federal Register + regulations (free APIs)
# ═══════════════════════════════════════════════════════════════════════════

run_step 17 "Federal Register rules and proposed rules" \
  node scripts/ingest/federal-register.js --year 2024

run_step 18 "Federal Register 2023 backfill" \
  node scripts/ingest/federal-register.js --year 2023

run_step 19 "Regulations.gov public comments" \
  node scripts/ingest/regulations-gov.js

# ═══════════════════════════════════════════════════════════════════════════
#  PHASE F — Lobbying, sanctions, contracts (free or keyed APIs)
# ═══════════════════════════════════════════════════════════════════════════

run_step 20 "LDA lobbying filings (all sectors)" \
  node scripts/ingest/lda-all-sectors.js

run_step 21 "USASpending federal contracts and grants" \
  node scripts/ingest/usa-spending.js --seed

run_step 22 "FARA foreign agent filings" \
  node scripts/ingest/fara-filings.js

run_step 23 "News events aggregation" \
  node scripts/ingest/news-events.js

# ═══════════════════════════════════════════════════════════════════════════
#  PHASE G — Optional enrichment (requires paid API keys)
# ═══════════════════════════════════════════════════════════════════════════

if grep -q "^OPENCORPORATES_API_TOKEN=" .env.local 2>/dev/null; then
  run_step 24 "OpenCorporates corporate records" \
    node scripts/ingest/opencorporates.js
else
  skip 24 "OpenCorporates (OPENCORPORATES_API_TOKEN not set)"
fi

if grep -q "^OPENSANCTIONS_API_KEY=" .env.local 2>/dev/null; then
  run_step 25 "OpenSanctions PEP and sanctions data" \
    node scripts/ingest/opensanctions.js
else
  skip 25 "OpenSanctions (OPENSANCTIONS_API_KEY not set)"
fi

if grep -q "^FINNHUB_API_KEY=" .env.local 2>/dev/null; then
  run_step 26 "Congressional stock trades (EFD + Finnhub)" \
    node scripts/ingest/efd-trades.js
else
  skip 26 "EFD trades (FINNHUB_API_KEY not set)"
fi

# ═══════════════════════════════════════════════════════════════════════════
#  PHASE H — Audit and verification
# ═══════════════════════════════════════════════════════════════════════════

run_step 27 "FEC reconciliation audit (top 25 PACs)" \
  node scripts/audit/fec-reconciliation.js --top 25

run_step 28 "Post-ingestion verification" \
  node scripts/audit/post-ingest-verification.js

# ═══════════════════════════════════════════════════════════════════════════
#  Done
# ═══════════════════════════════════════════════════════════════════════════

echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "  ALL STEPS COMPLETE"
echo "  Logs: $LOGDIR/"
echo "  Summary: $LOGDIR/summary.txt"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo ""
echo "Next steps:"
echo "  1. Review $LOGDIR/summary.txt for any issues"
echo "  2. Check docs/reports/QPQ-FEC-Reconciliation.md for PAC accuracy"
echo "  3. git add -A && git commit -m 'Post-ingestion data refresh'"
echo "  4. git push && trigger a Vercel deploy"
echo ""
