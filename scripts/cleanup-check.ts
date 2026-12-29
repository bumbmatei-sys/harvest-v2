import { createPool } from "../src/db/pool";
import { checkCleanup } from "../src/server/cleanup/run";
import { requireWorkerRole, workerDatabaseUrl } from "../src/server/worker-role";

/** Reads only: one alert line for each clean-up that failed, or has not run for two days. Exit 1 when there is one. */
let pool: ReturnType<typeof createPool> | undefined;
try {
  pool = createPool(workerDatabaseUrl(process.env));
  await requireWorkerRole(pool);
  if ((await checkCleanup(pool)).length) process.exitCode = 1;
} catch {
  console.error(JSON.stringify({ event: "cleanup_alert", task: "monitor", reason: "failed" }));
  process.exitCode = 1;
} finally {
  await pool?.end();
}
