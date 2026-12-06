import { NextResponse } from "next/server";
import { z } from "zod";
import { UnsafeUrlError } from "@wayfix/scanner/url-safety";
import { apiError } from "@/lib/api";
import { getCurrentUser, isSameOrigin } from "@/lib/auth";
import { addSite, listSites, siteOrigin } from "@/lib/sites";

const bodySchema = z.object({ url: z.string().trim().min(1).max(2048) });

/** The signed-in user's sites. */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return apiError(401, "unauthorized", "Sign in to see your sites.");
  return NextResponse.json(
    { sites: await listSites(user.id) },
    { headers: { "Cache-Control": "no-store" } },
  );
}

/** Adds a site (its origin); verification comes next. Adding the same origin again is a no-op. */
export async function POST(request: Request) {
  if (!(await isSameOrigin(request))) return apiError(403, "forbidden", "Cross-site request.");
  const user = await getCurrentUser();
  if (!user) return apiError(401, "unauthorized", "Sign in to add a site.");

  let body: z.infer<typeof bodySchema>;
  try {
    body = bodySchema.parse(await request.json());
  } catch {
    return apiError(400, "invalid_request", 'Send JSON with a "url" field.');
  }
  let origin: URL;
  try {
    origin = await siteOrigin(body.url);
  } catch (err) {
    if (err instanceof UnsafeUrlError) return apiError(422, err.code, err.message);
    throw err;
  }
  const site = await addSite(user.id, origin);
  return NextResponse.json(
    { id: site.id, origin: site.origin, verifiedAt: site.verifiedAt },
    { status: 201, headers: { Location: `/api/v1/sites/${site.id}` } },
  );
}
