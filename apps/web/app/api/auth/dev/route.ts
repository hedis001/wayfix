import { NextResponse } from "next/server";
import { apiError, notFound } from "@/lib/api";
import {
  appUrl,
  createSession,
  devLoginEnabled,
  isSameOrigin,
  safeReturnTo,
  upsertUser,
} from "@/lib/auth";

/**
 * Local development sign-in without GitHub (NODE_ENV=development and AUTH_DEV_LOGIN=1 only).
 * Signs in as a fixed "dev-user", so sites and verification can be tested offline.
 */
export async function POST(request: Request) {
  if (!devLoginEnabled()) return notFound();
  if (!(await isSameOrigin(request))) return apiError(403, "forbidden", "Cross-site request.");
  const form = await request.formData().catch(() => null);
  const userId = await upsertUser({
    githubId: "dev:local",
    login: "dev-user",
    name: "Local developer",
    avatarUrl: null,
  });
  await createSession(userId);
  const returnTo = safeReturnTo(form?.get("returnTo")?.toString());
  return NextResponse.redirect(new URL(returnTo, await appUrl()), 303);
}
