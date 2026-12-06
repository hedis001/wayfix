import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { appUrl, createSession, githubConfig, takeOAuthState, upsertUser } from "@/lib/auth";

const tokenSchema = z.object({ access_token: z.string() });
const userSchema = z.object({
  id: z.number(),
  login: z.string(),
  name: z.string().nullable().optional(),
  avatar_url: z.string().nullable().optional(),
});

/** GitHub sends the user back here with a one-time code; exchange it, then sign the user in. */
export async function GET(request: NextRequest) {
  const base = await appUrl();
  const fail = (code: string) => NextResponse.redirect(new URL(`/sign-in?error=${code}`, base));

  const params = request.nextUrl.searchParams;
  const saved = await takeOAuthState();
  if (params.get("error") === "access_denied") return fail("denied");
  const code = params.get("code");
  if (!saved || !code || params.get("state") !== saved.state) return fail("state");

  const config = githubConfig();
  if (!config) return fail("not_configured");

  try {
    const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
      method: "POST",
      headers: { accept: "application/json", "content-type": "application/json" },
      body: JSON.stringify({
        client_id: config.clientId,
        client_secret: config.clientSecret,
        code,
        redirect_uri: new URL("/api/auth/github/callback", base).href,
        code_verifier: saved.verifier,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    const token = tokenSchema.safeParse(await tokenRes.json());
    if (!token.success) return fail("github");

    const userRes = await fetch("https://api.github.com/user", {
      headers: {
        accept: "application/vnd.github+json",
        authorization: `Bearer ${token.data.access_token}`,
        "x-github-api-version": "2022-11-28",
        "user-agent": "Wayfix",
      },
      signal: AbortSignal.timeout(10_000),
    });
    const profile = userSchema.safeParse(await userRes.json());
    if (!userRes.ok || !profile.success) return fail("github");

    // The access token is not stored: sign-in only needs to know who the user is.
    const userId = await upsertUser({
      githubId: String(profile.data.id),
      login: profile.data.login,
      name: profile.data.name ?? null,
      avatarUrl: profile.data.avatar_url ?? null,
    });
    await createSession(userId);
    return NextResponse.redirect(new URL(saved.returnTo, base));
  } catch {
    return fail("github");
  }
}
