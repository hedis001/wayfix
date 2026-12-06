// One audit, end to end: crawl the site (or just the start page), scan every page in each
// viewport, store artefacts as pages finish, then group all findings into issues.
import { randomUUID } from "node:crypto";
import {
  audits,
  eq,
  findings as findingsTable,
  issues as issuesTable,
  pages as pagesTable,
  type AuditProgress,
  type AuditStats,
  type AuditStatus,
  type Db,
} from "@wayfix/db";
import { groupFindings, issueFingerprint, type FindingInput } from "@wayfix/issues";
import {
  CrawlBlockedError,
  crawlSite,
  defaultUserAgent,
  parseScanUrl,
  scanPage,
  UnsafeUrlError,
  VIEWPORTS,
  type PageScan,
  type RawFinding,
  type ViewportName,
  type VisitResult,
} from "@wayfix/scanner";
import { keys, type Storage } from "@wayfix/storage";
import type { Browser } from "playwright";
import { ensureExplanations } from "./explanations.ts";

export type AuditDeps = {
  db: Db;
  storage: Storage;
  browser: () => Promise<Browser>;
  allowHosts: readonly string[];
};

/** Crops kept per issue across the whole audit; the report shows the first few occurrences. */
const CROPS_PER_ISSUE = 5;
/** An audit stops starting new pages after this long and reports what it has. */
const AUDIT_TIME_LIMIT_MS = 12 * 60 * 1000;

/** A finding kept in memory until grouping: everything but the crop, which is already stored. */
type CollectedFinding = {
  id: string;
  pageId: string;
  pageUrl: string;
  viewport: ViewportName;
  cropKey: string | null;
  finding: Omit<RawFinding, "crop">;
};

