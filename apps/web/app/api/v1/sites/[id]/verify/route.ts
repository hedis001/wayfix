import { NextResponse } from "next/server";
import { apiError, isUuid, notFound } from "@/lib/api";
import { getCurrentUser, isSameOrigin } from "@/lib/auth";
import { takeDailyToken } from "@/lib/rate-limit";
import { checkVerification, getSite } from "@/lib/sites";

/** Checks the DNS record and the homepage meta tag now. Limited to 30 checks a day per user. */
export async function POST(request: Request, ctx: RouteContext<"/api/v1/sites/[id]/verify">) {
  if (!(await isSameOrigin(request))) return apiError(403, "forbidden", "Cross-site request.");
  const { id } = await ctx.params;
  const user = await getCurrentUser();
  if (!user) return apiError(401, "unauthorized", "Sign in to verify a site.");
  const site = isUuid(id) ? await getSite(user.id, id) : null;
  if (!site) return notFound();

  const { allowed } = await takeDailyToken("verify", `user:${user.id}`, 30);
  if (!allowed) {
    return apiError(429, "rate_limited", "Too many verification checks today. Try again tomorrow.");
  }
  const updated = await checkVerification(site);
  return NextResponse.json(
    {
      verified: updated.verifiedAt !== null,
      verificationMethod: updated.verificationMethod,
      error: updated.verifiedAt ? null : updated.lastCheckError,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
