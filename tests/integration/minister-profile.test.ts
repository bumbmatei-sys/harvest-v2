import { afterAll, beforeAll, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { sql } from "drizzle-orm";
import { Pool } from "pg";
import { users } from "../../src/db/schema";
import { availabilityDays, blankMinisterProfile, dayAfter, type MinisterProfileInput } from "../../src/lib/minister-profile";
import { getMinisterProfile, ministerDirectoryEnabled, removeMinisterProfile, saveMinisterProfile } from "../../src/server/minister-profile";
import { withUser } from "../../src/server/tenancy";
import { testDatabase } from "../database";

const person = "minister-person", other = "minister-other", today = "2027-01-10";
let f: Awaited<ReturnType<typeof testDatabase>>;
const listed: MinisterProfileInput = { ...blankMinisterProfile("Synthetic Person"), roles: ["teacher"], visibility: "churches", adult: true,
  availability: "available", availableUntil: "2027-03-01", languages: ["en", "ro"], skills: ["Youth work"], country: "RO", region: "Example County" };
const save = (input: unknown, user = person) => saveMinisterProfile(f.db, user, input, today);
const reason = (input: unknown) => save(input).then(() => null, (error: { status?: number; details?: { reason?: string }; name: string }) => error.details?.reason ?? error.name);

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  await f.db.insert(users).values([person, other].map(id => ({ id, name: id, email: `${id}@example.invalid` })));
}, 120_000);
afterAll(async () => { await f?.close(); });

it("starts with nothing and keeps a draft hidden until the person lists it", async () => {
  expect(await getMinisterProfile(f.db, person)).toEqual({ profile: null });
  const draft = (await save(blankMinisterProfile("Synthetic Person"))).profile;
  expect(draft).toMatchObject({ visibility: "hidden", adult: false, suspended: false, availableUntil: null });
  expect(draft).not.toHaveProperty("userId");
});

it("lists only adults with a role and a current availability date, and never publishes contact details", async () => {
  expect(await reason({ ...listed, adult: false })).toBe("adult");
  expect(await reason({ ...listed, roles: [] })).toBe("roles");
  expect(await reason({ ...listed, availableUntil: null })).toBe("until");
  expect(await reason({ ...listed, availableUntil: "2027-01-09" })).toBe("until");
  expect(await reason({ ...listed, availableUntil: dayAfter(today, availabilityDays + 1) })).toBe("until");
  for (const bad of [{ about: "Write to someone@example.invalid" }, { experience: "Call +40 721 000 000" }, { displayName: "0721000000" }, { skills: ["mail@example.invalid"] }, { region: "1 Road, call 0721-000-000" },
    { about: "ｓｏｍｅｏｎｅ＠ｅｘａｍｐｌｅ．ｃｏｍ" }, { about: "Call ０７２１ ０００ ０００" }, { about: "Call ٠٧٢١٠٠٠٠٠٠" }, { about: "0721\u200b000\u200b000" }, { about: "0721–000–000" },
    { about: "See https://example.invalid/me" }, { experience: "www.example.invalid" }, { about: "Follow me on example.church" }, { skills: ["t.me/synthetic"] }]) {
    expect(await reason({ ...listed, ...bad }), JSON.stringify(bad)).toBe("contact");
  }
  expect(await reason({ ...listed, about: "Served from 2005 to 2015, then 2016 to 2020. Preaching, e.g. at camps.Then youth. D.Min. and M.Div. 9 a.m. to 5 p.m.\n2008-2012\n2012-2018" })).toBeNull();
  expect(await reason({ ...listed, displayName: "" })).toBe("name");
  for (const extra of [{ phone: "1" }, { email: "a@b.cd" }, { latitude: 1 }]) expect(await reason({ ...listed, ...extra })).toBe("ZodError");
  const saved = (await save(listed)).profile;
  expect(saved).toMatchObject({ visibility: "churches", adult: true, availableUntil: "2027-03-01" });
  expect((await save({ ...listed, availability: "not_accepting" })).profile.availableUntil).toBeNull();
  // Denomination is optional, from the shared list; the free text is kept only with "Other" and carries no contact details.
  expect((await save(listed)).profile).toMatchObject({ denomination: null, denominationOther: null });
  expect((await save({ ...listed, denomination: "Other", denominationOther: "House church" })).profile).toMatchObject({ denomination: "Other", denominationOther: "House church" });
  expect((await save({ ...listed, denomination: "Baptist", denominationOther: "House church" })).profile).toMatchObject({ denomination: "Baptist", denominationOther: null });
  expect(await reason({ ...listed, denomination: "Other", denominationOther: "Call 0721 000 000" })).toBe("contact");
  expect(await reason({ ...listed, denomination: "Anything" })).toBe("ZodError");
  await expect(f.admin.query("update minister_profiles set denomination = 'Anything' where user_id = $1", [person])).rejects.toMatchObject({ code: "23514" });
  // The database holds the adult rule for any writer.
  await expect(f.admin.query("update minister_profiles set adult_confirmed_at = null where user_id = $1", [person])).rejects.toMatchObject({ code: "23514" });
});

