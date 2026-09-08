#!/usr/bin/env bash
# One-command verification: install deps and run the edge-case tests against
# an in-memory Postgres (PGlite). No Supabase account needed.
set -euo pipefail
cd "$(dirname "$0")/.."
npm install --no-audit --no-fund
npm test
