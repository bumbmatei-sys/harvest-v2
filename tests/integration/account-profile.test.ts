import { afterAll, beforeAll, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { testDatabase } from "../database";
import { userProfiles, users } from "../../src/db/schema";
import { withUser } from "../../src/server/tenancy";
import { getAccountProfile, saveOnboarding, skipOnboarding, updateAccountProfile } from "../../src/server/account-profile";

// HC-08: a personal account's profile is private to its owner; existing accounts are backfilled as skipped.
let f: Awaited<ReturnType<typeof testDatabase>>;

beforeAll(async () => {
  f = await testDatabase({
    beforeUserProfilesMigration: async (admin) => {
      await admin.query("insert into users (id, name, email, email_verified) values ('old-1', 'Old One', 'old-1@example.test', true)");
    },
  });
  await f.db.insert(users).values(["p-a", "p-b", "p-c", "p-d"].map((id) => ({ id, name: id, email: `${id}@example.test`, emailVerified: true })));
});
afterAll(async () => { await f?.close(); });

it("backfills pre-existing accounts as skipped and leaves new accounts pending", async () => {
  expect((await getAccountProfile(f.db, "old-1")).onboarding).toBe("skipped");
  expect((await getAccountProfile(f.db, "p-a")).onboarding).toBe("pending");
});

it("saves onboarding: name, language, city, and marks it completed", async () => {
  const saved = await saveOnboarding(f.db, "p-a", { name: "  Maria  ", locale: "en", cityRegion: " Berlin " });
  expect(saved).toMatchObject({ name: "Maria", locale: "en", cityRegion: "Berlin", onboarding: "completed" });
  expect((await f.admin.query("select name, locale from users where id = 'p-a'")).rows[0]).toEqual({ name: "Maria", locale: "en" });
});

it("skips onboarding without touching the profile, and a completed account stays completed", async () => {
  expect((await skipOnboarding(f.db, "p-b")).onboarding).toBe("skipped");
  const first = (await f.admin.query("select onboarding_skipped_at from user_profiles where user_id = 'p-b'")).rows[0].onboarding_skipped_at;
  await skipOnboarding(f.db, "p-b");
  expect((await f.admin.query("select onboarding_skipped_at from user_profiles where user_id = 'p-b'")).rows[0].onboarding_skipped_at).toEqual(first);
  expect((await skipOnboarding(f.db, "p-a")).onboarding).toBe("completed");
});

it("updates the profile without changing onboarding status", async () => {
  const before = await getAccountProfile(f.db, "p-c");
  const updated = await updateAccountProfile(f.db, "p-c", { name: "Chris", locale: null, cityRegion: null });
  expect(before.onboarding).toBe("pending");
  expect(updated).toMatchObject({ name: "Chris", locale: null, cityRegion: null, onboarding: "pending" });
});

it("rejects invalid input in the service and in the database", async () => {
  await expect(saveOnboarding(f.db, "p-a", { name: "", locale: null, cityRegion: null })).rejects.toThrow();
  await expect(saveOnboarding(f.db, "p-a", { name: "x".repeat(101), locale: null, cityRegion: null })).rejects.toThrow();
  await expect(saveOnboarding(f.db, "p-a", { name: "Ok", locale: "xx", cityRegion: null })).rejects.toThrow();
  await expect(saveOnboarding(f.db, "p-a", { name: "Ok", locale: null, cityRegion: "y".repeat(201) })).rejects.toThrow();
  await expect(saveOnboarding(f.db, "p-a", { name: "Ok", locale: null, cityRegion: null, extra: 1 })).rejects.toThrow();
  await expect(f.admin.query("update user_profiles set city_region = '' where user_id = 'p-a'")).rejects.toThrow(/user_profile_city_region/);
});

it("lets a person read and write only their own row", async () => {
  // Explicit columns: the runtime role may not read community_calendar_hash (0238), so a bare select or returning is refused.
  const readable = { userId: userProfiles.userId, cityRegion: userProfiles.cityRegion };
  expect(await withUser(f.db, "p-b", (tx) => tx.select(readable).from(userProfiles).where(eq(userProfiles.userId, "p-b"))))
    .toEqual([{ userId: "p-b", cityRegion: null }]);
  expect(await withUser(f.db, "p-b", (tx) => tx.select(readable).from(userProfiles).where(eq(userProfiles.userId, "p-a")))).toEqual([]);
  expect(await withUser(f.db, "p-b", (tx) => tx.update(userProfiles).set({ cityRegion: "Hijack" }).where(eq(userProfiles.userId, "p-a")).returning(readable))).toEqual([]);
  await expect(withUser(f.db, "p-b", (tx) => tx.select({ hash: userProfiles.communityCalendarHash }).from(userProfiles).where(eq(userProfiles.userId, "p-b"))))
    .rejects.toMatchObject({ cause: { code: "42501" } });
  // p-d has no row yet, so only the policy's WITH CHECK (not the primary key) can stop this insert.
  await expect(withUser(f.db, "p-b", (tx) => tx.insert(userProfiles).values({ userId: "p-d" }))).rejects.toMatchObject({ cause: { code: "42501" } });
  expect((await f.admin.query("select 1 from user_profiles where user_id = 'p-d'")).rows).toEqual([]);
  expect((await f.admin.query("select city_region from user_profiles where user_id = 'p-a'")).rows[0]).toEqual({ city_region: "Berlin" });
});

it("gives the runtime role no delete right and removes the row with the account", async () => {
  await expect(withUser(f.db, "p-a", (tx) => tx.delete(userProfiles).where(eq(userProfiles.userId, "p-a")))).rejects.toThrow();
  await f.admin.query("delete from users where id = 'p-a'");
  expect((await f.admin.query("select 1 from user_profiles where user_id = 'p-a'")).rows).toEqual([]);
});

it("keeps bio and time zone private, preserves omitted fields and clears explicit nulls", async () => {
  const base = { name: "Chris", locale: null, cityRegion: null };
  const fields = { bio: "About Chris", timeZone: "Europe/Berlin" };
  expect(await updateAccountProfile(f.db, "p-c", { ...base, ...fields })).toMatchObject(fields);
  expect(await saveOnboarding(f.db, "p-c", base)).toMatchObject(fields);
  expect(await withUser(f.db, "p-b", (tx) => tx.select({ bio: userProfiles.bio, timeZone: userProfiles.timeZone })
    .from(userProfiles).where(eq(userProfiles.userId, "p-c")))).toEqual([]);
  const cleared = { bio: null, timeZone: null };
  expect(await updateAccountProfile(f.db, "p-c", { ...base, ...cleared })).toMatchObject(cleared);
});

it("never empties a stored town from the first run: an empty box there means not given", async () => {
  await f.admin.query("insert into users(id,name,email,email_verified) values ('p-town','Maria','p-town@example.invalid',true)");
  await updateAccountProfile(f.db, "p-town", { name: "Maria", cityRegion: "Porto" });
  expect((await saveOnboarding(f.db, "p-town", { name: "Maria", cityRegion: null })).cityRegion).toBe("Porto");
  expect((await updateAccountProfile(f.db, "p-town", { name: "Maria", cityRegion: null })).cityRegion).toBeNull();
});

it("keeps what another device saved in a field this one did not change, and asks when both changed it", async () => {
  const was = { name: "p-d", locale: null, cityRegion: null, bio: null };
  const save = (change: object) => updateAccountProfile(f.db, "p-d", { ...was, ...change, was });
  await save({ bio: "Written on the phone" });
  expect(await save({ name: "New name" })).toMatchObject({ name: "New name", bio: "Written on the phone" });
  await expect(save({ bio: "Written on the computer" })).rejects.toMatchObject({ status: 409, details: { reason: "changed" } });
  expect(await getAccountProfile(f.db, "p-d")).toMatchObject({ name: "New name", bio: "Written on the phone" });
});

it("takes the save made while leaving, whether or not the one still on its way landed first", async () => {
  const was = { name: "p-c", locale: null, cityRegion: null, bio: null };
  const first = { ...was, bio: "Hello wor" }, last = { ...was, bio: "Hello world, all of it" };
  // The first one landed.
  await updateAccountProfile(f.db, "p-c", { ...first, was });
  await updateAccountProfile(f.db, "p-c", { ...last, was, pending: [first] });
  expect((await getAccountProfile(f.db, "p-c")).bio).toBe("Hello world, all of it");
  // It has not landed: the start still holds.
  await updateAccountProfile(f.db, "p-c", { ...last, bio: null, was: last });
  await updateAccountProfile(f.db, "p-c", { ...last, was, pending: [first] });
  expect((await getAccountProfile(f.db, "p-c")).bio).toBe("Hello world, all of it");
});
