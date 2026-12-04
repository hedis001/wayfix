import "server-only";
import { Redis } from "ioredis";
import postgres from "postgres";

// One client per server process, reused across requests (and across hot reloads in dev).
const globalForClients = globalThis as unknown as {
  sql?: postgres.Sql;
  redis?: Redis;
};

export const sql =
  globalForClients.sql ??
  postgres(process.env.DATABASE_URL ?? "postgres://wayfix:wayfix@localhost:5432/wayfix", {
    max: 5,
    connect_timeout: 3,
  });

export const redis =
  globalForClients.redis ??
  new Redis(process.env.REDIS_URL ?? "redis://localhost:6379", {
    lazyConnect: true,
    maxRetriesPerRequest: 1,
    connectTimeout: 3000,
  });

if (process.env.NODE_ENV !== "production") {
  globalForClients.sql = sql;
  globalForClients.redis = redis;
}
