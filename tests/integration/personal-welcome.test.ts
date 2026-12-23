import { afterAll, beforeAll, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { sql } from "drizzle-orm";
import { users } from "../../src/db/schema";
import { getPersonalHome, savePersonalHome } from "../../src/server/personal-home";
import { withUser } from "../../src/server/tenancy";
import { testDatabase } from "../database";

// 0319: the one-time welcome card. Profiles that existed before it never see it; a new person sees it until they close it, on their own row only.
const before = "welcome-before", fresh = "welcome-fresh", other = "welcome-other";
let f: Awaited<ReturnType<typeof testDatabase>>;
beforeAll(async () => {
  f = await testDatabase({
    migrationOwner: true,
    async beforePersonalWelcomeMigration(db) {
      await db.query(`insert into users (id,name,email) values ('${before}','Before','${before}@example.invalid')`);
      await db.query(`insert into user_profiles (user_id, onboarding_completed_at) values ('${before}', now())`);
    },
  });
  await f.db.insert(users).values([fresh, other].map((id) => ({ id, name: id, email: `${id}@example.invalid` })));
});
afterAll(async () => { await f?.close(); });

const exported = async (actor: string) => JSON.stringify((await withUser(f.db, actor, (tx) => tx.execute<{ data: unknown }>(sql`select public.account_export() as data`))).rows);

it("counts the card as closed for a profile that existed already, and keeps row security forced", async () => {
  expect((await getPersonalHome(f.db, before)).welcomeClosed).toBe(true);
  expect((await f.admin.query("select relforcerowsecurity from pg_class where oid='public.user_profiles'::regclass")).rows).toEqual([{ relforcerowsecurity: true }]);
});

it("shows the card to a new person until they close it, for them alone", async () => {
  expect((await getPersonalHome(f.db, fresh)).welcomeClosed).toBe(false);
  expect((await savePersonalHome(f.db, fresh, { welcomeClosed: true })).welcomeClosed).toBe(true);
  expect((await savePersonalHome(f.db, fresh, { collapsedGroups: ["favorites"] })).welcomeClosed).toBe(true);
  expect((await getPersonalHome(f.db, other)).welcomeClosed).toBe(false);
  await expect(savePersonalHome(f.db, fresh, { welcomeClosed: false })).rejects.toThrow();
});

it("is in the data export and goes with the account", async () => {
  expect(await exported(fresh)).toContain("homeWelcomeClosedAt");
  await withUser(f.db, fresh, (tx) => tx.execute(sql`select public.account_delete('DELETE')`));
  expect((await f.admin.query("select count(*)::int n from user_profiles where user_id=$1", [fresh])).rows).toEqual([{ n: 0 }]);
});
