import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { audits, eq } from "@wayfix/db";
import {
  assertPublicHost,
  hostAllowlistFromEnv,
  parseScanUrl,
  UnsafeUrlError,
} from "@wayfix/scanner/url-safety";
import { SCAN_AUDIT_JOB, type ScanAuditJob } from "@wayfix/shared";
import { apiError } from "@/lib/api";
import { getCurrentUser, isSameOrigin } from "@/lib/auth";
import { verifiedSiteFor } from "@/lib/sites";
import { db, getAuditQueue } from "@/lib/clients";
import {
  clientIp,
  crawlLimitPerDay,
  maxUnverifiedPages,
  scanLimitPerDay,
  takeDailyToken,
} from "@/lib/rate-limit";

const bodySchema = z.object({
  url: z.string().trim().min(1).max(2048),
  /** Pages to crawl, including the start page. 1 checks only the address given. */
  pageLimit: z.number().int().min(1).max(50).default(1),
});

/** Every page is checked in both viewports (plan section 6, "Page preparation"). */
const VIEWPORTS = ["desktop", "mobile"];

/** Start an audit of one page, or a crawl of up to 50. Anonymous; rate-limited per IP. */
export async function POST(request: NextRequest) {
  let body: z.infer<typeof bodySchema>;
  try {
    body = bodySchema.parse(await request.json());
  } catch {
    return apiError(
      400,
      "invalid_request",
      'Send JSON with a "url" field and, optionally, a "pageLimit" from 1 to 50.',
    );
  }

  const allowHosts = hostAllowlistFromEnv();
  let url: URL;
  try {
    url = parseScanUrl(body.url, allowHosts);
  } catch (err) {
    if (err instanceof UnsafeUrlError) return apiError(422, err.code, err.message);
    throw err;
  }

  // Crawls above 5 pages need a site the user has verified (plan section 12).
  // A cross-site request is treated as anonymous, so another site cannot spend a signed-in
  // user's quota or verified page limit (SameSite=Lax already keeps the cookie off most).
  const user = (await isSameOrigin(request)) ? await getCurrentUser() : null;
  const site = user ? await verifiedSiteFor(user.id, url.hostname) : null;
  const maxPages = site ? 50 : maxUnverifiedPages();
  if (body.pageLimit > maxPages) {
    return apiError(
      403,
      "verification_required",
      user
        ? `You can check up to ${maxPages} pages of a site until you verify that you own it. Add and verify it under "Your sites".`
        : `Without an account you can check up to ${maxPages} pages per audit. Sign in and verify that you own the site to check up to 50.`,
    );
  }

  const crawl = body.pageLimit > 1;
  const limit = crawl ? crawlLimitPerDay() : scanLimitPerDay(user !== null);
  // Signed-in users are limited per account, anonymous visitors per IP.
  const { allowed } = await takeDailyToken(
    crawl ? "crawl" : "scan",
    user ? `user:${user.id}` : clientIp(request.headers),
    limit,
  );
  if (!allowed) {
    return apiError(
      429,
      "rate_limited",
      crawl
        ? `You can run ${limit} multi-page checks a day. Please try again tomorrow.`
        : `You can check ${limit} pages a day${user ? "" : " without an account"}. Please try again tomorrow.`,
    );
  }

  try {
    await assertPublicHost(url.hostname, allowHosts);
  } catch (err) {
    if (err instanceof UnsafeUrlError) return apiError(422, err.code, err.message);
    throw err;
  }

  const [audit] = await db
    .insert(audits)
    .values({
      startUrl: url.href,
      pageLimit: body.pageLimit,
      viewports: VIEWPORTS,
      userId: user?.id ?? null,
      siteId: site?.id ?? null,
    })
    .returning({
      id: audits.id,
      status: audits.status,
      startUrl: audits.startUrl,
      pageLimit: audits.pageLimit,
    });
  if (!audit) return apiError(500, "internal_error", "The audit could not be created.");

  try {
    await getAuditQueue().add(SCAN_AUDIT_JOB, { auditId: audit.id } satisfies ScanAuditJob, {
      jobId: audit.id,
      attempts: 1,
      removeOnComplete: { age: 24 * 60 * 60 },
      removeOnFail: { age: 7 * 24 * 60 * 60 },
    });
  } catch {
    await db
      .update(audits)
      .set({ status: "failed", error: "The scanner is not available right now." })
      .where(eq(audits.id, audit.id));
    return apiError(503, "queue_unavailable", "The scanner is not available right now.");
  }

  return NextResponse.json(audit, {
    status: 201,
    headers: { Location: `/api/v1/audits/${audit.id}` },
  });
}
