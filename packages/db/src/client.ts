import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema.ts";

export function createDb(url = process.env.DATABASE_URL, options: { max?: number } = {}) {
  const client = postgres(url ?? "postgres://wayfix:wayfix@localhost:5432/wayfix", {
    max: options.max ?? 10,
    connect_timeout: 5,
  });
  return Object.assign(drizzle(client, { schema }), { $client: client });
}

export type Db = ReturnType<typeof createDb>;
