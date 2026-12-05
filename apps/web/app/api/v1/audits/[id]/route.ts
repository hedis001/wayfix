import { NextResponse } from "next/server";
import { notFound } from "@/lib/api";
import { getAudit } from "@/lib/audit-data";

/** Audit status, stats and summary. Anyone with the id (an unguessable UUID) can read it. */
export async function GET(_request: Request, ctx: RouteContext<"/api/v1/audits/[id]">) {
  const { id } = await ctx.params;
  const audit = await getAudit(id);
  if (!audit) return notFound();
  return NextResponse.json(audit, { headers: { "Cache-Control": "no-store" } });
}
