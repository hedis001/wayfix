// Crawler (plan section 6, "Crawl"): robots.txt, sitemap.xml, same-site links breadth-first,
// template grouping and politeness limits. Visiting a page is injected, so the worker scans
// each page once and reuses its links, and tests can crawl without a browser.
import robotsParserModule from "robots-parser";
import { assertPublicHost, parseScanUrl } from "./url-safety.ts";

// robots-parser is CommonJS: Node's default import is the function itself, while its types
// describe an ES module default export, and bundlers differ again. Accept either shape.
type RobotsParser = (
  url: string,
  robotstxt: string,
) => {
  isAllowed(url: string, ua?: string): boolean | undefined;
  getCrawlDelay(ua?: string): number | undefined;
  getSitemaps(): string[];
};
const robotsModule = robotsParserModule as unknown as RobotsParser | { default: RobotsParser };
const robotsParser: RobotsParser =
  typeof robotsModule === "function" ? robotsModule : robotsModule.default;

/** How the crawler introduces itself (plan: identify the crawler honestly). */
export function defaultUserAgent(env: NodeJS.ProcessEnv = process.env): string {
  const info = env.WAYFIX_BOT_INFO_URL;
  return info ? `WayfixBot/0.1 (+${info})` : "WayfixBot/0.1";
}

export const CRAWL_LIMITS = {
  /** Most pages an audit can scan. */
  maxPages: 50,
  maxDepth: 3,
  /** Pages open at the same time on one site. */
  concurrency: 2,
  /** Minimum time between two page loads on the same site. */
  minIntervalMs: 1_000,
  /** Sitemap URLs read at most, across all sitemaps. */
  maxSitemapUrls: 1_000,
  /** Pages of the same template scanned at most (the rest are skipped). */
  samplesPerTemplate: 1,
} as const;

/** Links to files rather than pages. */
const NON_PAGE_EXTENSION =
  /\.(pdf|zip|gz|tgz|rar|7z|dmg|exe|msi|apk|jpe?g|png|gif|webp|avif|svg|ico|bmp|tiff?|mp[34]|m4[av]|mov|avi|webm|ogg|wav|flac|css|js|mjs|json|xml|txt|csv|xlsx?|docx?|pptx?|odt|ics|rss|atom|woff2?|ttf|eot)$/i;

/** Query parameters that only track visits and never change the page. */
const TRACKING_PARAM =
  /^(utm_[a-z]+|fbclid|gclid|dclid|msclkid|mc_cid|mc_eid|_ga|_gl|ref|igshid)$/i;

/** Hostnames that count as the same site: "www.example.com" and "example.com". */
export function siteKey(hostname: string): string {
  return hostname.toLowerCase().replace(/^www\./, "");
}

/**
 * Normalises a link for de-duplication: absolute, no fragment, no tracking parameters, no
 * default port. Returns null for anything that is not an http(s) page.
 */
