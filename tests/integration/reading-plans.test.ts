import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { testDatabase } from "../database";
import { seedPeople, noNetwork } from "./social-layer-fixture";
import { withUser } from "@/server/tenancy";
import {
  createReadingPlan, decideReadingPlan, deleteReadingPlan, followReadingPlan, listMinistryReadingPlans, listPublishedReadingPlans, listMyReadingPlans,
  readingPlanQueue, saveReadingPlan, setReadingDay, submitReadingPlan, unfollowReadingPlan, withdrawReadingPlan, getPublishedReadingPlan,
} from "@/server/reading-plans";

vi.mock("server-only", () => ({}));
let f: Awaited<ReturnType<typeof testDatabase>>;
let people: Awaited<ReturnType<typeof seedPeople>>;
const staff = "rp-staff", reader = "rp-reader";
const plan = (title = "Seven days in John", days = 2) => ({ title, description: "A synthetic plan.",
  days: Array.from({ length: days }, (_, index) => ({ passages: [{ book: "JHN", chapter: index + 1 }], note: index ? undefined : "Start here." })) });
const status = (promise: Promise<unknown>) => promise.then(() => 200, (e: { status?: number; name?: string }) => e.status ?? (e.name === "ZodError" ? 400 : 500));

beforeAll(async () => {
  noNetwork();
  f = await testDatabase({ migrationOwner: true });
  people = await seedPeople(f, "rp");
  for (const user of [staff, reader]) await f.admin.query("insert into users(id,name,email) values ($1,$1,$2)", [user, user + "@example.invalid"]);
  await f.admin.query("select public.platform_staff_grant($1,'reviewer','test')", [staff]);
}, 240_000);
afterAll(async () => { vi.restoreAllMocks(); await f?.close(); });

