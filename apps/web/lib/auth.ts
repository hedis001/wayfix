import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies, headers } from "next/headers";
import { cache } from "react";
import { and, eq, sessions, sql, users, type User } from "@wayfix/db";
import { db } from "@/lib/clients";

// Sign-in with GitHub, implemented directly (OAuth web flow with state and PKCE). The same flow
// works with an OAuth App's or a GitHub App's client credentials, so the GitHub App that later
// opens pull requests can take over sign-in without changing this code.

const SESSION_DAYS = 30;
const OAUTH_COOKIE = "wayfix_oauth";

export type SessionUser = Pick<User, "id" | "login" | "name" | "avatarUrl">;

export function githubConfig(): { clientId: string; clientSecret: string } | null {
  const clientId = process.env.GITHUB_CLIENT_ID;
  const clientSecret = process.env.GITHUB_CLIENT_SECRET;
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

/** A sign-in without GitHub, for local development only: never available in production. */
export function devLoginEnabled(): boolean {
  return process.env.NODE_ENV === "development" && process.env.AUTH_DEV_LOGIN === "1";
}

/** Public base URL: APP_URL when set (behind proxies), otherwise the request's own origin. */
export async function appUrl(): Promise<URL> {
  if (process.env.APP_URL) return new URL(process.env.APP_URL);
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return new URL(`${proto}://${host}`);
}

async function secureCookies(): Promise<boolean> {
  return (await appUrl()).protocol === "https:";
}

/** "__Host-" binds the cookie to this exact origin; it requires HTTPS. */
async function sessionCookieName(): Promise<string> {
  return (await secureCookies()) ? "__Host-wayfix_session" : "wayfix_session";
}

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
export const randomToken = (bytes = 32) => randomBytes(bytes).toString("base64url");

export async function createSession(userId: string): Promise<void> {
  const token = randomToken();
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  await db.insert(sessions).values({ tokenHash: hashToken(token), userId, expiresAt });
  (await cookies()).set(await sessionCookieName(), token, {
    httpOnly: true,
    secure: await secureCookies(),
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

/** The signed-in user, or null. Cached for the duration of one request. */
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const token = (await cookies()).get(await sessionCookieName())?.value;
  if (!token) return null;
  const [row] = await db
    .select({ id: users.id, login: users.login, name: users.name, avatarUrl: users.avatarUrl })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(and(eq(sessions.tokenHash, hashToken(token)), sql`${sessions.expiresAt} > now()`));
  return row ?? null;
});

export async function destroySession(): Promise<void> {
  const jar = await cookies();
  const name = await sessionCookieName();
  const token = jar.get(name)?.value;
  if (token) await db.delete(sessions).where(eq(sessions.tokenHash, hashToken(token)));
  jar.delete(name);
}

export async function upsertUser(profile: {
  githubId: string;
  login: string;
  name: string | null;
  avatarUrl: string | null;
}): Promise<string> {
  const [row] = await db
    .insert(users)
    .values({ ...profile, lastSignInAt: new Date() })
    .onConflictDoUpdate({
      target: users.githubId,
      set: {
        login: profile.login,
        name: profile.name,
        avatarUrl: profile.avatarUrl,
        lastSignInAt: new Date(),
      },
    })
    .returning({ id: users.id });
  if (!row) throw new Error("User upsert returned no row");
  return row.id;
}

/** Only same-site relative paths, so the sign-in flow cannot be used as an open redirect. */
export function safeReturnTo(value: string | null | undefined): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) {
    return "/";
  }
  return value;
}

// --- OAuth state ------------------------------------------------------------------------------

export type OAuthState = { state: string; verifier: string; returnTo: string };

export async function saveOAuthState(value: OAuthState): Promise<void> {
  (await cookies()).set(OAUTH_COOKIE, JSON.stringify(value), {
    httpOnly: true,
    secure: await secureCookies(),
    sameSite: "lax",
    path: "/api/auth",
    maxAge: 10 * 60,
  });
}

export async function takeOAuthState(): Promise<OAuthState | null> {
  const jar = await cookies();
  const raw = jar.get(OAUTH_COOKIE)?.value;
  jar.delete({ name: OAUTH_COOKIE, path: "/api/auth" });
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<OAuthState>;
    if (typeof parsed.state !== "string" || typeof parsed.verifier !== "string") return null;
    return {
      state: parsed.state,
      verifier: parsed.verifier,
      returnTo: safeReturnTo(parsed.returnTo),
    };
  } catch {
    return null;
  }
}

export function pkceChallenge(verifier: string): string {
  return createHash("sha256").update(verifier).digest("base64url");
}

/**
 * Mutating requests must come from our own pages. Session cookies are SameSite=Lax, which
 * already keeps them off cross-site POSTs; checking Origin is a second line of defence.
 */
export async function isSameOrigin(request: Request): Promise<boolean> {
  const origin = request.headers.get("origin");
  if (!origin) return request.headers.get("sec-fetch-site") !== "cross-site";
  return origin === (await appUrl()).origin;
}
