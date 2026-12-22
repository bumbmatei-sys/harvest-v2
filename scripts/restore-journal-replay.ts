import { writeFile } from "node:fs/promises";
import { createPool } from "../src/db/pool";
import { requiredEnv } from "../src/lib/env";
import { journalKey, openBatch } from "../src/server/restore-journal/crypto";
import { directoryStore } from "../src/server/restore-journal/export";
import { markRestoredCopy, replayJournal } from "../src/server/restore-journal/replay";

// Operator only, against an isolated restored copy with the app, workers and mail off. See docs/runbooks/database-backups.md.
//   1. say what the copy is:  ... scripts/restore-journal-replay.ts --mark --restore-point <ISO time>
//   2. replay onto it:        ... scripts/restore-journal-replay.ts --from <folder of objects> --files <file to write stored-file keys to>
// Run with `npx tsx --import ./scripts/server-only-node.mjs`, DATABASE_URL_UNPOOLED pointing at the COPY. Prints counts by kind only.
const flag = (name: string) => { const at = process.argv.indexOf(name); return at >= 0 ? process.argv[at + 1] : undefined; };
const marking = process.argv.includes("--mark"), folder = flag("--from"), files = flag("--files"), at = flag("--restore-point");
if (marking ? !at || Number.isNaN(new Date(at).getTime()) : !folder || !files) {
  console.error("usage: --mark --restore-point <ISO time> | --from <folder> --files <path>");
  process.exit(1);
}
const pool = createPool(requiredEnv("DATABASE_URL_UNPOOLED"), 1);
const client = await pool.connect();
try {
  if (marking) {
    await markRestoredCopy(client, new Date(at!));
    console.log(JSON.stringify({ marked: true }));
  } else {
    const store = directoryStore(folder!), key = journalKey();
    const batches = await Promise.all((await store.list()).map(async ({ name }) => openBatch(key, name, await store.get(name))));
    const { fileKeys, ...counts } = await replayJournal(client, batches);
    await writeFile(files!, fileKeys.join("\n"), { flag: "a" });
    console.log(JSON.stringify({ ...counts, storedFilesToDelete: fileKeys.length }, null, 2));
    // The app stays closed until nothing is blocked.
    if (Object.keys(counts.blocked).length) process.exitCode = 1;
  }
} finally { client.release(); await pool.end(); }
