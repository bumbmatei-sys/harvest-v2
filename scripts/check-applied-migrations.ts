import { Client } from "pg";
import { compareMigrations, matches } from "./applied-migrations";

// U01-02. `DATABASE_URL_UNPOOLED=... npm run check:applied-migrations`. Read-only, and for a database on this machine only: running it against
// staging or production needs the founder's go and a reviewed change to this line.
// The address is read inside the try: Node prints the whole string, password included, when it cannot parse one.
let client: Client | undefined;
try {
  const url = new URL(process.env.DATABASE_URL_UNPOOLED ?? "");
  if (!["127.0.0.1", "localhost"].includes(url.hostname) || url.searchParams.has("host")) throw Object.assign(new Error(), { code: "local_only" });
  client = new Client({ connectionString: url.toString() });
  await client.connect();
  await client.query("begin read only");
  const report = await compareMigrations(client);
  console.log(JSON.stringify(report, null, 2));
  process.exitCode = matches(report) ? 0 : 1;
} catch (error) {
  console.error("applied_migrations_check_failed", (error as { code?: string }).code ?? "unknown");
  process.exitCode = 2;
} finally { await client?.end().catch(() => undefined); }
