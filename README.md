# Wayfix

Wayfix scans a website for accessibility problems, explains each one in plain language, and
produces a verified code fix, delivered as a ready-to-merge pull request when the site's
repository is connected.

> **Status:** M0 (setup). Nothing scans yet. See the roadmap in the project plan.

> **Disclaimer:** no automated tool can certify legal compliance. Wayfix reports and fixes what
> it can detect, and lists what needs manual review.

## Repository layout

```
apps/
  web/              Next.js app: landing page, reports, REST API (port 3000)
  worker/           BullMQ worker: crawling, scanning, fixing
  benchmark-shop/   "Broken Shop", the benchmark target app (port 3100)
packages/
  shared/           Types and Zod schemas shared by every app
docs/decisions/     Short decision records
```

More packages (`scanner`, `issues`, `fixer`, `ai`, `github`, `db`, `source-stamp`) are added
in the milestone that first needs them.

## Requirements

- Node 22.18 or later (CI and Docker use Node 24, see `.nvmrc`)
- pnpm 12: `corepack enable` on Node 22 or 24, or `npm install -g pnpm@12` on Node 25+ (which
  no longer ships corepack)
- Docker with Compose

## Quick start

Everything in Docker:

```sh
docker compose up --build
curl http://localhost:3000/api/health
```

Or the data stores in Docker and the apps on your machine, with hot reload:

```sh
docker compose up -d postgres redis storage storage-init
cp .env.example .env
pnpm install
pnpm dev
```

| Service         | URL                              |
| --------------- | -------------------------------- |
| Web             | http://localhost:3000            |
| Health check    | http://localhost:3000/api/health |
| Broken Shop     | http://localhost:3100            |
| Storage (S3)    | http://localhost:9000            |
| Storage console | http://localhost:9001            |

## Scripts

| Command          | What it does                |
| ---------------- | --------------------------- |
| `pnpm dev`       | Run every app in watch mode |
| `pnpm build`     | Build every app             |
| `pnpm lint`      | ESLint in every package     |
| `pnpm typecheck` | TypeScript in every package |
| `pnpm test`      | Vitest in every package     |
| `pnpm format`    | Prettier                    |

## License

MIT
