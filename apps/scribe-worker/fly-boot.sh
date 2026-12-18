#!/bin/sh
# Boot sequence for the Scribe worker on a Fly.io machine running a stock node:22 image.
# The machine clones the repository fresh on every start (see fly-machine.json), so a restart
# picks up the latest commit of the configured branch. Runs from the repository root.
set -e
corepack enable
pnpm install --frozen-lockfile --filter "@scribe/worker..."
pnpm --filter @scribe/db generate
pnpm --filter @scribe/db migrate:deploy
pnpm --filter @scribe/worker exec tsx src/ensure-admin.ts
exec pnpm --filter @scribe/worker start