export function normalizePageUrl(href: string, base?: string | URL): URL | null {
  let url: URL;
  try {
    url = new URL(href, base);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (url.username || url.password) return null;
  if (NON_PAGE_EXTENSION.test(url.pathname)) return null;
  url.hash = "";
  for (const name of [...url.searchParams.keys()]) {
    if (TRACKING_PARAM.test(name)) url.searchParams.delete(name);
  }
  url.searchParams.sort();
  if (url.pathname === "") url.pathname = "/";
  return url;
}

// ---------------------------------------------------------------------------------------------
// Templates: /products/1 and /products/2 are one page type, so they use one slot of the budget.

const NUMERIC = /^\d+$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HEX_ID = /^[0-9a-f]{12,}$/i;
/** Slugs with a trailing number or id, such as "blue-shirt-1234" or "post_42". */
const SLUG_WITH_ID = /^[a-z0-9]+(?:[-_][a-z0-9]+)*[-_]\d{2,}$/i;
/** ISO dates in paths: /2026/12/05/ or /2026-12-05/. */
const DATE_PART = /^(19|20)\d{2}(-\d{2}(-\d{2})?)?$/;

/** The path pattern of a URL: variable-looking segments become ":id". */
export function pathPattern(url: URL): string {
  const segments = url.pathname
    .split("/")
    .filter(Boolean)
    .map((s) => {
      const segment = decodeURIComponent(s);
      if (
        NUMERIC.test(segment) ||
        UUID.test(segment) ||
        HEX_ID.test(segment) ||
        SLUG_WITH_ID.test(segment) ||
        DATE_PART.test(segment)
      ) {
        return ":id";
      }
      return segment.toLowerCase();
    });
  // Query strings select content (?page=2, ?id=7) more often than page types.
  const params = [...url.searchParams.keys()].sort();
  return `/${segments.join("/")}${params.length ? `?${params.join("&")}` : ""}`;
}

/**
 * Learns page templates while crawling. Path patterns catch numeric ids; for readable slugs
 * (/products/blue-shirt, /products/red-hat), two pages under the same parent path with the same
 * DOM structure mark every sibling as one template.
 */
export class TemplateIndex {
  private readonly counts = new Map<string, number>();
  /** Parent paths whose children share one template, e.g. "/products". */
  private readonly learnedParents = new Set<string>();
  /** DOM hash of the pages seen under each parent path. */
  private readonly structureByParent = new Map<string, Set<string>>();

  private readonly samplesPerTemplate: number;

  constructor(samplesPerTemplate: number = CRAWL_LIMITS.samplesPerTemplate) {
    this.samplesPerTemplate = samplesPerTemplate;
  }

  keyFor(url: URL): string {
    const pattern = pathPattern(url);
    const parent = parentOf(pattern);
    if (parent !== null && this.learnedParents.has(parent) && !pattern.includes("?")) {
      return `${parent}/*`;
    }
    return pattern;
  }

  /** Whether the template of this URL still has room in the budget. */
  hasRoom(url: URL): boolean {
    return (this.counts.get(this.keyFor(url)) ?? 0) < this.samplesPerTemplate;
  }

  /** Reserves a slot for a URL about to be visited; returns its template key. */
  reserve(url: URL): string {
    const key = this.keyFor(url);
    this.counts.set(key, (this.counts.get(key) ?? 0) + 1);
    return key;
  }

  /**
   * Records the DOM structure of a visited page. Returns the template key to store: the learned
   * wildcard when this page proved its siblings are one template.
   */
  recordStructure(url: URL, domHash: string | null): string {
    const pattern = pathPattern(url);
    const parent = parentOf(pattern);
    if (!domHash || parent === null || pattern.includes("?") || pattern.endsWith(":id")) {
      return this.keyFor(url);
    }
    const seen = this.structureByParent.get(parent) ?? new Set<string>();
    if (seen.has(domHash) && !this.learnedParents.has(parent)) {
      this.learnedParents.add(parent);
      // Every sibling visited so far now counts against the one wildcard template.
      this.counts.set(`${parent}/*`, this.samplesPerTemplate);
    }
    seen.add(domHash);
    this.structureByParent.set(parent, seen);
    return this.keyFor(url);
  }
}

/** "/products/blue-shirt" -> "/products"; the root and top-level pages have no parent. */
function parentOf(pattern: string): string | null {
  const path = pattern.split("?")[0] ?? pattern;
  const segments = path.split("/").filter(Boolean);
  if (segments.length < 2) return null;
  return `/${segments.slice(0, -1).join("/")}`;
}

// ---------------------------------------------------------------------------------------------
// robots.txt and sitemaps

export type FetchOptions = {
  allowHosts: readonly string[];
  userAgent: string;
  timeoutMs?: number;
  maxBytes?: number;
};

export type FetchedText = { status: number; url: string; text: string };

/**
 * GET with the same address guard as the browser: every redirect hop is checked before it is
 * followed. Returns null when the resource cannot be fetched at all.
 */
export async function guardedFetchText(
  input: string,
  options: FetchOptions,
): Promise<FetchedText | null> {
  let url = input;
  for (let hop = 0; hop < 5; hop++) {
    let parsed: URL;
    try {
      parsed = parseScanUrl(url, options.allowHosts);
      await assertPublicHost(parsed.hostname, options.allowHosts);
    } catch {
      return null;
    }
    let res: Response;
    try {
      res = await fetch(parsed, {
        redirect: "manual",
        headers: { "user-agent": options.userAgent, accept: "text/plain, application/xml, */*" },
        signal: AbortSignal.timeout(options.timeoutMs ?? 10_000),
      });
    } catch {
      return null;
    }
    const location = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && location) {
      await res.body?.cancel().catch(() => undefined);
      url = new URL(location, parsed).href;
      continue;
    }
    const text = await readLimited(res, options.maxBytes ?? 5_000_000);
    return { status: res.status, url: parsed.href, text };
  }
  return null;
}

async function readLimited(res: Response, maxBytes: number): Promise<string> {
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done || !value) break;
    chunks.push(value);
    size += value.byteLength;
    if (size >= maxBytes) {
      await reader.cancel().catch(() => undefined);
      break;
    }
  }
  return new TextDecoder().decode(Buffer.concat(chunks).subarray(0, maxBytes));
}

export type RobotsRules = {
  isAllowed(url: URL): boolean;
  sitemaps: string[];
  /** Crawl-delay for our user agent, in milliseconds, when the site sets one. */
  crawlDelayMs: number | null;
};

/** Our product token in robots.txt ("User-agent: WayfixBot"). */
export const ROBOTS_AGENT = "WayfixBot";

