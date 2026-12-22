import { writeFile } from "node:fs/promises";
import { createPool } from "../src/db/pool";
import { requiredEnv } from "../src/lib/env";
import { journalKey, openBatch } from "../src/server/restore-journal/crypto";
import { directoryStore } from "../src/server/restore-journal/export";
import { markRestoredCopy, replayJournal } from "../src/server/restore-journal/replay";

// Operator only, against an isolated restored copy with the app, workers and mail off. See docs/runbooks/database-backups.md.
//   1. say what the copy is:  ... scripts/restore-journal-replay.ts --mark --database <its name> --restore-point <ISO time>
//   2. replay onto it:        ... scripts/restore-journal-replay.ts --database <its name> --from <folder of objects> --files <file for stored-file keys>
// Both refuse when the name is not the connected database's, or when the application or worker is connected to it.
// Run with `npx tsx --import ./scripts/server-only-node.mjs`, DATABASE_URL_UNPOOLED pointing at the COPY. Prints counts by kind only.
const flag = (name: string) => { const at = process.argv.indexOf(name); return at >= 0 ? process.argv[at + 1] : undefined; };
const marking = process.argv.includes("--mark"), database = flag("--database"), folder = flag("--from"), files = flag("--files"), at = flag("--restore-point");
if (!database || (marking ? !at || Number.isNaN(new Date(at).getTime()) : !folder || !files)) {
  console.error("usage: --database <name> (--mark --restore-point <ISO time> | --from <folder> --files <path>)");
  process.exit(1);
}
const pool = createPool(requiredEnv("DATABASE_URL_UNPOOLED"), 1);
const client = await pool.connect();
try {
  if (marking) {
    await markRestoredCopy(client, database, new Date(at!));
    console.log(JSON.stringify({ marked: true }));
  } else {
    const store = directoryStore(folder!), key = journalKey();
    const batches = await Promise.all((await store.list()).map(async ({ name }) => openBatch(key, name, await store.get(name))));
    const { fileKeys, ...counts } = await replayJournal(client, database, batches);
    await writeFile(files!, fileKeys.join("\n"), { flag: "a" });
    console.log(JSON.stringify({ ...counts, storedFilesToDelete: fileKeys.length }, null, 2));
    // The app stays closed until nothing is blocked.
    if (Object.keys(counts.blocked).length) process.exitCode = 1;
  }
} finally { client.release(); await pool.end(); }
