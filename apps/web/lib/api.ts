import "server-only";
import { NextResponse } from "next/server";
import { z } from "zod";

/** One error shape for every endpoint (plan section 11). */
export function apiError(status: number, code: string, message: string) {
  return NextResponse.json(
    { error: { code, message, requestId: crypto.randomUUID() } },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

export const notFound = () => apiError(404, "not_found", "Not found.");

const uuid = z.uuid();
export const isUuid = (value: string) => uuid.safeParse(value).success;
