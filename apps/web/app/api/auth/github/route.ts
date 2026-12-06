import { NextResponse, type NextRequest } from "next/server";
import {
  appUrl,
  githubConfig,
  pkceChallenge,
  randomToken,
  safeReturnTo,
  saveOAuthState,
} from "@/lib/auth";

/** Starts "Sign in with GitHub": redirects to GitHub's consent screen. */
export async function GET(request: NextRequest) {
  const base = await appUrl();
  const config = githubConfig();
  if (!config) return NextResponse.redirect(new URL("/sign-in?error=not_configured", base));

  const state = randomToken(16);
  const verifier = randomToken(32);
  await saveOAuthState({
    state,
    verifier,
    returnTo: safeReturnTo(request.nextUrl.searchParams.get("returnTo")),
  });

  const authorize = new URL("https://github.com/login/oauth/authorize");
  authorize.searchParams.set("client_id", config.clientId);
  authorize.searchParams.set("redirect_uri", new URL("/api/auth/github/callback", base).href);
  authorize.searchParams.set("state", state);
  authorize.searchParams.set("code_challenge", pkceChallenge(verifier));
  authorize.searchParams.set("code_challenge_method", "S256");
  // No scopes: sign-in needs only the public profile. Repository access comes later from the
  // GitHub App installation, which the user grants per repository.
  authorize.searchParams.set("allow_signup", "true");
  return NextResponse.redirect(authorize);
}