describe("ministry reading plans", () => {
  it("lets owners and admins write plans in their own ministry only, and never set the review state themselves", async () => {
    const made = await createReadingPlan(f.db, people.admin, people.tenant, plan());
    expect(made).toMatchObject({ status: "draft", version: 1, published: null, draft: { title: "Seven days in John" } });
    for (const user of [people.member, people.viewer, people.outsider]) expect(await status(createReadingPlan(f.db, user, people.tenant, plan()))).toBe(403);
    expect(await status(saveReadingPlan(f.db, people.outsider, people.other, made.id, { ...plan("Taken"), version: 1 }))).toBe(404);
    expect(await status(saveReadingPlan(f.db, people.owner, people.tenant, made.id, { ...plan("Stale"), version: 9 }))).toBe(409);
    await expect(f.pool.query("update reading_plans set status='approved'")).rejects.toMatchObject({ code: "42501" });
    for (const bad of [{ ...plan(), days: [{ passages: [] }] }, { ...plan(), days: [{ passages: [{ book: "JHN", chapter: 99 }] }] }, { ...plan(), title: "" }, { ...plan(), status: "approved" }]) {
      expect(await status(createReadingPlan(f.db, people.owner, people.tenant, bad))).toBe(400);
    }
  });

  it("publishes a plan only after Harvest staff approve the version they saw", async () => {
    const made = await createReadingPlan(f.db, people.owner, people.tenant, plan("Approval walk"));
    expect(await status(submitReadingPlan(f.db, people.owner, people.tenant, made.id, { version: 1 }))).toBe(200);
    expect((await listPublishedReadingPlans(f.db)).map((item) => item.title)).not.toContain("Approval walk");
    for (const user of [people.owner, reader]) expect(await status(readingPlanQueue(f.db, user))).toBe(404);
    const [queued] = (await readingPlanQueue(f.db, staff)).filter((item) => item.id === made.id);
    expect(queued).toMatchObject({ ministry: "rp ministry", draft: { title: "Approval walk" }, version: 2 });
    // The ministry edits while the plan waits: the reviewer's older copy cannot be approved.
    await saveReadingPlan(f.db, people.owner, people.tenant, made.id, { ...plan("Approval walk, edited"), version: 2 });
    expect(await status(decideReadingPlan(f.db, staff, made.id, { decision: "approve", version: queued.version }))).toBe(409);
    expect(await status(decideReadingPlan(f.db, staff, made.id, { decision: "reject", version: 3 }))).toBe(400);
    expect(await status(decideReadingPlan(f.db, people.owner, made.id, { decision: "approve", version: 3 }))).toBe(404);
    expect(await decideReadingPlan(f.db, staff, made.id, { decision: "approve", version: 3 })).toEqual({ status: "approved" });
    expect((await listPublishedReadingPlans(f.db)).find((item) => item.id === made.id)).toMatchObject({ title: "Approval walk, edited", days: 2, ministry: "rp ministry" });
    // Editing the approved plan changes nothing readers see until it is approved again.
    const current = (await listMinistryReadingPlans(f.db, people.owner, people.tenant)).find((item) => item.id === made.id)!;
    await saveReadingPlan(f.db, people.owner, people.tenant, made.id, { ...plan("Unapproved title"), version: current.version });
    expect((await getPublishedReadingPlan(f.db, made.id)).title).toBe("Approval walk, edited");
    await withdrawReadingPlan(f.db, people.owner, people.tenant, made.id);
    expect(await status(getPublishedReadingPlan(f.db, made.id))).toBe(404);
    await deleteReadingPlan(f.db, people.owner, people.tenant, made.id);
  });

  it("lets a person follow an approved plan and keep their own progress, private to them", async () => {
    const made = await createReadingPlan(f.db, people.owner, people.tenant, plan("Followed", 3));
    expect(await status(followReadingPlan(f.db, reader, made.id))).toBe(404);
    await submitReadingPlan(f.db, people.owner, people.tenant, made.id, { version: 1 });
    await decideReadingPlan(f.db, staff, made.id, { decision: "approve", version: 2 });
    await followReadingPlan(f.db, reader, made.id);
    await followReadingPlan(f.db, reader, made.id);
    await setReadingDay(f.db, reader, made.id, { day: 2, done: true });
    await setReadingDay(f.db, reader, made.id, { day: 1, done: true });
    await setReadingDay(f.db, reader, made.id, { day: 2, done: true });
    expect(await status(setReadingDay(f.db, reader, made.id, { day: 4, done: true }))).toBe(400);
    expect(await listMyReadingPlans(f.db, reader)).toEqual([expect.objectContaining({ planId: made.id, title: "Followed", done: [1, 2], available: true, ministry: "rp ministry" })]);
    await setReadingDay(f.db, reader, made.id, { day: 2, done: false });
    expect((await listMyReadingPlans(f.db, reader))[0].done).toEqual([1]);
    expect(await listMyReadingPlans(f.db, people.owner)).toEqual([]);
    expect(await status(setReadingDay(f.db, people.owner, made.id, { day: 1, done: true }))).toBe(404);
    await withUser(f.db, people.owner, async (tx) => {
      expect((await tx.execute(sql`select * from personal_reading_plans`)).rows).toEqual([]);
    });
    // Suspending hides the plan but keeps the person's progress.
    await decideReadingPlan(f.db, staff, made.id, { decision: "suspend", version: 3, reason: "Synthetic reason" });
    expect(await listMyReadingPlans(f.db, reader)).toEqual([expect.objectContaining({ planId: made.id, available: false, done: [1] })]);
    expect(await status(followReadingPlan(f.db, people.member, made.id))).toBe(404);
    expect(await status(submitReadingPlan(f.db, people.owner, people.tenant, made.id, { version: 3 }))).toBe(409);
    const data = await withUser(f.db, reader, async (tx) => (await tx.execute<{ v: unknown }>(sql`select public.account_export() as v`)).rows[0].v);
    expect(JSON.stringify(data)).toContain("personalReadingPlans");
    await unfollowReadingPlan(f.db, reader, made.id);
    expect(await listMyReadingPlans(f.db, reader)).toEqual([]);
    await withUser(f.db, reader, (tx) => tx.execute(sql`select public.account_delete('DELETE')`));
    expect((await f.admin.query("select 1 from personal_reading_plans where user_id=$1", [reader])).rows).toEqual([]);
  });

  it("answers not found for an unknown plan", async () => {
    expect(await status(getPublishedReadingPlan(f.db, randomUUID()))).toBe(404);
    expect(await status(getPublishedReadingPlan(f.db, "nope"))).toBe(404);
  });
});
