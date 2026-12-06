import { NextResponse } from "next/server";
import { apiError } from "@/lib/api";
import { appUrl, destroySession, isSameOrigin } from "@/lib/auth";

/** Signs out from a plain form POST, then returns to the home page. */
export async function POST(request: Request) {
  if (!(await isSameOrigin(request))) return apiError(403, "forbidden", "Cross-site request.");
  await destroySession();
  return NextResponse.redirect(new URL("/", await appUrl()), 303);
}
