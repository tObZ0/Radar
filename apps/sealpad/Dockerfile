# Sealpad on Fly.io. Settings are in fly.toml.
FROM node:22-slim AS build
RUN corepack enable
WORKDIR /app
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json tsconfig.base.json ./
COPY packages/sealpad-core packages/sealpad-core
COPY apps/sealpad apps/sealpad
RUN pnpm install --frozen-lockfile --filter @sealpad/web...
# These are built into the pages, so changing one needs a new deploy.
ARG NEXT_PUBLIC_SEALPAD_NETWORK=devnet
ARG NEXT_PUBLIC_SEALPAD_MAINNET_LAUNCH=
ARG NEXT_PUBLIC_SEALPAD_FEE_WALLET=
ENV NEXT_TELEMETRY_DISABLED=1 SEALPAD_STANDALONE=1
RUN pnpm --filter @sealpad/web build

FROM node:22-slim
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 SEALPAD_DATA_DIR=/data HOSTNAME=0.0.0.0 PORT=3100
WORKDIR /app
COPY --from=build /app/apps/sealpad/.next/standalone ./
COPY --from=build /app/apps/sealpad/.next/static apps/sealpad/.next/static
COPY --from=build /app/apps/sealpad/public apps/sealpad/public
EXPOSE 3100
CMD ["node", "apps/sealpad/server.js"]
