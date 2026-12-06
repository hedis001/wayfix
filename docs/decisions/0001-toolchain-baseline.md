# 0001: Toolchain baseline

Date: 2026-11-20 · Status: accepted

## Context

The plan (section 5) says to pin the latest stable version of each tool at the start. A few
"latest" versions conflict with each other or with later milestones, and one tool from the
plan is no longer distributed.

## Decision

- **Node 24 LTS for CI and Docker** (`.nvmrc`, Dockerfile). Node 26 is the newer LTS, but 24
  is supported until April 2028 (past the 16-week plan), still ships corepack, and every
  dependency supports it. **Local development allows Node 22.18+** (`engines`): 22.18 is the
  first 22.x with built-in TypeScript type stripping, which the worker relies on.
- **pnpm 12 + Turborepo 2**, as planned. pnpm is pinned through `packageManager`.
- **TypeScript 6.0, not 7.** TypeScript 7 (the native Go compiler) is outside
  typescript-eslint's supported range, and M5 relies on the compiler API through ts-morph.
  Revisit when both support 7.
- **ESLint 9, not 10.** `eslint-plugin-jsx-a11y`, central to this project, declares support
  up to ESLint 9 only.
- **Workspace packages ship TypeScript source.** The worker runs `.ts` files directly with
  Node's built-in type stripping (`erasableSyntaxOnly` enforces compatible syntax), so it has
  no build step; Next.js compiles shared packages through `transpilePackages`.
- **RustFS instead of MinIO for local object storage.** MinIO stopped publishing community
  Docker images in 2025 and the `minio/minio` Docker Hub repository is gone. RustFS is an
  S3-compatible server that still publishes images. The app speaks only the S3 API, so the
  local server stays swappable (production is still Cloudflare R2). The bucket is created with
  the AWS CLI, not a vendor tool.

## Consequences

Contributors need Node 22.18 or later. Upgrading to TypeScript 7 or ESLint 10 is a version bump
once the ecosystem catches up, recorded in a new decision.
