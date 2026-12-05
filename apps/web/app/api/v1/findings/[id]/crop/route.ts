import { eq, findings } from "@wayfix/db";
import { isUuid, notFound } from "@/lib/api";
import { db } from "@/lib/clients";
import { imageResponse } from "@/lib/images";

export async function GET(_request: Request, ctx: RouteContext<"/api/v1/findings/[id]/crop">) {
  const { id } = await ctx.params;
  if (!isUuid(id)) return notFound();
  const [finding] = await db
    .select({ key: findings.cropKey })
    .from(findings)
    .where(eq(findings.id, id));
  return imageResponse(finding?.key);
}