export async function runAudit(deps: AuditDeps, auditId: string): Promise<void> {
  const { db } = deps;
  const started = Date.now();

  const [audit] = await db.select().from(audits).where(eq(audits.id, auditId));
  if (!audit || audit.status === "done") return;

  const viewports = normaliseViewports(audit.viewports);
  const progress: AuditProgress = {
    stage: "crawling",
    pagesFound: 1,
    pagesDone: 0,
    updatedAt: new Date().toISOString(),
  };
  const setProgress = async (patch: Partial<AuditProgress>, status?: AuditStatus) => {
    Object.assign(progress, patch, { updatedAt: new Date().toISOString() });
    if (status) progress.stage = status;
    await db
      .update(audits)
      .set({ progress: { ...progress }, ...(status ? { status } : {}) })
      .where(eq(audits.id, auditId));
  };

  try {
    await db
      .update(audits)
      .set({ status: "crawling", startedAt: new Date(), error: null, progress })
      .where(eq(audits.id, auditId));
    // A retried job starts clean (pages cascade to findings, issues too).
    await db.delete(pagesTable).where(eq(pagesTable.auditId, auditId));
    await db.delete(issuesTable).where(eq(issuesTable.auditId, auditId));

    const collected: CollectedFinding[] = [];
    const cropsPerIssue = new Map<string, number>();
    const scannedUrls = new Set<string>();
    let axeVersion: string | undefined;
    let darkModePages = 0;
    let keyboardIncomplete = 0;

    const wantCrop = (finding: Omit<RawFinding, "crop">) => {
      const fp = issueFingerprint(finding);
      const count = cropsPerIssue.get(fp) ?? 0;
      if (count >= CROPS_PER_ISSUE) return false;
      cropsPerIssue.set(fp, count + 1);
      return true;
    };

    const visit = async (
      url: URL,
      info: { templateKey: string; depth: number; throttle: () => Promise<void> },
    ): Promise<VisitResult> => {
      const browser = await deps.browser();
      let primary: VisitResult | null = null;
      for (const [i, viewport] of viewports.entries()) {
        if (i > 0) await info.throttle();
        const scan = await scanPage(browser, url.href, {
          allowHosts: deps.allowHosts,
          viewport,
          // Keyboard walks and the dark colour scheme run once per page, in the first viewport.
          keyboard: i === 0,
          darkMode: i === 0,
          wantCrop,
        });
        if (i === 0) {
          // Two links can redirect to one page: scan it once.
          if (scannedUrls.has(scan.finalUrl)) {
            return { finalUrl: scan.finalUrl, links: [], domHash: scan.domHash };
          }
          scannedUrls.add(scan.finalUrl);
          primary = { finalUrl: scan.finalUrl, links: scan.links, domHash: scan.domHash };
          axeVersion ??= scan.axeVersion;
          if (scan.darkMode === "checked") darkModePages++;
          if (scan.keyboard && scan.keyboard.ended !== "wrapped") keyboardIncomplete++;
        }
        await storePage(deps, auditId, scan, info, collected);
      }
      if (!primary) throw new Error("No viewport was scanned");
      return primary;
    };

    let scanning = false;
    const crawl = await crawlSite(parseScanUrl(audit.startUrl, deps.allowHosts), {
      pageLimit: audit.pageLimit,
      skipDiscovery: audit.pageLimit <= 1,
      allowHosts: deps.allowHosts,
      userAgent: defaultUserAgent(),
      signal: AbortSignal.timeout(AUDIT_TIME_LIMIT_MS),
      visit,
      onEvent: async (event) => {
        if (event.type === "discovered") {
          await setProgress({ pagesFound: event.pagesFound }, "scanning");
          scanning = true;
        } else if (event.type === "page") {
          await setProgress(
            { pagesDone: event.done, pagesFound: event.total, currentUrl: event.url },
            scanning ? undefined : "scanning",
          );
        } else {
          console.warn(`[worker] audit ${auditId}: ${event.url} failed:`, event.error);
        }
      },
    });

    if (crawl.visited.length === 0) {
      // Nothing could be scanned: report why the start page failed.
      throw crawl.failed[0]?.error ?? new Error("No page could be scanned");
    }
    await setProgress({ pagesDone: crawl.visited.length }, "analysing");

    const byKey = new Map(collected.map((c) => [c.id, c]));
    const grouped = groupFindings(
      collected.map((c): FindingInput => ({
        key: c.id,
        ruleId: c.finding.ruleId,
        resultType: c.finding.resultType,
        colorScheme: c.finding.colorScheme,
        impact: c.finding.impact,
        tags: c.finding.tags,
        help: c.finding.help,
        pageUrl: c.pageUrl,
        element: c.finding.element,
      })),
    );
    const member = (key: string | undefined) => {
      const c = key ? byKey.get(key) : undefined;
      if (!c) throw new Error(`Grouped finding ${key} is missing from the scan`);
      return c;
    };

    await db.transaction(async (tx) => {
      for (const issue of grouped) {
        const first = member(issue.findingKeys[0]).finding;
        const [row] = await tx
          .insert(issuesTable)
          .values({
            auditId,
            fingerprint: issue.fingerprint,
            ruleId: issue.ruleId,
            source: first.source,
            resultType: issue.resultType,
            colorScheme: issue.colorScheme,
            impact: issue.impact,
            wcagCriteria: issue.wcagCriteria,
            en301549Clauses: issue.en301549Clauses,
            severity: issue.severity,
            fixability: issue.fixability,
            occurrences: issue.occurrences,
            pagesAffected: issue.pagesAffected,
            title: issue.title,
            description: first.description,
            helpUrl: first.helpUrl,
          })
          .returning({ id: issuesTable.id });
        if (!row) throw new Error("Issue insert returned no row");

        const rows = issue.findingKeys.map((key) => {
          const c = member(key);
          return {
            id: c.id,
            issueId: row.id,
            pageId: c.pageId,
            viewport: c.viewport,
            colorScheme: c.finding.colorScheme,
            selector: c.finding.selector,
            htmlSnippet: c.finding.html,
            failureSummary: c.finding.failureSummary,
            bbox: c.finding.bbox,
            cropKey: c.cropKey,
            raw: c.finding.raw,
          };
        });
        for (let i = 0; i < rows.length; i += 500) {
          await tx.insert(findingsTable).values(rows.slice(i, i + 500));
        }
      }
    });

    await ensureExplanations(
      db,
      grouped.map((issue) => {
        const first = member(issue.findingKeys[0]).finding;
        return {
          ruleId: issue.ruleId,
          help: first.help,
          description: first.description,
          wcagCriteria: issue.wcagCriteria,
        };
      }),
      audit.locale === "fr" || audit.locale === "it" || audit.locale === "de" ? audit.locale : "en",
    );

    const violations = grouped.filter((i) => i.resultType === "violation");
    const stats: AuditStats = {
      pages: crawl.visited.length,
      violations: violations.length,
      needsReview: grouped.length - violations.length,
      issuesByImpact: {
        critical: violations.filter((i) => i.impact === "critical").length,
        serious: violations.filter((i) => i.impact === "serious").length,
        moderate: violations.filter((i) => i.impact === "moderate").length,
        minor: violations.filter((i) => i.impact === "minor").length,
      },
      durationMs: Date.now() - started,
      ...(axeVersion ? { axeVersion } : {}),
      viewport: viewports[0] ?? "desktop",
      viewports,
      crawl: {
        pagesFailed: crawl.failed.length,
        skippedByRobots: crawl.skippedByRobots,
        skippedAsTemplate: crawl.skippedAsTemplate,
        usedSitemap: crawl.usedSitemap,
      },
      darkModePages,
      keyboardIncomplete,
    };
    await db
      .update(audits)
      .set({
        status: "done",
        finishedAt: new Date(),
        stats,
        progress: { ...progress, stage: "done", updatedAt: new Date().toISOString() },
      })
      .where(eq(audits.id, auditId));
    console.log(
      `[worker] audit ${auditId}: ${crawl.visited.length} pages, ${grouped.length} issues from ${collected.length} findings in ${stats.durationMs} ms`,
    );
  } catch (err) {
    console.error(`[worker] audit ${auditId} failed:`, err);
    await db
      .update(audits)
      .set({
        status: "failed",
        finishedAt: new Date(),
        error: userFacingError(err),
        progress: { ...progress, stage: "failed", updatedAt: new Date().toISOString() },
      })
      .where(eq(audits.id, auditId));
  }
}