it("can always be hidden or paused, even with a passed date, and is checked again when shown", async () => {
  await save(listed);
  await f.admin.query("update minister_profiles set available_until = '2026-12-01' where user_id = $1", [person]);
  const stale = { ...listed, availableUntil: "2026-12-01", adult: false, roles: [], about: "Call 0721 000 000" };
  expect(await reason({ ...stale, visibility: "hidden" })).toBeNull();
  await save(listed);
  expect(await reason({ ...stale, paused: true })).toBeNull();
  // Pausing works with the name emptied too.
  expect(await reason({ ...listed, paused: true, displayName: "" })).toBeNull();
  expect(await reason(stale)).toBe("adult");
  expect(await reason({ ...listed, availableUntil: "2026-12-01" })).toBe("until");
  await save(listed);
});

it("keeps a takedown through remove and a new profile, until the account itself is deleted", async () => {
  const user = "minister-taken-down";
  await f.db.insert(users).values({ id: user, name: user, email: `${user}@example.invalid` });
  await save({ ...listed, denomination: "Other", denominationOther: "House church" }, user);
  await f.admin.query("update minister_profiles set suspended_at = now() where user_id = $1", [user]);
  // Not even a direct delete removes the marked row.
  await withUser(f.db, user, tx => tx.execute(sql`delete from minister_profiles`));
  expect((await f.admin.query("select count(*)::int as n from minister_profiles where user_id = $1 and suspended_at is not null", [user])).rows[0].n).toBe(1);
  await removeMinisterProfile(f.db, user);
  const emptied = (await f.admin.query("select * from minister_profiles where user_id = $1", [user])).rows[0];
  expect(emptied).toMatchObject({ display_name: "", about: "", experience: "", roles: [], skills: [], languages: [], country: null, region: null, denomination: null, denomination_other: null, visibility: "hidden", show_photo: false, adult_confirmed_at: null });
  expect(emptied.suspended_at).not.toBeNull();
  expect((await save(listed, user)).profile.suspended).toBe(true);
  await withUser(f.db, user, tx => tx.execute(sql`select public.account_delete('DELETE')`));
  expect((await f.admin.query("select count(*)::int as n from minister_profiles where user_id = $1", [user])).rows[0].n).toBe(0);
});

it("is private to its owner, and the takedown mark is not theirs to write", async () => {
  const seen = await withUser(f.db, other, tx => tx.execute(sql`select * from minister_profiles`));
  expect(seen.rows).toEqual([]);
  expect(await getMinisterProfile(f.db, other)).toEqual({ profile: null });
  await expect(withUser(f.db, other, tx => tx.execute(sql`insert into minister_profiles (user_id, display_name) values (${person}, 'x') on conflict (user_id) do nothing`))).rejects.toThrow();
  await f.admin.query("update minister_profiles set suspended_at = now() where user_id = $1", [person]);
  await expect(withUser(f.db, person, tx => tx.execute(sql`update minister_profiles set suspended_at = null`))).rejects.toMatchObject({ cause: { code: "42501" } });
  expect((await save(listed)).profile.suspended).toBe(true);
  await expect(f.workerPool.query("select * from minister_profiles")).rejects.toMatchObject({ code: "42501" });
});

it("is in the data export and goes with the account or on request", async () => {
  // The earlier takedown test left a mark; a marked profile is emptied rather than deleted (covered above).
  await f.admin.query("update minister_profiles set suspended_at = null");
  const exported = await withUser(f.db, person, tx => tx.execute<{ data: unknown }>(sql`select public.account_export() as data`));
  expect(JSON.stringify(exported.rows)).toContain("ministerProfile");
  expect(JSON.stringify(exported.rows)).toContain("Example County");
  await removeMinisterProfile(f.db, person);
  expect((await f.admin.query("select count(*)::int as n from minister_profiles")).rows[0].n).toBe(0);
  await save(listed, other);
  const gone = await withUser(f.db, other, tx => tx.execute<{ v: { outcome: string } }>(sql`select public.account_delete('DELETE') as v`));
  expect(gone.rows[0].v.outcome).toBe("deleted");
  expect((await f.admin.query("select count(*)::int as n from minister_profiles")).rows[0].n).toBe(0);
});

it("never puts a profile back for a deleted account, even for a save that was waiting on the deletion", async () => {
  const user = "minister-racing";
  await f.db.insert(users).values({ id: user, name: user, email: `${user}@example.invalid` });
  await save(listed, user);
  const pool = new Pool({ connectionString: f.appURL, max: 1 });
  const deleting = await pool.connect();
  try {
    await deleting.query("begin");
    await deleting.query("select set_config('app.user_id', $1, true)", [user]);
    expect((await deleting.query("select public.account_delete('DELETE') as v")).rows[0].v.outcome).toBe("deleted");
    // The save starts while the deletion holds the account and finishes after it commits.
    const late = save(listed, user).then(() => "saved", (error: { status?: number }) => error.status);
    await new Promise(resolve => setTimeout(resolve, 500));
    await deleting.query("commit");
    expect(await late).toBe(404);
  } finally {
    deleting.release();
    await pool.end();
  }
  expect((await f.admin.query("select count(*)::int as n from minister_profiles where user_id = $1", [user])).rows[0].n).toBe(0);
});

it("is closed in production", async () => {
  expect(ministerDirectoryEnabled({ NODE_ENV: "production" })).toBe(false);
  vi.stubEnv("HARVEST_ENV", "production");
  await expect(getMinisterProfile(f.db, person)).rejects.toMatchObject({ status: 404 });
  await expect(saveMinisterProfile(f.db, person, listed, today)).rejects.toMatchObject({ status: 404 });
  await expect(removeMinisterProfile(f.db, person)).rejects.toMatchObject({ status: 404 });
  vi.unstubAllEnvs();
});
