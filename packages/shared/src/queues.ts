import { z } from "zod";

/** Queue names shared by the web app (producer) and the worker (consumer). */
export const QUEUES = {
  system: "system",
  audits: "audits",
} as const;

export const pingJobSchema = z.object({
  sentAt: z.iso.datetime(),
});
export type PingJob = z.infer<typeof pingJobSchema>;

/** Scan an audit's start page. The job id is the audit id, so a double submit queues once. */
export const scanAuditJobSchema = z.object({
  auditId: z.uuid(),
});
export type ScanAuditJob = z.infer<typeof scanAuditJobSchema>;
export const SCAN_AUDIT_JOB = "scan-audit";

/**
 * Version of the rule-explanation prompt; part of the explanation cache key, read by both the
 * worker (writes) and the web app (reads). Bump it when the prompt or its schema changes.
 */
export const EXPLAIN_PROMPT_VERSION = "explain-rule@1";

/** Redis key the worker refreshes while it is alive; read by GET /api/health. */
export const WORKER_HEARTBEAT_KEY = "wayfix:worker:heartbeat";
export const WORKER_HEARTBEAT_TTL_SECONDS = 30;
