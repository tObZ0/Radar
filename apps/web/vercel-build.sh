#!/bin/sh
# Vercel build, run from the monorepo root. The beast's own site also keeps its database schema current.
set -e
pnpm --filter @radar/db generate
if [ "$BEAST_SITE" = "1" ] && [ "$VERCEL_ENV" = "production" ] && [ -n "$DATABASE_URL" ]; then
  # Migrations take locks that connection poolers do not support, so prefer Neon's direct URL.
  DATABASE_URL="${DATABASE_URL_UNPOOLED:-$DATABASE_URL}" pnpm --filter @radar/db migrate:deploy
fi
pnpm --filter @radar/web build
