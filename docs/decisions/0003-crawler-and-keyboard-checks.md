# 0003: Crawler, keyboard checks and variants

Status: accepted (M2)

## Context

M2 turns a single-page scan into a site audit (plan section 6: crawl, page preparation, layer 2
keyboard checks; plan M2: mobile viewport and colour scheme variants, live progress). The gate is
that a 50-page crawl finishes within the time target (under 10 minutes) and that repeated
components show as one issue.

## Decision

**Crawl and scan in one pass.** The crawler (`packages/scanner/src/crawl.ts`) does not fetch
pages itself: the worker's `visit` callback scans each page in the browser and hands back the
links it rendered. Each page loads once per viewport, and links that only exist after JavaScript
runs are still found. The crawler is plain code with an injected visit, so it is unit-tested
without a browser.

- **Order:** start page first, then sitemap URLs (as depth 1), then links breadth-first, same
  site only (`www.` is ignored), at most 3 links deep and 50 pages.
- **robots.txt:** parsed with `robots-parser` for the `WayfixBot` token, following RFC 9309: a
  missing file (4xx) allows everything, a server error (5xx) or no answer allows nothing. A
  disallowed start page fails the audit with a plain message. `Crawl-delay` raises the interval.
- **Politeness:** 2 pages at a time and at least 1 second between page loads on the site; the
  second viewport's load also waits for a slot.
- **Templates:** a path pattern turns ids, UUIDs, dates and numbered slugs into `:id`, so
  `/products/1` and `/products/2` use one slot. Readable slugs (`/products/blue-shirt`) are
  caught by structure: when two pages under the same parent have the same DOM fingerprint (tag
  tree to depth 6, runs of identical siblings collapsed), every other child of that parent counts
  as the same template and is skipped. With 2 pages in flight, one or two extra siblings may be
  scanned before the template is learned.
- **Time limit:** an audit stops starting pages after 12 minutes and reports what it has.

**Keyboard checks** (`keyboard.ts`) press Tab through the page in the desktop viewport,
after the axe scan and screenshots, with transitions, animations and the text caret disabled.

- _Focus visible (2.4.7):_ the focused element is captured, Tab moves on, and the same area is
  captured again. Byte-identical PNGs mean focus changed nothing on screen. This needs no image
  library and no programmatic re-focus, which would not reproduce `:focus-visible`. Checked once
  per element type, at most 25 times per page. An element that is focused while off screen or
  invisible also fails.
- _Focus not obscured (2.4.11):_ fails when every sample point inside the focused element hits
  a fixed or sticky element that does not contain it.
- _Focus order (2.4.3):_ jumps of more than 600 px back up the page are reported for review,
  not as failures. Visual order is a judgement.
- _Keyboard trap (2.1.2):_ focus that stays put after Tab, or cycles through a subset without
  passing the end of the page, unless the elements are inside a modal dialog.
- _Click-only controls (2.1.1):_ an element with an `onclick` attribute or a React or Vue click
  handler but no focusability is a violation. A pointer cursor alone is only a candidate for
  review. A focusable custom control with a click handler but no key handler is also flagged.
- _Skip link (2.4.1):_ reported for review when 5 or more Tab stops come before the main
  content and the first stop is not an in-page link. Without a `<main>`, axe's `bypass` and
  `landmark-one-main` already report it.
- Target size (2.5.8) stays with axe's `target-size` rule.

Keyboard findings use axe-style tags (`wcag2411`), so the issues package maps them to WCAG and
EN 301 549 with no special cases. Rule ids start with `kbd-` and have plain-language texts.

**Variants.** Every page is scanned at desktop (1280 × 800) and mobile (390 × 844, touch). The
dark colour scheme is checked only when the page restyles itself under
`prefers-color-scheme: dark` (computed colours compared). Then `color-contrast` and
`link-in-text-block` run again, and their findings form separate issues, because the fix lives in
different styles.

**Grouping across pages.** Fingerprints never included the URL, so a header button with no name
on 50 pages is one issue with 50 pages affected. Crops are capped at 5 per issue for the whole
audit, decided while scanning.

**Progress** is written to `audits.progress` by the worker and streamed by
`GET /api/v1/audits/:id/events` (Server-Sent Events), which reads the row once a second. That
works with any number of web instances and needs no Redis connection per client. The audit page
uses `EventSource`. Only stage changes are announced to screen readers; page counts update
visually.

**Limits until sign-in.** Anonymous audits may crawl up to 5 pages (`SCAN_MAX_PAGES_ANONYMOUS`).
The plan requires domain verification above 5, which arrives with GitHub sign-in and sites, the
remaining M2 item. Development hosts on the allowlist may crawl 50.

## Measurements

- Local 50-page test site, shared header with known bugs, desktop + mobile + keyboard: 50 pages
  (100 page loads) in 2 min 17 s. 1,950 findings grouped into 8 issues, each shared component
  once with 50 pages affected.
- Broken Shop (no bugs seeded yet, M3): 8 pages in 27 s, one product page skipped as a repeat
  template, and no false positives from the keyboard checks.

## Consequences

Keyboard and dark-mode checks add about 1–3 seconds per page. The pixel comparison can miss
indicators larger than 4 px around the element, or ones drawn on a parent. Those are reported as
failures, so the risk is a false "no focus" on unusual designs; it is checked once per element
type, which keeps such noise to one issue. Pages behind a modal dialog stop the keyboard walk,
which is recorded in the report's method section.
