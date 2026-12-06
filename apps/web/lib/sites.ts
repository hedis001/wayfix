import "server-only";
import { randomBytes } from "node:crypto";
import { and, audits, desc, eq, isNotNull, sites, type Site } from "@wayfix/db";
import { assertPublicHost, hostAllowlistFromEnv, parseScanUrl } from "@wayfix/scanner/url-safety";
import { defaultUserAgent, siteKey, verifySite } from "@wayfix/scanner/verify-site";
import { db } from "@/lib/clients";

export type SiteSummary = Pick<
  Site,
  | "id"
  | "origin"
  | "verifiedAt"
  | "verificationMethod"
  | "lastCheckedAt"
  | "lastCheckError"
  | "createdAt"
>;

const summary = {
  id: sites.id,
  origin: sites.origin,
  verifiedAt: sites.verifiedAt,
  verificationMethod: sites.verificationMethod,
  lastCheckedAt: sites.lastCheckedAt,
  lastCheckError: sites.lastCheckError,
  createdAt: sites.createdAt,
};

/** Validates an address and reduces it to its origin; throws UnsafeUrlError when not allowed. */
export async function siteOrigin(input: string): Promise<URL> {
  const allowHosts = hostAllowlistFromEnv();
  const url = parseScanUrl(input, allowHosts);
  await assertPublicHost(url.hostname, allowHosts);
  return new URL(url.origin);
}

export async function listSites(userId: string): Promise<SiteSummary[]> {
  return db
    .select(summary)
    .from(sites)
    .where(eq(sites.ownerId, userId))
    .orderBy(desc(sites.createdAt));
}

/** The site with its token, only for its owner. */
export async function getSite(userId: string, siteId: string): Promise<Site | null> {
  const [row] = await db
    .select()
    .from(sites)
    .where(and(eq(sites.id, siteId), eq(sites.ownerId, userId)));
  return row ?? null;
}

/** Adds a site, or returns the existing one for the same origin. */
export async function addSite(userId: string, origin: URL): Promise<Site> {
  const [row] = await db
    .insert(sites)
    .values({
      ownerId: userId,
      origin: origin.origin,
      hostKey: siteKey(origin.hostname),
      verificationToken: randomBytes(18).toString("base64url"),
    })
    .onConflictDoNothing()
    .returning();
  if (row) return row;
  const [existing] = await db
    .select()
    .from(sites)
    .where(and(eq(sites.ownerId, userId), eq(sites.origin, origin.origin)));
  if (!existing) throw new Error("Site insert returned no row");
  return existing;
}

export async function deleteSite(userId: string, siteId: string): Promise<boolean> {
  const rows = await db
    .delete(sites)
    .where(and(eq(sites.id, siteId), eq(sites.ownerId, userId)))
    .returning({ id: sites.id });
  return rows.length > 0;
}

export async function checkVerification(site: Site): Promise<Site> {
  const result = await verifySite(new URL(site.origin), site.verificationToken, {
    allowHosts: hostAllowlistFromEnv(),
    userAgent: defaultUserAgent(),
  });
  const [row] = await db
    .update(sites)
    .set(
      result.verified
        ? {
            verifiedAt: site.verifiedAt ?? new Date(),
            verificationMethod: result.method,
            lastCheckedAt: new Date(),
            lastCheckError: null,
          }
        : { lastCheckedAt: new Date(), lastCheckError: result.error },
    )
    .where(eq(sites.id, site.id))
    .returning();
  return row ?? site;
}

/** The user's verified site covering this hostname ("www." ignored), if any. */
export async function verifiedSiteFor(userId: string, hostname: string): Promise<Site | null> {
  const [row] = await db
    .select()
    .from(sites)
    .where(
      and(
        eq(sites.ownerId, userId),
        eq(sites.hostKey, siteKey(hostname)),
        isNotNull(sites.verifiedAt),
      ),
    )
    .limit(1);
  return row ?? null;
}

export async function hasVerifiedSite(userId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: sites.id })
    .from(sites)
    .where(and(eq(sites.ownerId, userId), isNotNull(sites.verifiedAt)))
    .limit(1);
  return !!row;
}

export async function siteAudits(siteId: string) {
  return db
    .select({
      id: audits.id,
      status: audits.status,
      startUrl: audits.startUrl,
      pageLimit: audits.pageLimit,
      createdAt: audits.createdAt,
      stats: audits.stats,
    })
    .from(audits)
    .where(eq(audits.siteId, siteId))
    .orderBy(desc(audits.createdAt))
    .limit(10);
}
