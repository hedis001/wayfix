import { NextResponse } from "next/server";
import { getCriterion } from "@wayfix/issues";
import { notFound } from "@/lib/api";
import { getIssue, issueSummaryJson } from "@/lib/audit-data";

/** Issue detail with its findings, explanation and standards mapping. */
export async function GET(_request: Request, ctx: RouteContext<"/api/v1/issues/[id]">) {
  const { id } = await ctx.params;
  const issue = await getIssue(id);
  if (!issue) return notFound();

  return NextResponse.json(
    {
      ...issueSummaryJson(issue),
      auditId: issue.auditId,
      description: issue.description,
      helpUrl: issue.helpUrl,
      explanation: issue.explanation && {
        headline: issue.explanation.headline,
        whoIsAffected: issue.explanation.whoIsAffected,
        explanation: issue.explanation.explanation,
        howToFix: issue.explanation.howToFix,
        model: issue.explanation.model,
      },
      criteria: issue.wcagCriteria.map((cid) => ({ id: cid, ...getCriterion(cid) })),
      findings: issue.findings.map((f) => ({
        id: f.id,
        pageId: f.page.id,
        pageUrl: f.page.url,
        viewport: f.viewport,
        selector: f.selector,
        html: f.htmlSnippet,
        failureSummary: f.failureSummary,
        bbox: f.bbox,
        cropUrl: f.cropKey ? `/api/v1/findings/${f.id}/crop` : null,
        screenshotUrl: f.page.screenshotKey ? `/api/v1/pages/${f.page.id}/screenshot` : null,
      })),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
