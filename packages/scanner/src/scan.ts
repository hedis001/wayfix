// Single-page scan (plan section 6, layer 1): open the page in Chromium, run axe-core, and record
// each affected element's signature, position and a cropped screenshot.
import { AxeBuilder } from "@axe-core/playwright";
import type { NodeResult, Result } from "axe-core";
import type { Browser, BrowserContext, Page } from "playwright";
import type { ElementSignature } from "@wayfix/issues";
import { createHostGuard, parseScanUrl, assertPublicHost } from "./url-safety.ts";

export const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"];

export const VIEWPORTS = {
  desktop: { width: 1280, height: 800 },
  mobile: { width: 390, height: 844 },
} as const;
export type ViewportName = keyof typeof VIEWPORTS;

export type BoundingBox = { x: number; y: number; width: number; height: number };

export type ElementDetails = ElementSignature & { inForm: boolean; bbox: BoundingBox | null };

export type RawFinding = {
  ruleId: string;
  resultType: "violation" | "needs_review";
  impact: "critical" | "serious" | "moderate" | "minor" | null;
  tags: string[];
  help: string;
  description: string;
  helpUrl: string;
  /** Readable selector; frames are separated by " → ", shadow roots by " >> ". */
  selector: string;
  html: string;
  failureSummary: string | null;
  /** Null when the element is inside a frame or shadow root, or has gone from the page. */
  element: (ElementSignature & { inForm: boolean }) | null;
  bbox: BoundingBox | null;
  crop: Uint8Array | null;
  raw: { target: unknown; any: unknown; all: unknown; none: unknown };
};

export type PageScan = {
  requestedUrl: string;
  finalUrl: string;
  statusCode: number | null;
  title: string;
  viewport: ViewportName;
  screenshot: { data: Uint8Array; width: number; height: number };
  html: string;
  findings: RawFinding[];
  /** Requests refused by the address guard (private or unresolvable hosts). */
  blockedRequests: string[];
  axeVersion: string;
  durationMs: number;
};

export type ScanOptions = {
  viewport?: ViewportName;
  /** Hostnames exempt from the private-address checks (local test targets only). */
  allowHosts?: readonly string[];
  /** Page load timeout (plan: 30 seconds per page). */
  navigationTimeoutMs?: number;
  /** Most crops to capture per page; findings beyond this keep their bounding box only. */
  maxCrops?: number;
  userAgent?: string;
};

/** Full-page screenshots are cut at this height to bound memory and storage. */
const MAX_SCREENSHOT_HEIGHT = 16_000;
const MAX_HTML_CHARS = 5_000_000;
const CROP_PADDING = 16;

export function defaultUserAgent(env: NodeJS.ProcessEnv = process.env): string {
  const info = env.WAYFIX_BOT_INFO_URL;
  return info ? `WayfixBot/0.1 (+${info})` : "WayfixBot/0.1";
}

