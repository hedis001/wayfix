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
import { db, getAuditQueue } from "@/lib/clients";
import { clientIp, scanLimitPerDay, takeDailyToken } from "@/lib/rate-limit";

const bodySchema = z.object({
  url: z.string().trim().min(1).max(2048),
});

/** Start a single-page audit. Anonymous; rate-limited per IP. */
export async function POST(request: NextRequest) {
  let body: z.infer<typeof bodySchema>;
  try {
    body = bodySchema.parse(await request.json());
  } catch {
    return apiError(400, "invalid_request", 'Send JSON with a "url" field.');
  }

  const allowHosts = hostAllowlistFromEnv();
  let url: URL;
  try {
    url = parseScanUrl(body.url, allowHosts);
  } catch (err) {
    if (err instanceof UnsafeUrlError) return apiError(422, err.code, err.message);
    throw err;
  }

  const limit = scanLimitPerDay();
  const { allowed } = await takeDailyToken("scan", clientIp(request.headers), limit);
  if (!allowed) {
    return apiError(
      429,
      "rate_limited",
      `You can check ${limit} pages a day without an account. Please try again tomorrow.`,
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
    .values({ startUrl: url.href })
    .returning({ id: audits.id, status: audits.status, startUrl: audits.startUrl });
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