/** Uploads a page's screenshot, HTML and crops, inserts its row, and keeps its findings. */
async function storePage(
  deps: AuditDeps,
  auditId: string,
  scan: PageScan,
  info: { templateKey: string; depth: number },
  collected: CollectedFinding[],
): Promise<void> {
  const pageId = randomUUID();
  const screenshotKey = keys.screenshot(auditId, pageId);
  const htmlKey = keys.html(auditId, pageId);
  await Promise.all([
    deps.storage.put(screenshotKey, scan.screenshot.data, "image/jpeg"),
    deps.storage.put(htmlKey, scan.html, "text/html; charset=utf-8"),
  ]);

  const items = scan.findings.map((f) => ({ id: randomUUID(), f }));
  const cropKeys = new Map<string, string>();
  const withCrops = items.filter(({ f }) => f.crop);
  for (let start = 0; start < withCrops.length; start += 8) {
    await Promise.all(
      withCrops.slice(start, start + 8).map(async ({ id, f }) => {
        if (!f.crop) return;
        const key = keys.crop(auditId, pageId, id);
        await deps.storage.put(key, f.crop, "image/png");
        cropKeys.set(id, key);
      }),
    );
  }

  await deps.db.insert(pagesTable).values({
    id: pageId,
    auditId,
    url: scan.requestedUrl,
    finalUrl: scan.finalUrl,
    templateKey: info.templateKey,
    depth: info.depth,
    domHash: scan.domHash,
    title: scan.title,
    statusCode: scan.statusCode,
    viewport: scan.viewport,
    screenshotKey,
    screenshotWidth: scan.screenshot.width,
    screenshotHeight: scan.screenshot.height,
    htmlKey,
    scannedAt: new Date(),
  });

  for (const { id, f } of items) {
    const finding: Omit<RawFinding, "crop"> = { ...f };
    delete (finding as Partial<RawFinding>).crop;
    collected.push({
      id,
      pageId,
      pageUrl: scan.finalUrl,
      viewport: scan.viewport,
      cropKey: cropKeys.get(id) ?? null,
      finding,
    });
  }
}

function normaliseViewports(values: readonly string[]): ViewportName[] {
  const known = values.filter((v): v is ViewportName => v in VIEWPORTS);
  return known.length > 0 ? [...new Set(known)] : ["desktop"];
}

/** What the report shows when a scan fails: plain, and never internal details. */
export function userFacingError(err: unknown): string {
  if (err instanceof UnsafeUrlError || err instanceof CrawlBlockedError) return err.message;
  const message = err instanceof Error ? err.message : "";
  if (err instanceof Error && err.name === "TimeoutError") {
    return "The page took too long to load (more than 30 seconds).";
  }
  if (/net::ERR_NAME_NOT_RESOLVED/.test(message)) return "The address could not be found.";
  if (/net::ERR_(CONNECTION|ADDRESS|SSL|CERT|TIMED_OUT|BLOCKED)/.test(message)) {
    return "The page could not be opened. Check the address and that the site is online.";
  }
  return "Something went wrong while scanning this page. Please try again.";
}