export function parseRobots(robotsUrl: string, status: number | null, body: string): RobotsRules {
  // RFC 9309: a missing robots.txt (4xx) allows everything; a server error (5xx) or no answer
  // means the site is unreachable and nothing may be crawled.
  if (status === null || status >= 500) {
    return { isAllowed: () => false, sitemaps: [], crawlDelayMs: null };
  }
  if (status >= 400) return { isAllowed: () => true, sitemaps: [], crawlDelayMs: null };

  const robots = robotsParser(robotsUrl, body);
  const delay = robots.getCrawlDelay(ROBOTS_AGENT);
  return {
    isAllowed: (url) => robots.isAllowed(url.href, ROBOTS_AGENT) !== false,
    sitemaps: robots.getSitemaps(),
    crawlDelayMs: typeof delay === "number" && delay > 0 ? Math.min(delay, 30) * 1000 : null,
  };
}

export async function loadRobots(origin: URL, options: FetchOptions): Promise<RobotsRules> {
  const robotsUrl = new URL("/robots.txt", origin).href;
  const res = await guardedFetchText(robotsUrl, { ...options, maxBytes: 500_000 });
  return parseRobots(robotsUrl, res?.status ?? null, res?.text ?? "");
}

/** <loc> values of a sitemap or sitemap index, decoded. */
export function parseSitemap(xml: string): { kind: "index" | "urlset"; locs: string[] } {
  const kind = /<sitemapindex[\s>]/i.test(xml) ? "index" : "urlset";
  const locs: string[] = [];
  for (const match of xml.matchAll(
    /<loc>\s*(?:<!\[CDATA\[)?\s*([^<\]]+?)\s*(?:\]\]>)?\s*<\/loc>/gi,
  )) {
    const loc = match[1]
      ?.replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'");
    if (loc) locs.push(loc);
  }
  return { kind, locs };
}

/** Page URLs from the site's sitemaps (one level of sitemap index), same site only. */
export async function loadSitemapUrls(
  start: URL,
  robots: RobotsRules,
  options: FetchOptions,
): Promise<URL[]> {
  const site = siteKey(start.hostname);
  const queue = robots.sitemaps.length
    ? robots.sitemaps.slice(0, 5)
    : [new URL("/sitemap.xml", start).href];
  const seenSitemaps = new Set<string>();
  const urls = new Map<string, URL>();

  for (let i = 0; i < queue.length && i < 10; i++) {
    const sitemapUrl = queue[i];
    if (!sitemapUrl || seenSitemaps.has(sitemapUrl)) continue;
    seenSitemaps.add(sitemapUrl);
    const res = await guardedFetchText(sitemapUrl, options);
    if (!res || res.status !== 200) continue;
    const { kind, locs } = parseSitemap(res.text);
    for (const loc of locs) {
      const url = normalizePageUrl(loc);
      if (!url || siteKey(url.hostname) !== site) continue;
      if (kind === "index") queue.push(url.href);
      else if (urls.size < CRAWL_LIMITS.maxSitemapUrls) urls.set(url.href, url);
    }
  }
  return [...urls.values()];
}

// ---------------------------------------------------------------------------------------------
// The crawl loop

export type VisitResult = {
  finalUrl: string;
  /** Hrefs found on the page, resolved against the final URL. */
  links: string[];
  /** Hash of the page's DOM structure, for template detection. */
  domHash: string | null;
};

export type CrawlEvent =
  | { type: "discovered"; pagesFound: number }
  | { type: "page"; url: string; templateKey: string; depth: number; done: number; total: number }
  | { type: "page-failed"; url: string; error: unknown };

export type CrawlOptions = {
  pageLimit: number;
  maxDepth?: number;
  allowHosts: readonly string[];
  userAgent: string;
  concurrency?: number;
  minIntervalMs?: number;
  /**
   * Scans the page (template key already decided) and returns its links. The crawler waits for
   * a politeness slot before calling it; call `throttle` before loading the page again (for
   * another viewport, say), so every load respects the interval.
   */
  visit: (
    url: URL,
    info: { templateKey: string; depth: number; throttle: () => Promise<void> },
  ) => Promise<VisitResult>;
  onEvent?: (event: CrawlEvent) => void | Promise<void>;
  /** Skip robots.txt and sitemap discovery (single-page audits). */
  skipDiscovery?: boolean;
  signal?: AbortSignal;
};

export type CrawlSummary = {
  visited: { url: string; finalUrl: string; templateKey: string; depth: number }[];
  failed: { url: string; error: unknown }[];
  skippedByRobots: number;
  skippedAsTemplate: number;
  usedSitemap: boolean;
  /** The signal stopped the crawl before the queue or the page limit ran out. */
  stoppedEarly: boolean;
};

export class CrawlBlockedError extends Error {
  constructor() {
    super("The site's robots.txt does not allow this page to be checked.");
    this.name = "CrawlBlockedError";
  }
}

