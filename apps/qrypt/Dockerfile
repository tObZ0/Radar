# Build from the repository root: docker build -f apps/qrypt/Dockerfile .
FROM node:22-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/xlayer-pqc packages/xlayer-pqc
COPY apps/qrypt apps/qrypt
RUN pnpm install --frozen-lockfile --filter @qrypt/web --filter xlayer-pqc
# Public values only. NEXT_PUBLIC_* ends up in the browser bundle.
ARG NEXT_PUBLIC_QRYPT_VERIFIER_ADDRESS=
ENV NEXT_PUBLIC_QRYPT_VERIFIER_ADDRESS=$NEXT_PUBLIC_QRYPT_VERIFIER_ADDRESS
RUN pnpm --filter @qrypt/web build && rm -rf apps/qrypt/.next/cache

FROM node:22-slim
WORKDIR /app/apps/qrypt
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=8080
COPY --from=build --chown=node:node /app /app
USER node
EXPOSE 8080
CMD ["node", "node_modules/next/dist/bin/next", "start"]
