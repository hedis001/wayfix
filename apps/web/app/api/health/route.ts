import { NextResponse } from "next/server";
import { WORKER_HEARTBEAT_KEY, overallStatus, type HealthResponse } from "@wayfix/shared";
import { redis, sql } from "@/lib/clients";

const TIMEOUT_MS = 3000;

async function check(probe: () => Promise<boolean>): Promise<"ok" | "down"> {
  try {
    const ok = await Promise.race([
      probe(),
      new Promise<false>((resolve) => setTimeout(() => resolve(false), TIMEOUT_MS)),
    ]);
    return ok ? "ok" : "down";
  } catch {
    return "down";
  }
}

async function ensureRedis(): Promise<void> {
  if (redis.status === "wait" || redis.status === "end") await redis.connect();
}

/** Database, Redis, object storage and worker liveness. Public. */
export async function GET() {
  const [database, redisStatus, storage, worker] = await Promise.all([
    check(async () => (await sql`select 1 as ok`).length === 1),
    check(async () => {
      await ensureRedis();
      return (await redis.ping()) === "PONG";
    }),
    // Any HTTP answer means the S3 endpoint is reachable; works for RustFS, MinIO and R2.
    check(async () => {
      const endpoint = process.env.S3_ENDPOINT ?? "http://localhost:9000";
      await fetch(endpoint, { method: "HEAD", signal: AbortSignal.timeout(TIMEOUT_MS) });
      return true;
    }),
    check(async () => {
      await ensureRedis();
      return (await redis.get(WORKER_HEARTBEAT_KEY)) !== null;
    }),
  ]);

  const checks = { database, redis: redisStatus, storage, worker };
  const body: HealthResponse = { status: overallStatus(checks), checks };
  return NextResponse.json(body, {
    status: body.status === "ok" ? 200 : 503,
    headers: { "Cache-Control": "no-store" },
  });
}
