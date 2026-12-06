// Wayfix worker: runs all heavy jobs (crawling, scanning, AI, repository builds).
// Runs directly with Node's built-in type stripping, so there is no build step.
import { Worker } from "bullmq";
import { Redis } from "ioredis";
import { chromium, type Browser } from "playwright";
import { createDb } from "@wayfix/db";
import { hostAllowlistFromEnv } from "@wayfix/scanner";
import {
  QUEUES,
  WORKER_HEARTBEAT_KEY,
  WORKER_HEARTBEAT_TTL_SECONDS,
  pingJobSchema,
  scanAuditJobSchema,
} from "@wayfix/shared";
import { createStorage } from "@wayfix/storage";
import { runAudit } from "./run-audit.ts";

const redisUrl = process.env.REDIS_URL ?? "redis://localhost:6379";
// BullMQ needs maxRetriesPerRequest: null on the connection used by workers.
const connection = new Redis(redisUrl, { maxRetriesPerRequest: null });
const db = createDb();
const storage = createStorage();
const allowHosts = hostAllowlistFromEnv();
if (allowHosts.length > 0) {
  console.warn(`[worker] private-address checks disabled for: ${allowHosts.join(", ")}`);
}

// One Chromium per worker process, relaunched if it crashes.
let browser: Promise<Browser> | null = null;
async function getBrowser(): Promise<Browser> {
  if (browser) {
    const current = await browser.catch(() => null);
    if (current?.isConnected()) return current;
  }
  browser = chromium.launch({ args: ["--disable-dev-shm-usage"] });
  return browser;
}

const systemWorker = new Worker(
  QUEUES.system,
  async (job) => {
    const data = pingJobSchema.parse(job.data);
    console.log(`[worker] ping ${job.id} sent at ${data.sentAt}`);
    return { receivedAt: new Date().toISOString() };
  },
  { connection },
);

const auditWorker = new Worker(
  QUEUES.audits,
  async (job) => {
    const { auditId } = scanAuditJobSchema.parse(job.data);
    await runAudit({ db, storage, browser: getBrowser, allowHosts }, auditId);
  },
  { connection, concurrency: Number(process.env.SCAN_CONCURRENCY ?? 2) },
);

for (const w of [systemWorker, auditWorker]) {
  w.on("failed", (job, err) => {
    console.error(`[worker] job ${job?.id} failed:`, err.message);
  });
}

async function beat(): Promise<void> {
  try {
    await connection.set(
      WORKER_HEARTBEAT_KEY,
      new Date().toISOString(),
      "EX",
      WORKER_HEARTBEAT_TTL_SECONDS,
    );
  } catch (err) {
    console.error("[worker] heartbeat failed:", (err as Error).message);
  }
}

await beat();
const heartbeat = setInterval(beat, (WORKER_HEARTBEAT_TTL_SECONDS / 3) * 1000);
console.log(`[worker] listening on queues "${QUEUES.system}" and "${QUEUES.audits}"`);

async function shutdown(signal: string): Promise<void> {
  console.log(`[worker] ${signal} received, shutting down`);
  clearInterval(heartbeat);
  await Promise.all([systemWorker.close(), auditWorker.close()]);
  await (await browser?.catch(() => null))?.close();
  await connection.del(WORKER_HEARTBEAT_KEY).catch(() => undefined);
  connection.disconnect();
  await db.$client.end();
  process.exit(0);
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
