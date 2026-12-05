import { eq, pages } from "@wayfix/db";
import { isUuid, notFound } from "@/lib/api";
import { db } from "@/lib/clients";
import { imageResponse } from "@/lib/images";

export async function GET(_request: Request, ctx: RouteContext<"/api/v1/pages/[id]/screenshot">) {
  const { id } = await ctx.params;
  if (!isUuid(id)) return notFound();
  const [page] = await db.select({ key: pages.screenshotKey }).from(pages).where(eq(pages.id, id));
  return imageResponse(page?.key);
}