/**
 * Breadth-first crawl of one site. The start URL is always visited first (unless robots.txt
 * forbids it); sitemap URLs join at depth 1, links found on pages at their page's depth + 1.
 */
export async function crawlSite(startUrl: URL, options: CrawlOptions): Promise<CrawlSummary> {
  const limit = Math.max(1, Math.min(options.pageLimit, CRAWL_LIMITS.maxPages));
  const maxDepth = options.maxDepth ?? CRAWL_LIMITS.maxDepth;
  const concurrency = options.concurrency ?? CRAWL_LIMITS.concurrency;
  const fetchOptions: FetchOptions = {
    allowHosts: options.allowHosts,
    userAgent: options.userAgent,
  };
  const site = siteKey(startUrl.hostname);
  const start = normalizePageUrl(startUrl.href) ?? startUrl;

  let robots: RobotsRules = { isAllowed: () => true, sitemaps: [], crawlDelayMs: null };
  if (!options.skipDiscovery) robots = await loadRobots(start, fetchOptions);
  if (!robots.isAllowed(start)) throw new CrawlBlockedError();
  const minInterval = Math.max(
    options.minIntervalMs ?? CRAWL_LIMITS.minIntervalMs,
    robots.crawlDelayMs ?? 0,
  );

  const templates = new TemplateIndex();
  const queued = new Set<string>([start.href]);
  const queue: { url: URL; depth: number }[] = [{ url: start, depth: 0 }];
  const summary: CrawlSummary = {
    visited: [],
    failed: [],
    skippedByRobots: 0,
    skippedAsTemplate: 0,
    usedSitemap: false,
    stoppedEarly: false,
  };

  const enqueue = (href: string, base: string | URL, depth: number) => {
    if (depth > maxDepth) return;
    const url = normalizePageUrl(href, base);
    if (!url || siteKey(url.hostname) !== site || queued.has(url.href)) return;
    queued.add(url.href);
    if (!robots.isAllowed(url)) {
      summary.skippedByRobots++;
      return;
    }
    queue.push({ url, depth });
  };

  if (limit > 1 && !options.skipDiscovery) {
    const fromSitemap = await loadSitemapUrls(start, robots, fetchOptions);
    summary.usedSitemap = fromSitemap.length > 0;
    for (const url of fromSitemap) enqueue(url.href, url, 1);
  }
  await options.onEvent?.({ type: "discovered", pagesFound: Math.min(queue.length, limit) });

  let nextSlot = 0;
  const waitForSlot = async () => {
    const now = Date.now();
    const at = Math.max(now, nextSlot);
    nextSlot = at + minInterval;
    if (at > now) await new Promise((r) => setTimeout(r, at - now));
  };

  let started = 0;
  const takeNext = (): { url: URL; depth: number; templateKey: string } | null => {
    while (queue.length > 0 && started < limit) {
      const item = queue.shift();
      if (!item) break;
      if (item.depth > 0 && !templates.hasRoom(item.url)) {
        summary.skippedAsTemplate++;
        continue;
      }
      started++;
      return { ...item, templateKey: templates.reserve(item.url) };
    }
    return null;
  };

  const visitedFinal = new Set<string>();
  let active = 0;
  await new Promise<void>((resolve) => {
    const pump = () => {
      if (options.signal?.aborted) {
        summary.stoppedEarly ||= queue.length > 0 && started < limit;
        if (active === 0) resolve();
        return;
      }
      while (active < concurrency) {
        const next = takeNext();
        if (!next) break;
        active++;
        void (async () => {
          try {
            await waitForSlot();
            const result = await options.visit(next.url, {
              templateKey: next.templateKey,
              depth: next.depth,
              throttle: waitForSlot,
            });
            const final = normalizePageUrl(result.finalUrl) ?? next.url;
            const templateKey = templates.recordStructure(final, result.domHash);
            if (!visitedFinal.has(final.href)) {
              visitedFinal.add(final.href);
              queued.add(final.href);
              summary.visited.push({
                url: next.url.href,
                finalUrl: final.href,
                templateKey,
                depth: next.depth,
              });
            }
            // Redirects off the site are not followed further.
            if (siteKey(final.hostname) === site) {
              for (const link of result.links) enqueue(link, final, next.depth + 1);
            }
            await options.onEvent?.({
              type: "page",
              url: final.href,
              templateKey,
              depth: next.depth,
              done: summary.visited.length + summary.failed.length,
              total: Math.min(limit, started + queue.length),
            });
          } catch (error) {
            summary.failed.push({ url: next.url.href, error });
            await options.onEvent?.({ type: "page-failed", url: next.url.href, error });
          } finally {
            active--;
            pump();
            if (active === 0 && (queue.length === 0 || started >= limit)) resolve();
          }
        })();
      }
      if (active === 0) resolve();
    };
    pump();
  });

  return summary;
}
