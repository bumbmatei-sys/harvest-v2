import { Client } from "pg";
import { contents, differences } from "./restore-drill";

// U01-11. `DRILL_SOURCE_URL=... DRILL_RESTORED_URL=... npm run restore-drill:compare`. Both databases on this machine, read-only.
async function read(variable: string) {
  const url = new URL(process.env[variable] ?? "");
  if (!["127.0.0.1", "localhost"].includes(url.hostname) || url.searchParams.has("host")) throw new Error("LOCAL_ONLY");
  const client = new Client({ connectionString: url.toString() });
  await client.connect();
  try {
    await client.query("begin transaction isolation level repeatable read read only");
    return await contents(client);
  } finally { await client.end(); }
}

try {
  const source = await read("DRILL_SOURCE_URL"), restored = await read("DRILL_RESTORED_URL");
  const differ = differences(source, restored);
  console.log(JSON.stringify({ compared: source.size, differ }, null, 2));
  console.log("By hand, not covered here: stored files. List both buckets (names, sizes and checksums), compare the lists, and open one file of each kind.");
  process.exitCode = differ.length ? 1 : 0;
} catch (error) {
  console.error("restore_drill_failed", (error as { code?: string }).code ?? (error as Error).message);
  process.exitCode = 2;
}
