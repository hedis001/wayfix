import "server-only";
import { Queue } from "bullmq";
import { Redis } from "ioredis";
import { createDb, type Db } from "@wayfix/db";
import { QUEUES } from "@wayfix/shared";
import { createStorage, type Storage } from "@wayfix/storage";

// One client per server process, reused across requests (and across hot reloads in dev).
const globalForClients = globalThis as unknown as {
  db?: Db;
  redis?: Redis;
  auditQueue?: Queue;
  storage?: Storage;
};

export const db = globalForClients.db ?? createDb(process.env.DATABASE_URL, { max: 5 });

export const redis =
  globalForClients.redis ??
  new Redis(process.env.REDIS_URL ?? "redis://localhost:6379", {
    lazyConnect: true,
    maxRetriesPerRequest: 1,
    connectTimeout: 3000,
  });

/** Created on first use, so importing this module (e.g. during `next build`) opens no connection. */
export function getAuditQueue(): Queue {
  globalForClients.auditQueue ??= new Queue(QUEUES.audits, {
    connection: new Redis(process.env.REDIS_URL ?? "redis://localhost:6379", {
      maxRetriesPerRequest: 1,
      connectTimeout: 3000,
    }),
  });
  return globalForClients.auditQueue;
}

export const storage = globalForClients.storage ?? createStorage();

if (process.env.NODE_ENV !== "production") {
  Object.assign(globalForClients, { db, redis, storage });
}

export async function ensureRedis(): Promise<void> {
  if (redis.status === "wait" || redis.status === "end") await redis.connect();
}
