import { createPool } from "../src/db/pool";
import { requiredEnv } from "../src/lib/env";
import { toStaffRole } from "../src/lib/staff-roles";
import { newLinkToken } from "../src/server/platform/team";

// Ops only. The one way a Harvest staff role is granted or revoked: there is no self-serve path and no UI. Runs as the migration owner (DATABASE_URL_UNPOOLED), the only role that can
// execute the grant and revoke functions; every change writes a staff audit row naming who ran it.
//   npx tsx scripts/platform-staff.ts grant <userId> <owner|admin|helper> --by <your name>   (the first owner is made this way, and only this way)
//   npx tsx scripts/platform-staff.ts reset <userId> --by <your name>    (the one way an owner's second check is reset; prints a one-time setup link)
//   npx tsx scripts/platform-staff.ts revoke <userId> --by <your name>
//   npx tsx scripts/platform-staff.ts list
const [command, ...rest] = process.argv.slice(2);
const flag = (name: string) => { const i = rest.indexOf(name); return i >= 0 ? rest[i + 1] : undefined; };
const pool = createPool(requiredEnv("DATABASE_URL_UNPOOLED"), 1);
try {
  const by = flag("--by");
  if (command === "grant") {
    const [user, role] = rest;
    if (!user || !by || !toStaffRole(role) || role === "reviewer") throw new Error("usage: grant <userId> <owner|admin|helper> --by <name>");
    const { rows } = await pool.query("select public.platform_staff_grant($1, $2, $3) as done", [user, role, by]);
    if (!rows[0].done) throw new Error(`no such account: ${user}`);
    console.info(`granted ${role} to ${user}`);
  } else if (command === "reset") {
    const [user] = rest;
    if (!user || !by) throw new Error("usage: reset <userId> --by <name>");
    const { token, hash } = newLinkToken();
    const { rows } = await pool.query("select public.platform_staff_reset($1, $2, $3) as done", [user, hash, by]);
    if (!rows[0].done) throw new Error(`no active staff role: ${user}`);
    console.info(`reset ${user}. Setup link, good for 7 days, once: /platform/check?setup=${token}`);
  } else if (command === "revoke") {
    const [user] = rest;
    if (!user || !by) throw new Error("usage: revoke <userId> --by <name>");
    const { rows } = await pool.query("select public.platform_staff_revoke($1, $2) as done", [user, by]);
    console.info(rows[0].done ? `revoked ${user}` : `${user} had no active role`);
  } else if (command === "list") {
    await pool.query("select set_config('app.platform_staff', 'on', false)");
    const { rows } = await pool.query("select user_id, role, granted_by, created_at, revoked_at from public.platform_staff order by created_at");
    console.table(rows);
  } else throw new Error("usage: grant | reset | revoke | list");
} catch (error) { console.error(error instanceof Error ? error.message : "failed"); process.exitCode = 1; }
finally { await pool.end(); }
