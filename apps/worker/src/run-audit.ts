// One single-page audit, end to end: scan, store artefacts, group findings into issues.
import { randomUUID } from "node:crypto";
import {
  audits,
  eq,
  findings as findingsTable,
  issues as issuesTable,
  pages as pagesTable,
  type AuditStats,
  type Db,
} from "@wayfix/db";
import { groupFindings, type FindingInput } from "@wayfix/issues";
import { scanPage, UnsafeUrlError, type RawFinding } from "@wayfix/scanner";
import { keys, type Storage } from "@wayfix/storage";
import type { Browser } from "playwright";
import { ensureExplanations } from "./explanations.ts";

export type AuditDeps = {
  db: Db;
  storage: Storage;
  browser: () => Promise<Browser>;
  allowHosts: readonly string[];
};

export async function runAudit(deps: AuditDeps, auditId: string): Promise<void> {
  const { db } = deps;
  const started = Date.now();

  const [audit] = await db.select().from(audits).where(eq(audits.id, auditId));
  if (!audit || audit.status === "done") return;

  try {
    await db
      .update(audits)
      .set({ status: "scanning", startedAt: new Date(), error: null })
      .where(eq(audits.id, auditId));
    // A retried job starts clean (pages cascade to findings, issues too).
    await db.delete(pagesTable).where(eq(pagesTable.auditId, auditId));
    await db.delete(issuesTable).where(eq(issuesTable.auditId, auditId));

    const scan = await scanPage(await deps.browser(), audit.startUrl, {
      allowHosts: deps.allowHosts,
      viewport: "desktop",
    });
    await db.update(audits).set({ status: "analysing" }).where(eq(audits.id, auditId));

    const pageId = randomUUID();
    const findingIds = scan.findings.map(() => randomUUID());
    const screenshotKey = keys.screenshot(auditId, pageId);
    const htmlKey = keys.html(auditId, pageId);

    await Promise.all([
      deps.storage.put(screenshotKey, scan.screenshot.data, "image/jpeg"),
      deps.storage.put(htmlKey, scan.html, "text/html; charset=utf-8"),
    ]);
    const cropKeys = await uploadCrops(deps.storage, auditId, pageId, scan.findings, findingIds);
    // groupFindings returns our own keys (finding indexes); map them back explicitly.
    const findingAt = (key: string | undefined) => {
      const i = Number(key);
      const finding = scan.findings[i];
      const id = findingIds[i];
      if (!finding || !id) throw new Error(`Grouped finding ${key} is missing from the scan`);
      return { finding, id, cropKey: cropKeys[i] ?? null };
    };

    const grouped = groupFindings(
      scan.findings.map((f, i): FindingInput => ({
        key: String(i),
        ruleId: f.ruleId,
        resultType: f.resultType,
        impact: f.impact,
        tags: f.tags,
        help: f.help,
        pageUrl: scan.finalUrl,
        element: f.element,
      })),
    );

    await db.transaction(async (tx) => {
      await tx.insert(pagesTable).values({
        id: pageId,
        auditId,
        url: scan.requestedUrl,
        finalUrl: scan.finalUrl,
        title: scan.title,
        statusCode: scan.statusCode,
        viewport: scan.viewport,
        screenshotKey,
        screenshotWidth: scan.screenshot.width,
        screenshotHeight: scan.screenshot.height,
        htmlKey,
        scannedAt: new Date(),
      });

      for (const issue of grouped) {
        const first = findingAt(issue.findingKeys[0]).finding;
        const [row] = await tx
          .insert(issuesTable)
          .values({
            auditId,
            fingerprint: issue.fingerprint,
            ruleId: issue.ruleId,
            resultType: issue.resultType,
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

        await tx.insert(findingsTable).values(
          issue.findingKeys.map((key) => {
            const { finding: f, id, cropKey } = findingAt(key);
            return {
              id,
              issueId: row.id,
              pageId,
              viewport: scan.viewport,
              selector: f.selector,
              htmlSnippet: f.html,
              failureSummary: f.failureSummary,
              bbox: f.bbox,
              cropKey,
              raw: f.raw,
            };
          }),
        );
      }
    });

    await ensureExplanations(
      db,
      grouped.map((issue) => {
        const first = findingAt(issue.findingKeys[0]).finding;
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
      pages: 1,
      violations: violations.length,
      needsReview: grouped.length - violations.length,
      issuesByImpact: {
        critical: violations.filter((i) => i.impact === "critical").length,
        serious: violations.filter((i) => i.impact === "serious").length,
        moderate: violations.filter((i) => i.impact === "moderate").length,
        minor: violations.filter((i) => i.impact === "minor").length,
      },
      durationMs: Date.now() - started,
      axeVersion: scan.axeVersion,
      viewport: scan.viewport,
    };
    await db
      .update(audits)
      .set({ status: "done", finishedAt: new Date(), stats })
      .where(eq(audits.id, auditId));
    console.log(
      `[worker] audit ${auditId}: ${grouped.length} issues from ${scan.findings.length} findings in ${stats.durationMs} ms`,
    );
  } catch (err) {
    console.error(`[worker] audit ${auditId} failed:`, err);
    await db
      .update(audits)
      .set({ status: "failed", finishedAt: new Date(), error: userFacingError(err) })
      .where(eq(audits.id, auditId));
  }
}

async function uploadCrops(
  storage: Storage,
  auditId: string,
  pageId: string,
  findings: RawFinding[],
  findingIds: string[],
): Promise<(string | null)[]> {
  const result: (string | null)[] = findings.map(() => null);
  const work = findings.flatMap((f, i) => {
    const id = findingIds[i];
    return f.crop && id ? [{ i, id, crop: f.crop }] : [];
  });
  for (let start = 0; start < work.length; start += 8) {
    await Promise.all(
      work.slice(start, start + 8).map(async ({ i, id, crop }) => {
        const key = keys.crop(auditId, pageId, id);
        await storage.put(key, crop, "image/png");
        result[i] = key;
      }),
    );
  }
  return result;
}

/** What the report shows when a scan fails: plain, and never internal details. */
export function userFacingError(err: unknown): string {
  if (err instanceof UnsafeUrlError) return err.message;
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
