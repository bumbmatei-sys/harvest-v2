import { createPool } from "../src/db/pool";
import { requiredEnv } from "../src/lib/env";

// Ops only: who may make an account while sign-up is by invitation. Runs as the migration owner (DATABASE_URL_UNPOOLED); there is no screen for it.
//   npx tsx scripts/signup-list.ts add <email> --by <your name>
//   npx tsx scripts/signup-list.ts remove <email>
//   npx tsx scripts/signup-list.ts list
const [command, ...rest] = process.argv.slice(2);
const by = rest.indexOf("--by") >= 0 ? rest[rest.indexOf("--by") + 1] : undefined;
const email = rest[0]?.trim().toLowerCase();
const pool = createPool(requiredEnv("DATABASE_URL_UNPOOLED"), 1);
try {
  await pool.query("select set_config('app.signup_check', 'on', false)");
  if (command === "add") {
    if (!email?.includes("@") || !by) throw new Error("usage: add <email> --by <name>");
    const { rowCount } = await pool.query("insert into public.signup_allowlist (email, added_by) values ($1, $2) on conflict (email) do nothing", [email, by]);
    console.info(rowCount ? "added" : "already on the list");
  } else if (command === "remove") {
    if (!email) throw new Error("usage: remove <email>");
    const { rowCount } = await pool.query("delete from public.signup_allowlist where email = $1", [email]);
    console.info(rowCount ? "removed" : "was not on the list");
  } else if (command === "list") {
    console.table((await pool.query("select email, added_by, added_at from public.signup_allowlist order by added_at")).rows);
  } else throw new Error("usage: add | remove | list");
} catch (error) { console.error(error instanceof Error ? error.message : "failed"); process.exitCode = 1; }
finally { await pool.end(); }
