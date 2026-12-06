import { z } from "zod";

export const checkStatusSchema = z.enum(["ok", "down"]);

export const healthResponseSchema = z.object({
  status: checkStatusSchema,
  checks: z.object({
    database: checkStatusSchema,
    redis: checkStatusSchema,
    storage: checkStatusSchema,
    worker: checkStatusSchema,
  }),
});
export type HealthResponse = z.infer<typeof healthResponseSchema>;

/** Overall status is "ok" only when every dependency is up. */
export function overallStatus(checks: HealthResponse["checks"]): HealthResponse["status"] {
  return Object.values(checks).every((s) => s === "ok") ? "ok" : "down";
}
