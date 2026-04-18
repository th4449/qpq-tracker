#!/usr/bin/env bash
# scripts/deploy.sh
# One-step deployment script for QPQ Tracker.
# Initializes git if needed, links to Vercel, sets env vars, and deploys.
#
# Usage:
#   chmod +x scripts/deploy.sh
#   ./scripts/deploy.sh

set -euo pipefail

echo "=== QPQ Tracker Deployment ==="
echo ""

# --- 1. Ensure we are in the project root ---
if [ ! -f "package.json" ]; then
  echo "ERROR: Run this script from the qpq-tracker project root."
  exit 1
fi

# --- 2. Check that .env.local exists ---
if [ ! -f ".env.local" ]; then
  echo "ERROR: .env.local not found. Copy .env.example and fill in your keys."
  exit 1
fi

# --- 3. Install dependencies if needed ---
if [ ! -d "node_modules" ]; then
  echo "Installing dependencies..."
  npm install
fi

# --- 4. Run the build to catch errors before deploying ---
echo ""
echo "Building project..."
npm run build
echo "Build succeeded."

# --- 5. Initialize git if needed ---
if [ ! -d ".git" ]; then
  echo ""
  echo "Initializing git repository..."
  git init
  git add -A
  git commit -m "Initial commit - QPQ Tracker"
fi

# --- 6. Link to Vercel if not already linked ---
if [ ! -f ".vercel/project.json" ]; then
  echo ""
  echo "Linking to Vercel..."
  echo "When prompted, select your team and confirm the project settings."
  npx vercel link
fi

# --- 7. Set environment variables ---
echo ""
echo "Setting environment variables in Vercel..."

# Read values from .env.local
SUPABASE_URL=$(grep "NEXT_PUBLIC_SUPABASE_URL" .env.local | cut -d'=' -f2 | tr -d ' ')
SUPABASE_ANON=$(grep "NEXT_PUBLIC_SUPABASE_ANON_KEY" .env.local | cut -d'=' -f2 | tr -d ' ')
SUPABASE_SRK=$(grep "SUPABASE_SERVICE_ROLE_KEY" .env.local | cut -d'=' -f2 | tr -d ' ')
FEC_KEY=$(grep "OPENFEC_API_KEY" .env.local | cut -d'=' -f2 | tr -d ' ')
CONGRESS_KEY=$(grep "CONGRESS_API_KEY" .env.local | cut -d'=' -f2 | tr -d ' ')

# Generate a fresh CRON_SECRET if not already in .env.local
CRON_SECRET=$(grep "CRON_SECRET" .env.local 2>/dev/null | cut -d'=' -f2 | tr -d ' ' || true)
if [ -z "$CRON_SECRET" ]; then
  CRON_SECRET=$(openssl rand -hex 32)
  echo "CRON_SECRET=$CRON_SECRET" >> .env.local
  echo "Generated CRON_SECRET and added to .env.local"
fi

# Push each variable to Vercel (production + preview + development)
echo "$SUPABASE_URL" | npx vercel env add NEXT_PUBLIC_SUPABASE_URL production preview development --force 2>/dev/null || true
echo "$SUPABASE_ANON" | npx vercel env add NEXT_PUBLIC_SUPABASE_ANON_KEY production preview development --force 2>/dev/null || true
echo "$SUPABASE_SRK" | npx vercel env add SUPABASE_SERVICE_ROLE_KEY production preview development --force 2>/dev/null || true
echo "$FEC_KEY" | npx vercel env add OPENFEC_API_KEY production preview development --force 2>/dev/null || true
echo "$CONGRESS_KEY" | npx vercel env add CONGRESS_API_KEY production preview development --force 2>/dev/null || true
echo "$CRON_SECRET" | npx vercel env add CRON_SECRET production preview development --force 2>/dev/null || true

echo "Environment variables configured."

# --- 8. Deploy to production ---
echo ""
echo "Deploying to production..."
npx vercel --prod

echo ""
echo "=== Deployment complete ==="
echo ""
echo "Next steps:"
echo "  1. Visit your Vercel dashboard to confirm the cron job is registered"
echo "  2. The cron runs every Monday at 6 AM UTC automatically"
echo "  3. To trigger a manual refresh, run:"
echo "     curl -H 'Authorization: Bearer $CRON_SECRET' https://YOUR-URL.vercel.app/api/cron/refresh"
echo ""
