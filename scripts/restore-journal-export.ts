import { createPool } from "../src/db/pool";
import { journalKey } from "../src/server/restore-journal/crypto";
import { bucketStore, directoryStore, exportJournal } from "../src/server/restore-journal/export";
import { requireWorkerRole, workerDatabaseUrl } from "../src/server/worker-role";

// Off unless deliberately enabled; nothing schedules it. See docs/runbooks/database-backups.md.
if (process.env.RESTORE_JOURNAL_EXPORT_ENABLED === "1") {
  const pool = createPool(workerDatabaseUrl(process.env), 1);
  try {
    await requireWorkerRole(pool);
    const directory = process.env.RESTORE_JOURNAL_DIR;
    console.log(JSON.stringify(await exportJournal(pool, directory ? directoryStore(directory) : bucketStore(), journalKey())));
  } catch {
    // The rows stay in the database until a later run stores them, at most until their 30 days are up.
    console.error("restore_journal_export_failed");
    process.exitCode = 1;
  } finally { await pool.end(); }
}
