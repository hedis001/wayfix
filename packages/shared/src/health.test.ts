import { describe, expect, it } from "vitest";
import { healthResponseSchema, overallStatus } from "./health.ts";

describe("overallStatus", () => {
  it("is ok when every check is ok", () => {
    expect(overallStatus({ database: "ok", redis: "ok", storage: "ok", worker: "ok" })).toBe("ok");
  });

  it("is down when any check is down", () => {
    expect(overallStatus({ database: "ok", redis: "ok", storage: "ok", worker: "down" })).toBe(
      "down",
    );
  });
});

describe("healthResponseSchema", () => {
  it("rejects unknown statuses", () => {
    const result = healthResponseSchema.safeParse({
      status: "ok",
      checks: { database: "maybe", redis: "ok", storage: "ok", worker: "ok" },
    });
    expect(result.success).toBe(false);
  });
});
