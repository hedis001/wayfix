// Wayfix worker: runs all heavy jobs (crawling, scanning, AI, repository builds).
// M0: consumes a ping job and keeps a heartbeat in Redis so GET /api/health can see it.
// Runs directly with Node's built-in type stripping, so there is no build step.
import { Worker } from "bullmq";
import { Redis } from "ioredis";
import {
  QUEUES,
  WORKER_HEARTBEAT_KEY,
  WORKER_HEARTBEAT_TTL_SECONDS,
  pingJobSchema,
} from "@wayfix/shared";

const redisUrl = process.env.REDIS_URL ?? "redis://localhost:6379";

// BullMQ needs maxRetriesPerRequest: null on the connection used by workers.
const connection = new Redis(redisUrl, { maxRetriesPerRequest: null });

const worker = new Worker(
  QUEUES.system,
  async (job) => {
    const data = pingJobSchema.parse(job.data);
    console.log(`[worker] ping ${job.id} sent at ${data.sentAt}`);
    return { receivedAt: new Date().toISOString() };
  },
  { connection },
);

worker.on("failed", (job, err) => {
  console.error(`[worker] job ${job?.id} failed:`, err.message);
});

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
console.log(`[worker] listening on queue "${QUEUES.system}"`);

async function shutdown(signal: string): Promise<void> {
  console.log(`[worker] ${signal} received, shutting down`);
  clearInterval(heartbeat);
  await worker.close();
  await connection.del(WORKER_HEARTBEAT_KEY).catch(() => undefined);
  connection.disconnect();
  process.exit(0);
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
