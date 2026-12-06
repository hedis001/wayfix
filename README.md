# Wayfix

Wayfix scans a website for accessibility problems, explains each one in plain language, and
produces a verified code fix, delivered as a ready-to-merge pull request when the site's
repository is connected.

> **Status:** M2 done (crawling, keyboard checks, sign-in and sites). Enter a URL and check one
> page or crawl the site: robots.txt and sitemap.xml are respected, repeated page types are
> scanned once, and every page is checked on desktop and mobile, with a keyboard walk (focus
> visible, focus hidden by sticky content, traps, click-only controls, skip links) and in dark
> mode when the site has one. Progress streams live. The report groups a shared component into
> one issue across pages, with plain-language explanations, WCAG 2.2 and EN 301 549 references,
> and the affected elements outlined on a screenshot. Each audit also has a printable full
> report (`/audits/<id>/report`); see [an example](docs/examples/full-report-w3c-demo.pdf). Sign
> in with GitHub to add your sites: once you prove you own a domain, its crawls go up to 50
> pages.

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
  scanner/          Crawler, Playwright + axe-core scan, keyboard checks, SSRF guard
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

## Sign-in and sites

Wayfix signs people in with GitHub. To try it locally, create an OAuth App at
https://github.com/settings/developers with:

- Homepage URL: `http://localhost:3000`
- Authorization callback URL: `http://localhost:3000/api/auth/github/callback` (in general,
  `<APP_URL>/api/auth/github/callback`)

Then put its client id and a client secret in `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET`
(in `.env`, or in your shell for `docker compose`). Wayfix asks for no scopes: it reads only the
public profile and does not keep the GitHub token. Without these settings the sign-in page says
sign-in is not configured. Under `pnpm dev`, `AUTH_DEV_LOGIN=1` adds "Sign in as the local
developer", which needs no GitHub app; production builds ignore it.

Signed in, **Your sites** lists your domains. Add one, then prove you own it in either way:

- a DNS TXT record `wayfix-site-verification=<token>` on the host or the bare domain, or
- `<meta name="wayfix-site-verification" content="<token>">` in the homepage's `<head>`.

A verified site can be crawled up to 50 pages; others stop at `SCAN_MAX_PAGES_ANONYMOUS`.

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
production. Anonymous scans are limited per IP per day (`SCAN_RATE_LIMIT_PER_DAY`, default 5),
signed-in scans per account (`SCAN_USER_LIMIT_PER_DAY`, default 50), and crawls separately
(`SCAN_CRAWL_LIMIT_PER_DAY`, default 10). Crawls stop at `SCAN_MAX_PAGES_ANONYMOUS` pages
(default 5) unless the site is verified by its signed-in owner, then at 50. The crawler
identifies itself as `WayfixBot`, obeys robots.txt (including `Crawl-delay`), opens at most 2
pages of a site at once and waits at least 1 second between page loads. See
`docs/decisions/0002-scanning-safety-and-explanations.md`,
`docs/decisions/0003-crawler-and-keyboard-checks.md` and
`docs/decisions/0004-sign-in-and-site-verification.md`.

## License

MIT
