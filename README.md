# Wayfix

Wayfix scans a website for accessibility problems, explains each one in plain language, and
produces a verified code fix, delivered as a ready-to-merge pull request when the site's
repository is connected.

> **Status:** M1 (single-page scan). Enter a URL, get a report of grouped issues with
> plain-language explanations, WCAG 2.2 and EN 301 549 references, and the affected elements
> outlined on a screenshot. Each audit also has a printable full report (`/audits/<id>/report`):
> a plain-language summary for owners and managers, then technical details for developers. See
> [an example](docs/examples/full-report-w3c-demo.pdf) of W3C's deliberately inaccessible demo
> page, and the roadmap in the project plan.

> **Disclaimer:** no automated tool can certify legal compliance. Wayfix reports and fixes what
> it can detect, and lists what needs manual review.

## Repository layout

```
apps/
  web/              Next.js app: landing page, reports, REST API (port 3000)
  worker/           BullMQ worker: crawling, scanning, fixing
  benchmark-shop/   "Broken Shop", the benchmark target app (port 3100)
packages/
  shared/           Types, Zod schemas and queue names shared by every app
  db/               Drizzle schema, migrations and client (Postgres)
  storage/          S3 client for screenshots, crops and HTML snapshots
  scanner/          Playwright + axe-core page scan, with the SSRF guard
  issues/           Fingerprinting, grouping, severity, WCAG / EN 301 549 mapping
  ai/               Plain-language rule explanations (Claude)
docs/decisions/     Short decision records
```

More packages (`fixer`, `github`, `source-stamp`) are added in the milestone that first needs
them.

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

Then open http://localhost:3000 and scan `http://benchmark-shop:3100` (the Broken Shop, as the
worker sees it inside Docker). Set `ANTHROPIC_API_KEY` in your shell first to get plain-language
explanations; without it the report shows axe-core's own text.

Or the data stores in Docker and the apps on your machine, with hot reload:

```sh
docker compose up -d postgres redis storage storage-init
cp .env.example .env
pnpm install
pnpm --filter @wayfix/scanner exec playwright install chromium
pnpm --filter @wayfix/db migrate
pnpm dev
```

With this setup, scan the Broken Shop at `http://localhost:3100`.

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

Database: `pnpm --filter @wayfix/db generate` writes a migration after a schema change, and
`pnpm --filter @wayfix/db migrate` applies pending ones.

## Scanning safety

The scanner only reaches public addresses. The start URL, every redirect hop, every subresource
and every WebSocket are resolved and refused if any address is private, loopback, link-local
(including cloud metadata at 169.254.169.254) or otherwise reserved, and only ports 80 and 443
are allowed. `SCAN_HOST_ALLOWLIST` exempts named hosts for local testing; never set it in
production. Anonymous scans are limited per IP per day (`SCAN_RATE_LIMIT_PER_DAY`, default 5).
See `docs/decisions/0002-scanning-safety-and-explanations.md`.

## License

MIT
