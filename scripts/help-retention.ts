// Fixed Help reports leave twelve months after their last message (0421). Off by switch until the scheduled runner is on; never run against production.
import { createPool } from "../src/db/pool";
import { requireWorkerRole, workerDatabaseUrl } from "../src/server/worker-role";

if (process.env.HARVEST_HELP_RETENTION_ENABLED === "1" &&
    (process.env.NODE_ENV === "development" || process.env.NODE_ENV === "test") &&
    process.env.VERCEL_ENV !== "production" && process.env.HARVEST_ENV !== "production") {
  let pool: ReturnType<typeof createPool> | undefined;
  try {
    pool = createPool(workerDatabaseUrl(process.env));
    await requireWorkerRole(pool);
    await pool.query("select public.help_purge()");
  } catch {
    console.error("help_retention_failed");
    process.exitCode = 1;
  } finally {
    await pool?.end();
  }
}
