import "server-only";
import { createHash } from "node:crypto";
import { ensureRedis, redis } from "@/lib/clients";

const DAY_SECONDS = 24 * 60 * 60;

export function clientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || headers.get("x-real-ip") || "unknown";
}

/**
 * Fixed daily window per IP (plan: 5 anonymous single-page scans per IP per day). The IP is
 * hashed so Redis never holds raw addresses.
 */
export async function takeDailyToken(
  bucket: string,
  ip: string,
  limit: number,
): Promise<{ allowed: boolean; remaining: number }> {
  const day = new Date().toISOString().slice(0, 10);
  const ipHash = createHash("sha256").update(ip).digest("hex").slice(0, 32);
  const key = `wayfix:ratelimit:${bucket}:${day}:${ipHash}`;
  await ensureRedis();
  const count = await redis.incr(key);
  if (count === 1) await redis.expire(key, DAY_SECONDS);
  return { allowed: count <= limit, remaining: Math.max(0, limit - count) };
}

export function scanLimitPerDay(): number {
  const value = Number(process.env.SCAN_RATE_LIMIT_PER_DAY ?? 5);
  return Number.isFinite(value) && value > 0 ? value : 5;
}
