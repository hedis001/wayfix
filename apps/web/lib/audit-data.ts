import "server-only";
import { connection } from "next/server";
import {
  and,
  asc,
  audits,
  desc,
  eq,
  findings,
  inArray,
  issues,
  pages,
  ruleExplanations,
  sql,
  type Audit,
  type Finding,
  type Issue,
  type Page,
  type RuleExplanation,
} from "@wayfix/db";
import { EXPLAIN_PROMPT_VERSION } from "@wayfix/shared";
import { db } from "@/lib/clients";
import { isUuid } from "@/lib/api";

export type AuditSummary = Pick<
  Audit,
  | "id"
  | "status"
  | "startUrl"
  | "pageLimit"
  | "createdAt"
  | "startedAt"
  | "finishedAt"
  | "error"
  | "stats"
  | "progress"
>;

export async function getAudit(id: string): Promise<AuditSummary | null> {
  await connection();
  if (!isUuid(id)) return null;
  const [row] = await db
    .select({
      id: audits.id,
      status: audits.status,
      startUrl: audits.startUrl,
      pageLimit: audits.pageLimit,
      createdAt: audits.createdAt,
      startedAt: audits.startedAt,
      finishedAt: audits.finishedAt,
      error: audits.error,
      stats: audits.stats,
      progress: audits.progress,
    })
    .from(audits)
    .where(eq(audits.id, id));
  return row ?? null;
}

export type IssueWithExplanation = Issue & { explanation: RuleExplanation | null };

async function explanationsFor(ruleIds: string[], locale: string) {
  if (ruleIds.length === 0) return new Map<string, RuleExplanation>();
  const rows = await db
    .select()
    .from(ruleExplanations)
    .where(
      and(
        inArray(ruleExplanations.ruleId, ruleIds),
        eq(ruleExplanations.locale, locale),
        eq(ruleExplanations.promptVersion, EXPLAIN_PROMPT_VERSION),
      ),
    );
  return new Map(rows.map((r) => [r.ruleId, r]));
}

/** Issues sorted as the report shows them: violations first, by severity, then occurrences. */
export async function getIssues(auditId: string, locale = "en"): Promise<IssueWithExplanation[]> {
  await connection();
  const rows = await db
    .select()
    .from(issues)
    .where(eq(issues.auditId, auditId))
    // "violation" sorts after "needs_review" alphabetically, so descending puts violations first.
    .orderBy(
      desc(issues.resultType),
      desc(issues.severity),
      desc(issues.occurrences),
      asc(issues.ruleId),
    );
  const explanations = await explanationsFor([...new Set(rows.map((r) => r.ruleId))], locale);
  return rows.map((r) => ({ ...r, explanation: explanations.get(r.ruleId) ?? null }));
}

export type IssueDetail = IssueWithExplanation & {
  findings: (Finding & {
    page: Pick<
      Page,
      "id" | "url" | "title" | "screenshotKey" | "screenshotWidth" | "screenshotHeight"
    >;
  })[];
};

export async function getIssue(issueId: string, locale = "en"): Promise<IssueDetail | null> {
  await connection();
  if (!isUuid(issueId)) return null;
  const [issue] = await db.select().from(issues).where(eq(issues.id, issueId));
  if (!issue) return null;

  const rows = await db
    .select({
      finding: findings,
      page: {
        id: pages.id,
        url: pages.url,
        title: pages.title,
        screenshotKey: pages.screenshotKey,
        screenshotWidth: pages.screenshotWidth,
        screenshotHeight: pages.screenshotHeight,
      },
    })
    .from(findings)
    .innerJoin(pages, eq(findings.pageId, pages.id))
    .where(eq(findings.issueId, issueId));

  const explanation = (await explanationsFor([issue.ruleId], locale)).get(issue.ruleId) ?? null;
  return {
    ...issue,
    explanation,
    findings: rows.map(({ finding, page }) => ({ ...finding, page })),
  };
}

/** Public JSON shape of an issue in list responses. */
export function issueSummaryJson(issue: IssueWithExplanation) {
  return {
    id: issue.id,
    ruleId: issue.ruleId,
    resultType: issue.resultType,
    impact: issue.impact,
    severity: issue.severity,
    fixability: issue.fixability,
    occurrences: issue.occurrences,
    pagesAffected: issue.pagesAffected,
    wcagCriteria: issue.wcagCriteria,
    en301549Clauses: issue.en301549Clauses,
    title: issue.explanation?.headline ?? issue.title,
    ruleSummary: issue.title,
  };
}

export type ReportFinding = Pick<
  Finding,
  | "id"
  | "issueId"
  | "selector"
  | "htmlSnippet"
  | "failureSummary"
  | "cropKey"
  | "viewport"
  | "colorScheme"
> & { pageUrl: string; pageTitle: string | null };

export type FullReport = {
  audit: AuditSummary;
  pages: Pick<
    Page,
    "id" | "url" | "finalUrl" | "title" | "statusCode" | "viewport" | "scannedAt" | "depth"
  >[];
  issues: (IssueWithExplanation & { findings: ReportFinding[] })[];
};

/**
 * Everything the full report shows, in one call. Lists at most `findingsPerIssue` occurrences
 * per issue (they share one cause); the issue's own count stays exact.
 */
export async function getFullReport(
  auditId: string,
  { locale = "en", findingsPerIssue = 10 } = {},
): Promise<FullReport | null> {
  const audit = await getAudit(auditId);
  if (!audit) return null;

  const [pageRows, issueRows] = await Promise.all([
    db
      .select({
        id: pages.id,
        url: pages.url,
        finalUrl: pages.finalUrl,
        title: pages.title,
        statusCode: pages.statusCode,
        viewport: pages.viewport,
        scannedAt: pages.scannedAt,
        depth: pages.depth,
      })
      .from(pages)
      .where(eq(pages.auditId, auditId))
      .orderBy(asc(pages.depth), asc(pages.scannedAt)),
    getIssues(auditId, locale),
  ]);

  const findingRows =
    issueRows.length === 0
      ? []
      : await db
          .select({
            id: findings.id,
            issueId: findings.issueId,
            selector: findings.selector,
            htmlSnippet: findings.htmlSnippet,
            failureSummary: findings.failureSummary,
            cropKey: findings.cropKey,
            viewport: findings.viewport,
            colorScheme: findings.colorScheme,
            pageUrl: sql<string>`coalesce(${pages.finalUrl}, ${pages.url})`,
            pageTitle: pages.title,
          })
          .from(findings)
          .innerJoin(pages, eq(findings.pageId, pages.id))
          .where(eq(pages.auditId, auditId))
          // Occurrences with a close-up first, so the few listed per issue show the most.
          .orderBy(sql`${findings.cropKey} is null`, asc(pages.scannedAt), asc(findings.id));

  const byIssue = new Map<string, ReportFinding[]>();
  for (const row of findingRows) {
    const list = byIssue.get(row.issueId) ?? [];
    if (list.length < findingsPerIssue) list.push(row);
    byIssue.set(row.issueId, list);
  }

  return {
    audit,
    pages: pageRows,
    issues: issueRows.map((issue) => ({ ...issue, findings: byIssue.get(issue.id) ?? [] })),
  };
}
