import { createPool } from "../src/db/pool";
import { requiredEnv } from "../src/lib/env";
import { journalKey, openBatch } from "../src/server/restore-journal/crypto";
import { directoryStore } from "../src/server/restore-journal/export";
import { replayJournal, rowsToReplay } from "../src/server/restore-journal/replay";

// Operator only, against an isolated restored copy with the app, workers and mail off. See docs/runbooks/database-backups.md.
//   npx tsx --import ./scripts/server-only-node.mjs scripts/restore-journal-replay.ts --from <folder of objects> --restore-point <ISO time> --isolated-copy
const flag = (name: string) => { const at = process.argv.indexOf(name); return at >= 0 ? process.argv[at + 1] : undefined; };
const folder = flag("--from"), restorePoint = new Date(flag("--restore-point") ?? "");
if (!folder || Number.isNaN(restorePoint.getTime()) || !process.argv.includes("--isolated-copy")) {
  console.error("usage: --from <folder> --restore-point <ISO time> --isolated-copy");
  process.exit(1);
}
const store = directoryStore(folder), key = journalKey();
const batches = await Promise.all((await store.list()).map(async ({ name }) => openBatch(key, name, await store.get(name))));
const pool = createPool(requiredEnv("DATABASE_URL_UNPOOLED"), 1);
const client = await pool.connect();
try {
  const result = await replayJournal(client, rowsToReplay(batches, restorePoint));
  console.log(JSON.stringify(result, null, 2));
  // The app stays closed until nothing is blocked.
  if (result.blocked.length) process.exitCode = 1;
} finally { client.release(); await pool.end(); }
