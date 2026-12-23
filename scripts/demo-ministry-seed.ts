import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { createPool } from "../src/db/pool";
import * as schema from "../src/db/schema";
import { seedDemoMinistry } from "./demo-ministry-data";
import { demoSeedTarget } from "./demo-ministry-gate";

// `npm run demo:seed` (docs/setup/demo-ministry.md). Creates the "Grace Community Church" demo ministry for screenshots, owned by
// HARVEST_DEMO_OWNER_EMAIL (an existing synthetic account that has signed in once). Local test database only; prints the ministry id and counts.
let pool: ReturnType<typeof createPool> | undefined;
let admin: Client | undefined;
try {
  if (process.argv.length > 2) throw new Error("DEMO_SEED_USAGE");
  const target = demoSeedTarget(process.env);
  pool = createPool(target.url, 1);
  pool.on("error", () => console.error("DEMO_SEED_POOL_FAILED"));
  const db = drizzle(pool, { schema });
  const [role] = (await pool.query<{ name: string; bypass: boolean; superuser: boolean }>("select current_user as name, r.rolbypassrls as bypass, r.rolsuper as superuser from pg_roles r where r.rolname = current_user")).rows;
  if (role?.name !== "harvest_app" || role.bypass || role.superuser) throw new Error("DEMO_SEED_ROLE_REFUSED");
  const [owner] = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.email, target.owner));
  if (!owner) throw new Error("DEMO_SEED_OWNER_MISSING");
  if (target.admin) { admin = new Client({ connectionString: target.admin }); await admin.connect(); }
  console.log(JSON.stringify(await seedDemoMinistry(db, owner.id, { admin, presentation: process.env.HARVEST_DEMO_PRESENTATION === "1" })));
} catch (error) {
  const reason = error instanceof Error && /^(DEMO|QA)_SEED_[A-Z_:a-z]+$/.test(error.message) ? error.message : "DEMO_SEED_FAILED";
  console.error(reason);
  if (process.env.HARVEST_DEMO_DEBUG === "1") console.error(error);
  process.exitCode = 1;
} finally {
  await Promise.all([pool?.end(), admin?.end()]);
}
