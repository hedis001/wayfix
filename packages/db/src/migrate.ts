// Applies pending migrations from packages/db/drizzle. Run with `pnpm --filter @wayfix/db migrate`
// locally; Docker Compose runs it as a one-shot service before the web app and worker start.
import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { createDb } from "./client.ts";

const db = createDb(process.env.DATABASE_URL, { max: 1 });
const migrationsFolder = fileURLToPath(new URL("../drizzle", import.meta.url));

try {
  await migrate(db, { migrationsFolder });
  console.log("[db] migrations applied");
} finally {
  await db.$client.end();
}