export async function scanPage(
  browser: Browser,
  inputUrl: string,
  options: ScanOptions = {},
): Promise<PageScan> {
  const started = Date.now();
  const allowHosts = options.allowHosts ?? [];
  const viewportName = options.viewport ?? "desktop";
  const url = parseScanUrl(inputUrl, allowHosts);
  await assertPublicHost(url.hostname, allowHosts);

  const context = await browser.newContext({
    viewport: VIEWPORTS[viewportName],
    userAgent: options.userAgent ?? defaultUserAgent(),
    acceptDownloads: false,
    serviceWorkers: "block",
    reducedMotion: "reduce",
    locale: "en-US",
  });
  const blockedRequests: string[] = [];

  try {
    await guardNetwork(context, allowHosts, blockedRequests);
    const page = await context.newPage();
    // No pop-ups or dialogs: close windows the page opens, dismiss alerts and prompts.
    // (Not context "page" events: axe opens a blank page of its own to merge frame results.)
    page.on("popup", (p) => void p.close().catch(() => undefined));
    page.on("dialog", (d) => void d.dismiss().catch(() => undefined));

    const response = await page.goto(url.href, {
      waitUntil: "load",
      timeout: options.navigationTimeoutMs ?? 30_000,
    });
    await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => undefined);
    await page.waitForTimeout(500);
    await triggerLazyContent(page);

    const axe = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
    const results: { result: Result; type: RawFinding["resultType"] }[] = [
      ...axe.violations.map((result) => ({ result, type: "violation" as const })),
      ...axe.incomplete.map((result) => ({ result, type: "needs_review" as const })),
    ];
    const nodes = results.flatMap(({ result, type }) =>
      result.nodes.map((node) => ({ result, type, node })),
    );

    const details = await elementDetails(
      page,
      nodes.map(({ node }) => simpleSelector(node)),
    );
    const screenshot = await fullPageScreenshot(page);

    const maxCrops = options.maxCrops ?? 40;
    const findings: RawFinding[] = [];
    for (const [i, { result, type, node }] of nodes.entries()) {
      const detail = details[i] ?? null;
      const bbox = detail?.bbox ?? null;
      const crop =
        bbox && findings.filter((f) => f.crop).length < maxCrops
          ? await cropElement(page, bbox, screenshot)
          : null;
      findings.push({
        ruleId: result.id,
        resultType: type,
        impact: (node.impact ?? result.impact ?? null) as RawFinding["impact"],
        tags: result.tags,
        help: result.help,
        description: result.description,
        helpUrl: result.helpUrl,
        selector: readableSelector(node.target),
        html: node.html.slice(0, 2_000),
        failureSummary: node.failureSummary ?? null,
        element: detail
          ? {
              tag: detail.tag,
              classes: detail.classes,
              role: detail.role,
              attributes: detail.attributes,
              landmarks: detail.landmarks,
              inForm: detail.inForm,
            }
          : null,
        bbox,
        crop,
        raw: { target: node.target, any: node.any, all: node.all, none: node.none },
      });
    }

    const html = (await page.content()).slice(0, MAX_HTML_CHARS);
    return {
      requestedUrl: url.href,
      finalUrl: page.url(),
      statusCode: response?.status() ?? null,
      title: (await page.title()).slice(0, 500),
      viewport: viewportName,
      screenshot,
      html,
      findings,
      blockedRequests,
      axeVersion: axe.testEngine.version,
      durationMs: Date.now() - started,
    };
  } finally {
    await context.close().catch(() => undefined);
  }
}

/**
 * Every request goes through the address guard. Playwright does not show redirect hops to
 * route handlers, so the guard fetches each request itself with redirects turned off and hands
 * the response to the browser; a redirect then arrives as a new request and is checked again.
 */
async function guardNetwork(
  context: BrowserContext,
  allowHosts: readonly string[],
  blocked: string[],
): Promise<void> {
  const isAllowed = createHostGuard(allowHosts);

  await context.route("**/*", async (route) => {
    const requestUrl = route.request().url();
    let parsed: URL;
    try {
      parsed = new URL(requestUrl);
    } catch {
      await route.abort("blockedbyclient");
      return;
    }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      await route.continue();
      return;
    }
    if (!(await isAllowed(parsed.hostname))) {
      blocked.push(requestUrl);
      await route.abort("blockedbyclient");
      return;
    }
    try {
      const response = await route.fetch({ maxRedirects: 0, timeout: 20_000 });
      await route.fulfill({ response });
    } catch {
      await route.abort("failed").catch(() => undefined);
    }
  });

  await context.routeWebSocket(/.*/, async (ws) => {
    let host = "";
    try {
      host = new URL(ws.url()).hostname;
    } catch {
      // leave empty: refused below
    }
    if (host && (await isAllowed(host))) {
      ws.connectToServer();
    } else {
      blocked.push(ws.url());
      await ws.close();
    }
  });
}

/** Scrolls through the page so lazy-loaded images and sections render, then back to the top. */
async function triggerLazyContent(page: Page): Promise<void> {
  await page
    .evaluate(async () => {
      const step = window.innerHeight;
      for (let i = 0; i < 20; i++) {
        const before = window.scrollY;
        window.scrollBy(0, step);
        await new Promise((r) => setTimeout(r, 150));
        if (window.scrollY === before) break;
      }
      window.scrollTo(0, 0);
    })
    .catch(() => undefined);
  await page.waitForTimeout(300);
}

