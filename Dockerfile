# One image definition for the web app and the worker (select with --target).
# The worker moves to the official Playwright image in M1, when browsers are needed.
FROM node:24-slim AS base
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
RUN corepack enable
WORKDIR /repo

FROM base AS build
COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm turbo run build --filter=@wayfix/web

FROM build AS web
ENV NODE_ENV=production
EXPOSE 3000
CMD ["pnpm", "--filter", "@wayfix/web", "start"]

FROM build AS worker
ENV NODE_ENV=production
CMD ["node", "apps/worker/src/index.ts"]
