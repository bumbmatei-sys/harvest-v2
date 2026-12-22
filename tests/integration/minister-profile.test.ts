import { afterAll, beforeAll, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { sql } from "drizzle-orm";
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
  for (const bad of [{ about: "Write to someone@example.invalid" }, { experience: "Call +40 721 000 000" }, { displayName: "0721000000" }, { skills: ["mail@example.invalid"] }, { region: "1 Road, call 0721-000-000" }]) {
    expect(await reason({ ...listed, ...bad }), JSON.stringify(bad)).toBe("ZodError");
  }
  expect(await reason({ ...listed, about: "Served from 2005 to 2015, then 2016 to 2020." })).toBeNull();
  for (const extra of [{ phone: "1" }, { email: "a@b.cd" }, { latitude: 1 }]) expect(await reason({ ...listed, ...extra })).toBe("ZodError");
  const saved = (await save(listed)).profile;
  expect(saved).toMatchObject({ visibility: "churches", adult: true, availableUntil: "2027-03-01" });
  expect((await save({ ...listed, availability: "not_accepting" })).profile.availableUntil).toBeNull();
  // The database holds the adult rule for any writer.
  await expect(f.admin.query("update minister_profiles set adult_confirmed_at = null where user_id = $1", [person])).rejects.toMatchObject({ code: "23514" });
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

it("is closed in production", async () => {
  expect(ministerDirectoryEnabled({ NODE_ENV: "production" })).toBe(false);
  vi.stubEnv("HARVEST_ENV", "production");
  await expect(getMinisterProfile(f.db, person)).rejects.toMatchObject({ status: 404 });
  await expect(saveMinisterProfile(f.db, person, listed, today)).rejects.toMatchObject({ status: 404 });
  await expect(removeMinisterProfile(f.db, person)).rejects.toMatchObject({ status: 404 });
  vi.unstubAllEnvs();
});
