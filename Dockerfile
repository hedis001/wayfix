# One image definition for every service (select with --target).
FROM node:24-slim AS base
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
RUN corepack enable
WORKDIR /repo

FROM base AS build
COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm turbo run build --filter=@wayfix/web --filter=@wayfix/benchmark-shop

FROM build AS web
ENV NODE_ENV=production
EXPOSE 3000
CMD ["pnpm", "--filter", "@wayfix/web", "start"]

# Applies database migrations, then exits.
FROM build AS migrate
CMD ["node", "packages/db/src/migrate.ts"]

FROM build AS benchmark-shop
ENV NODE_ENV=production
EXPOSE 3100
CMD ["pnpm", "--filter", "@wayfix/benchmark-shop", "start"]

# The worker needs Chromium and its system libraries: the official Playwright image ships both,
# at the same version as the playwright package (keep the two in step).
FROM mcr.microsoft.com/playwright:v1.65.2-noble AS worker
ENV NODE_ENV=production
WORKDIR /repo
COPY --from=build /repo /repo
CMD ["node", "apps/worker/src/index.ts"]
