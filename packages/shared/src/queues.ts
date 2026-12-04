import { z } from "zod";

/** Queue names shared by the web app (producer) and the worker (consumer). */
export const QUEUES = {
  system: "system",
} as const;

export const pingJobSchema = z.object({
  sentAt: z.iso.datetime(),
});
export type PingJob = z.infer<typeof pingJobSchema>;

/** Redis key the worker refreshes while it is alive; read by GET /api/health. */
export const WORKER_HEARTBEAT_KEY = "wayfix:worker:heartbeat";
export const WORKER_HEARTBEAT_TTL_SECONDS = 30;
