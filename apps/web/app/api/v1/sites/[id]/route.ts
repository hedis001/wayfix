import { NextResponse } from "next/server";
import { verificationMetaTag, verificationTxtValue } from "@wayfix/scanner/verify-site";
import { apiError, isUuid, notFound } from "@/lib/api";
import { getCurrentUser, isSameOrigin } from "@/lib/auth";
import { deleteSite, getSite } from "@/lib/sites";

/** One site with its verification instructions, for its owner only. */
export async function GET(_request: Request, ctx: RouteContext<"/api/v1/sites/[id]">) {
  const { id } = await ctx.params;
  const user = await getCurrentUser();
  if (!user) return apiError(401, "unauthorized", "Sign in to see this site.");
  const site = isUuid(id) ? await getSite(user.id, id) : null;
  if (!site) return notFound();
  return NextResponse.json(
    {
      id: site.id,
      origin: site.origin,
      verifiedAt: site.verifiedAt,
      verificationMethod: site.verificationMethod,
      lastCheckedAt: site.lastCheckedAt,
      lastCheckError: site.lastCheckError,
      verification: {
        txtRecord: verificationTxtValue(site.verificationToken),
        metaTag: verificationMetaTag(site.verificationToken),
      },
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function DELETE(request: Request, ctx: RouteContext<"/api/v1/sites/[id]">) {
  if (!(await isSameOrigin(request))) return apiError(403, "forbidden", "Cross-site request.");
  const { id } = await ctx.params;
  const user = await getCurrentUser();
  if (!user) return apiError(401, "unauthorized", "Sign in to remove a site.");
  if (!isUuid(id) || !(await deleteSite(user.id, id))) return notFound();
  return new NextResponse(null, { status: 204 });
}
