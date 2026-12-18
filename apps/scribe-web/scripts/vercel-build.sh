#!/bin/sh
# Vercel build for apps/scribe-web (runs from apps/scribe-web, repo installed at the root).
# Accepts Scribe's own variable or the ones the Neon integration injects.
set -e
DB_URL="${SCRIBE_DATABASE_URL:-$DATABASE_URL}"
MIGRATE_URL="${SCRIBE_DATABASE_URL_UNPOOLED:-${DATABASE_URL_UNPOOLED:-$DB_URL}}"
if [ -z "$DB_URL" ]; then
  echo "No database configured: set SCRIBE_DATABASE_URL or connect a Neon database to this project." >&2
  exit 1
fi
cd ../..
pnpm --filter @scribe/db generate
# Migrations use the direct (non-pooled) connection.
SCRIBE_DATABASE_URL="$MIGRATE_URL" pnpm --filter @scribe/db migrate:deploy
cd apps/scribe-web
SCRIBE_DATABASE_URL="$DB_URL" pnpm exec next build
