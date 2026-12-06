import { NextResponse } from "next/server";
import { notFound } from "@/lib/api";
import { getAudit, getIssues, issueSummaryJson } from "@/lib/audit-data";

/** Issues of an audit, most severe first. */
export async function GET(_request: Request, ctx: RouteContext<"/api/v1/audits/[id]/issues">) {
  const { id } = await ctx.params;
  const audit = await getAudit(id);
  if (!audit) return notFound();
  const issues = await getIssues(id);
  return NextResponse.json(
    { auditId: id, status: audit.status, issues: issues.map(issueSummaryJson) },
    { headers: { "Cache-Control": "no-store" } },
  );
}
