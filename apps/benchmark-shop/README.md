# Broken Shop

A small Next.js shop used as the Wayfix benchmark (plan section 13). It has the pages of a
real store: home, product list, product page, cart, checkout and sign-in.

**Status (M0):** pages scaffolded, no bugs seeded yet. In M3 about 80 accessibility bugs are
seeded on purpose and recorded in `benchmark/manifest.json`, with the fixed version kept on a
separate branch as ground truth. Do not "fix" bugs here outside the benchmark process.

```sh
pnpm --filter @wayfix/benchmark-shop dev   # http://localhost:3100
```
