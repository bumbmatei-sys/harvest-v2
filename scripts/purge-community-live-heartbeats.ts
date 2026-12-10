import { createPool } from "../src/db/pool";
import { requireWorkerRole, workerDatabaseUrl } from "../src/server/worker-role";

if (process.env.HARVEST_COMMUNITY_LIVE_HEARTBEAT_PURGE === "enabled" &&
    process.env.NODE_ENV !== "production" && process.env.VERCEL_ENV !== "production") {
  let pool: ReturnType<typeof createPool> | undefined;
  try {
    pool = createPool(workerDatabaseUrl());
    pool.on("error", () => console.error("community_live_heartbeat_purge_pool_failed"));
    await requireWorkerRole(pool);
    const { rows: [{ removed }] } = await pool.query<{ removed: number }>(
      "select public.community_live_purge_heartbeats() as removed",
    );
    console.log(JSON.stringify({ removed }));
    if (removed === 5000) {
      console.error("community_live_heartbeat_purge_backlog");
      process.exitCode = 1;
    }
  } catch {
    console.error("community_live_heartbeat_purge_failed");
    process.exitCode = 1;
  } finally {
    await pool?.end();
  }
}