/** A selector we can run in the top document, or null for frames and shadow DOM. */
function simpleSelector(node: NodeResult): string | null {
  const target = node.target as unknown[];
  return target.length === 1 && typeof target[0] === "string" ? target[0] : null;
}

function readableSelector(target: unknown): string {
  if (!Array.isArray(target)) return String(target);
  return target.map((part) => (Array.isArray(part) ? part.join(" >> ") : String(part))).join(" → ");
}

type DetailResult = ElementDetails | null;

async function elementDetails(page: Page, selectors: (string | null)[]): Promise<DetailResult[]> {
  return page.evaluate((list) => {
    const LANDMARK_TAGS: Record<string, string> = {
      header: "header",
      nav: "nav",
      main: "main",
      footer: "footer",
      aside: "aside",
      search: "search",
    };
    const LANDMARK_ROLES: Record<string, string> = {
      banner: "header",
      navigation: "nav",
      main: "main",
      contentinfo: "footer",
      complementary: "aside",
      search: "search",
    };
    const landmarkOf = (el: Element): string | null => {
      const role = el.getAttribute("role");
      if (role && LANDMARK_ROLES[role]) return LANDMARK_ROLES[role] ?? null;
      return LANDMARK_TAGS[el.tagName.toLowerCase()] ?? null;
    };

    return list.map((selector) => {
      if (!selector) return null;
      let el: Element | null = null;
      try {
        el = document.querySelector(selector);
      } catch {
        return null;
      }
      if (!el) return null;

      const landmarks: string[] = [];
      for (let a: Element | null = el.parentElement; a; a = a.parentElement) {
        const lm = landmarkOf(a);
        if (lm) landmarks.unshift(lm);
      }
      const attributes: Record<string, string> = {};
      for (const attr of Array.from(el.attributes)) {
        if (attr.name === "class" || attr.name === "style") continue;
        attributes[attr.name] = attr.value.slice(0, 100);
      }
      const r = el.getBoundingClientRect();
      const bbox =
        r.width > 0 && r.height > 0
          ? {
              x: Math.round(r.left + window.scrollX),
              y: Math.round(r.top + window.scrollY),
              width: Math.round(r.width),
              height: Math.round(r.height),
            }
          : null;
      return {
        tag: el.tagName.toLowerCase(),
        classes: Array.from(el.classList),
        role: el.getAttribute("role"),
        attributes,
        landmarks,
        inForm: el.closest("form") !== null,
        bbox,
      };
    });
  }, selectors);
}

async function fullPageScreenshot(page: Page): Promise<PageScan["screenshot"]> {
  await page.evaluate(() => window.scrollTo(0, 0));
  const size = await page.evaluate(() => ({
    width: Math.max(document.documentElement.scrollWidth, window.innerWidth),
    height: Math.max(document.documentElement.scrollHeight, window.innerHeight),
  }));
  const height = Math.min(size.height, MAX_SCREENSHOT_HEIGHT);
  const data = await page.screenshot({
    fullPage: true,
    type: "jpeg",
    quality: 70,
    clip: { x: 0, y: 0, width: size.width, height },
  });
  return { data, width: size.width, height };
}

async function cropElement(
  page: Page,
  bbox: BoundingBox,
  screenshot: PageScan["screenshot"],
): Promise<Uint8Array | null> {
  const x = Math.max(0, bbox.x - CROP_PADDING);
  const y = Math.max(0, bbox.y - CROP_PADDING);
  const width = Math.min(screenshot.width - x, bbox.width + CROP_PADDING * 2);
  const height = Math.min(screenshot.height - y, bbox.height + CROP_PADDING * 2, 1_200);
  if (width <= 0 || height <= 0) return null;
  try {
    return await page.screenshot({ fullPage: true, type: "png", clip: { x, y, width, height } });
  } catch {
    return null;
  }
}
