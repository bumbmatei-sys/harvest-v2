import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { testDatabase } from "../database";
import { seedPeople, noNetwork } from "./social-layer-fixture";
import { withUser } from "@/server/tenancy";
import {
  createReadingPlan, decideReadingPlan, deleteReadingPlan, followReadingPlan, listMinistryReadingPlans, listPublishedReadingPlans, listMyReadingPlans,
  publishedReadingPlansForStaff, readingPlanQueue, saveReadingPlan, setReadingDay, submitReadingPlan, unfollowReadingPlan, withdrawReadingPlan, getPublishedReadingPlan,
  listSavedReadingPlans, saveReadingPlanForLater, unsaveReadingPlan, updateMyReadingPlan,
} from "@/server/reading-plans";
import { planCoverUrl, setPlanCover } from "@/server/reading-plan-covers";
import { reminderDue } from "@/lib/reading-plan";
import type { StorageAdapter } from "@/server/storage/adapter";

vi.mock("server-only", () => ({}));
let f: Awaited<ReturnType<typeof testDatabase>>;
let people: Awaited<ReturnType<typeof seedPeople>>;
const staff = "rp-staff", admin = "rp-platform-admin", reader = "rp-reader";
const plan = (title = "Seven days in John", days = 2) => ({ title, description: "A synthetic plan.",
  days: Array.from({ length: days }, (_, index) => ({ passages: [{ book: "JHN", chapter: index + 1 }], note: index ? undefined : "Start here." })) });
const status = (promise: Promise<unknown>) => promise.then(() => 200, (e: { status?: number; name?: string }) => e.status ?? (e.name === "ZodError" ? 400 : 500));

beforeAll(async () => {
  noNetwork();
  f = await testDatabase({ migrationOwner: true });
  people = await seedPeople(f, "rp");
  for (const user of [staff, admin, reader]) await f.admin.query("insert into users(id,name,email) values ($1,$1,$2)", [user, user + "@example.invalid"]);
  await f.admin.query("select public.platform_staff_grant($1,'reviewer','test')", [staff]);
    await f.admin.query("select public.platform_staff_grant($1,'admin','test')", [admin]);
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
    expect((await listPublishedReadingPlans(f.db)).plans.map((item) => item.title)).not.toContain("Approval walk");
    for (const user of [people.owner, reader]) expect(await status(readingPlanQueue(f.db, user))).toBe(404);
    const [queued] = (await readingPlanQueue(f.db, staff)).filter((item) => item.id === made.id);
    expect(queued).toMatchObject({ ministry: "rp ministry", draft: { title: "Approval walk" }, version: 2 });
    // The ministry edits while the plan waits: the reviewer's older copy cannot be approved.
    await saveReadingPlan(f.db, people.owner, people.tenant, made.id, { ...plan("Approval walk, edited"), version: 2 });
    expect(await status(decideReadingPlan(f.db, staff, made.id, { decision: "approve", version: queued.version }))).toBe(409);
    expect(await status(decideReadingPlan(f.db, staff, made.id, { decision: "reject", version: 3 }))).toBe(400);
    expect(await status(decideReadingPlan(f.db, people.owner, made.id, { decision: "approve", version: 3 }))).toBe(404);
    expect(await decideReadingPlan(f.db, staff, made.id, { decision: "approve", version: 3 })).toEqual({ status: "approved" });
    expect((await listPublishedReadingPlans(f.db)).plans.find((item) => item.id === made.id)).toMatchObject({ title: "Approval walk, edited", days: 2, ministry: "rp ministry" });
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
    expect(await followReadingPlan(f.db, reader, made.id)).toEqual({ planId: made.id, following: true, done: [] });
    await followReadingPlan(f.db, reader, made.id.toUpperCase());
    await setReadingDay(f.db, reader, made.id, { day: 2, done: true });
    await setReadingDay(f.db, reader, made.id, { day: 1, done: true });
    await setReadingDay(f.db, reader, made.id, { day: 2, done: true });
    expect(await status(setReadingDay(f.db, reader, made.id, { day: 4, done: true }))).toBe(400);
    expect(await listMyReadingPlans(f.db, reader)).toEqual([expect.objectContaining({ planId: made.id, title: "Followed", done: [1, 2], available: true, ministry: "rp ministry" })]);
    expect(await followReadingPlan(f.db, reader, made.id.toUpperCase())).toEqual({ planId: made.id, following: true, done: [1, 2] });
    await setReadingDay(f.db, reader, made.id, { day: 2, done: false });
    expect((await listMyReadingPlans(f.db, reader))[0].done).toEqual([1]);
    expect(await listMyReadingPlans(f.db, people.owner)).toEqual([]);
    expect(await status(setReadingDay(f.db, people.owner, made.id, { day: 1, done: true }))).toBe(404);
    await withUser(f.db, people.owner, async (tx) => {
      expect((await tx.execute(sql`select * from personal_reading_plans`)).rows).toEqual([]);
    });
    // Suspending hides the plan but keeps the person's progress.
    await decideReadingPlan(f.db, staff, made.id, { decision: "suspend", reason: "Synthetic reason" });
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

describe("moderation, followers and history", () => {
  async function approved(title: string, days = 3) {
    const made = await createReadingPlan(f.db, people.owner, people.tenant, plan(title, days));
    await submitReadingPlan(f.db, people.owner, people.tenant, made.id, { version: made.version });
    await decideReadingPlan(f.db, staff, made.id, { decision: "approve", version: made.version + 1 });
    return { id: made.id, version: made.version + 2 };
  }
  const mine = async (id: string) => (await listMinistryReadingPlans(f.db, people.owner, people.tenant)).find((item) => item.id === id)!;

  it("lets staff take a plan down however often the ministry edits it, and lift the suspension back to a draft", async () => {
    const made = await approved("Edited under review");
    const published = await publishedReadingPlansForStaff(f.db, staff);
    expect(published.items.find((item) => item.id === made.id)).toMatchObject({ title: "Edited under review", ministry: "rp ministry" });
    expect(await status(publishedReadingPlansForStaff(f.db, people.owner))).toBe(404);
    await saveReadingPlan(f.db, people.owner, people.tenant, made.id, { ...plan("Edited again"), version: made.version });
    expect(await decideReadingPlan(f.db, staff, made.id, { decision: "suspend", reason: "Synthetic reason" })).toEqual({ status: "suspended" });
    expect(await status(getPublishedReadingPlan(f.db, made.id))).toBe(404);
    expect(await mine(made.id)).toMatchObject({ status: "suspended", reviewReason: "Synthetic reason", published: null });
    expect(await status(submitReadingPlan(f.db, people.owner, people.tenant, made.id, { version: (await mine(made.id)).version }))).toBe(409);
    expect(await status(withdrawReadingPlan(f.db, people.owner, people.tenant, made.id))).toBe(409);
    expect(await status(decideReadingPlan(f.db, people.owner, made.id, { decision: "reinstate" }))).toBe(404);
    // A reviewer may stop a plan at once; only an admin may lift that.
    expect(await status(decideReadingPlan(f.db, staff, made.id, { decision: "reinstate" }))).toBe(404);
    expect(await mine(made.id)).toMatchObject({ status: "suspended", published: null });
    expect(await decideReadingPlan(f.db, admin, made.id, { decision: "reinstate" })).toEqual({ status: "draft" });
    expect(await status(getPublishedReadingPlan(f.db, made.id))).toBe(404);
    expect(await status(submitReadingPlan(f.db, people.owner, people.tenant, made.id, { version: (await mine(made.id)).version }))).toBe(200);
    expect(await status(decideReadingPlan(f.db, admin, made.id, { decision: "reinstate" }))).toBe(409);
  });

  it("tells the ministry how many people follow, and writes each change to its audit log", async () => {
    const made = await approved("Followed and logged");
    for (const user of [people.member, people.viewer]) await followReadingPlan(f.db, user, made.id);
    expect((await mine(made.id)).followers).toBe(2);
    await saveReadingPlan(f.db, people.owner, people.tenant, made.id, { ...plan("Followed and logged", 2), version: made.version });
    await withdrawReadingPlan(f.db, people.owner, people.tenant, made.id);
    await deleteReadingPlan(f.db, people.owner, people.tenant, made.id);
    const { rows } = await f.admin.query("select action, actor_id from audit_logs where tenant_id=$1 and target_id=$2 order by created_at", [people.tenant, made.id]);
    expect(rows.map((row) => row.action)).toEqual(["reading_plan.create", "reading_plan.submit", "reading_plan.edit", "reading_plan.withdraw", "reading_plan.delete"]);
    expect(new Set(rows.map((row) => row.actor_id))).toEqual(new Set([people.owner]));
  });

  it("can always untick a day, also beyond a shorter new version or after the plan was taken down", async () => {
    const made = await approved("Shrinking", 3);
    await followReadingPlan(f.db, people.member, made.id);
    await setReadingDay(f.db, people.member, made.id, { day: 2, done: true });
    await setReadingDay(f.db, people.member, made.id, { day: 3, done: true });
    await saveReadingPlan(f.db, people.owner, people.tenant, made.id, { ...plan("Shrinking", 1), version: made.version });
    await submitReadingPlan(f.db, people.owner, people.tenant, made.id, { version: made.version + 1 });
    await decideReadingPlan(f.db, staff, made.id, { decision: "approve", version: made.version + 2 });
    // Days the shorter edition no longer has are not counted, in the list or in the answer.
    expect((await listMyReadingPlans(f.db, people.member)).find((item) => item.planId === made.id)).toMatchObject({ done: [], days: [expect.anything()] });
    expect(await setReadingDay(f.db, people.member, made.id, { day: 1, done: true })).toMatchObject({ done: [1] });
    expect(await setReadingDay(f.db, people.member, made.id, { day: 3, done: false })).toMatchObject({ done: [1] });
    expect(await setReadingDay(f.db, people.member, made.id, { day: 1, done: false })).toMatchObject({ done: [] });
    expect(await status(setReadingDay(f.db, people.member, made.id, { day: 3, done: true }))).toBe(400);
    await decideReadingPlan(f.db, staff, made.id, { decision: "suspend", reason: "Synthetic reason" });
    expect(await setReadingDay(f.db, people.member, made.id, { day: 2, done: false })).toMatchObject({ done: [] });
    // Following again keeps what was read, and an id in capitals is the same plan.
    expect(await status(setReadingDay(f.db, people.member, made.id, { day: 1, done: true }))).toBe(404);
  });

  it("pages the public list", async () => {
    const content = JSON.stringify({ title: "Zz paged plan", description: "", days: [{ passages: [{ book: "JHN", chapter: 1 }] }] });
    await f.admin.query("insert into reading_plans (tenant_id, draft, published, status) select $1, $2, $2, 'approved' from generate_series(1, 55)", [people.tenant, content]);
    const first = await listPublishedReadingPlans(f.db);
    expect(first.plans).toHaveLength(50);
    expect(first.next).toBe(2);
    const second = await listPublishedReadingPlans(f.db, "2");
    expect(second.next).toBeNull();
    expect(new Set([...first.plans, ...second.plans].map((item) => item.id)).size).toBe(first.plans.length + second.plans.length);
    for (const bad of ["0", "x", "-1"]) expect(await status(listPublishedReadingPlans(f.db, bad))).toBe(400);
  });
});

describe("the new reading plans", () => {
  const today = new Date().toISOString().slice(0, 10), shift = (days: number) => new Date(Date.parse(`${today}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
  const devotional = { title: "Synthetic devotional", text: "Synthetic words for today." };
  const rich = (title: string) => ({ title, description: "", topics: ["hope", "love"], days: [
    { devotional, passages: [{ book: "JHN", chapter: 1, verse: 1, endVerse: 5 }, { book: "PSA", chapter: 23 }] },
    { passages: [{ book: "ROM", chapter: 8 }] },
  ] });
  async function approvedRich(title: string) {
    const made = await createReadingPlan(f.db, people.owner, people.tenant, rich(title));
    await submitReadingPlan(f.db, people.owner, people.tenant, made.id, { version: made.version });
    await decideReadingPlan(f.db, staff, made.id, { decision: "approve", version: made.version + 1 });
    return { id: made.id, version: made.version + 2 };
  }
  const mineOf = async (user: string, id: string) => (await listMyReadingPlans(f.db, user)).find((item) => item.planId === id)!;

  it("keeps cards with topics and books, and refuses unknown or too many topics", async () => {
    const made = await approvedRich("Cards");
    expect((await listPublishedReadingPlans(f.db)).plans.concat((await listPublishedReadingPlans(f.db, "2")).plans).find((item) => item.id === made.id))
      .toMatchObject({ topics: ["hope", "love"], days: 2, cover: null });
    const one = await getPublishedReadingPlan(f.db, made.id);
    expect(one.books.sort()).toEqual(["JHN", "PSA", "ROM"]);
    expect(one).toMatchObject({ readers: null, handle: null, logo: false });
    for (const topics of [["nope"], ["hope", "love", "faith", "peace"], ["hope", "hope"]]) expect(await status(createReadingPlan(f.db, people.owner, people.tenant, { ...rich("Bad"), topics }))).toBe(400);
  });

  it("ticks a day when its parts are read, keeps finished parts when the ministry edits, and finishes the plan with private stars", async () => {
    const made = await approvedRich("Parts");
    await followReadingPlan(f.db, people.viewer, made.id, shift(0));
    expect(await status(updateMyReadingPlan(f.db, people.viewer, made.id, { stars: 5 }))).toBe(400);
    expect(await status(updateMyReadingPlan(f.db, people.viewer, made.id, { day: 1, part: "GEN.1.-", read: true }))).toBe(400);
    expect(await updateMyReadingPlan(f.db, people.viewer, made.id, { day: 1, part: "devotional", read: true })).toMatchObject({ done: [] });
    await updateMyReadingPlan(f.db, people.viewer, made.id, { day: 1, part: "JHN.1.1-5", read: true });
    expect(await updateMyReadingPlan(f.db, people.viewer, made.id, { day: 1, part: "PSA.23.-", read: true })).toMatchObject({ done: [1] });
    // A part unticked opens the day again.
    expect(await updateMyReadingPlan(f.db, people.viewer, made.id, { day: 1, part: "PSA.23.-", read: false })).toMatchObject({ done: [] });
    // The ministry reorders the passages and it is approved again: what was read stays read.
    const edited = rich("Parts");
    edited.days[0].passages.reverse();
    await saveReadingPlan(f.db, people.owner, people.tenant, made.id, { ...edited, version: made.version });
    await submitReadingPlan(f.db, people.owner, people.tenant, made.id, { version: made.version + 1 });
    await decideReadingPlan(f.db, staff, made.id, { decision: "approve", version: made.version + 2 });
    expect((await mineOf(people.viewer, made.id)).parts["1"]).toEqual(["devotional", "JHN.1.1-5"]);
    await updateMyReadingPlan(f.db, people.viewer, made.id, { day: 1, part: "PSA.23.-", read: true });
    expect(await updateMyReadingPlan(f.db, people.viewer, made.id, { day: 2, part: "ROM.8.-", read: true })).toMatchObject({ done: [1, 2] });
    await updateMyReadingPlan(f.db, people.viewer, made.id, { stars: 4 });
    expect(await mineOf(people.viewer, made.id)).toMatchObject({ stars: 4, finishedAt: expect.any(String) });
    // Stars and progress are nobody else's: not another person's, not the ministry's.
    expect(await mineOf(people.member, made.id)).toBeUndefined();
    expect(await status(updateMyReadingPlan(f.db, people.member, made.id, { stars: 1 }))).toBe(404);
    expect(JSON.stringify(await listMinistryReadingPlans(f.db, people.owner, people.tenant))).not.toContain("stars");
  });

  it("starts on the chosen day, catches up and keeps a reminder in the person's zone", async () => {
    const made = await approvedRich("Dates");
    await followReadingPlan(f.db, people.viewer, made.id, shift(-2));
    expect((await mineOf(people.viewer, made.id)).startDate).toBe(shift(-2));
    await updateMyReadingPlan(f.db, people.viewer, made.id, { day: 1, done: true });
    await updateMyReadingPlan(f.db, people.viewer, made.id, { catchUp: today });
    // Day 2 is the first unread day, so it becomes today.
    expect((await mineOf(people.viewer, made.id)).startDate).toBe(shift(-1));
    expect(await status(updateMyReadingPlan(f.db, people.viewer, made.id, { catchUp: shift(30) }))).toBe(400);
    expect(await status(followReadingPlan(f.db, people.member, made.id, shift(-40)))).toBe(400);
    await updateMyReadingPlan(f.db, people.viewer, made.id, { reminder: { at: "07:30", zone: "Europe/Bucharest" } });
    expect(await mineOf(people.viewer, made.id)).toMatchObject({ reminderAt: "07:30", reminderZone: "Europe/Bucharest" });
    for (const bad of [{ at: "25:00", zone: "UTC" }, { at: "07:00", zone: "Nowhere/Town" }]) expect(await status(updateMyReadingPlan(f.db, people.viewer, made.id, { reminder: bad }))).toBe(400);
    await updateMyReadingPlan(f.db, people.viewer, made.id, { reminder: null });
    expect((await mineOf(people.viewer, made.id)).reminderAt).toBeNull();
  });

  it("saves plans for one person only, drops withdrawn ones and shows readers only from five", async () => {
    const made = await approvedRich("Saved");
    await saveReadingPlanForLater(f.db, people.viewer, made.id);
    await saveReadingPlanForLater(f.db, people.viewer, made.id);
    expect((await listSavedReadingPlans(f.db, people.viewer)).map((item) => item.id)).toEqual([made.id]);
    expect(await listSavedReadingPlans(f.db, people.member)).toEqual([]);
    await withUser(f.db, people.member, async (tx) => expect((await tx.execute(sql`select * from personal_saved_plans`)).rows).toEqual([]));
    for (const user of [people.owner, people.admin, people.member, people.viewer]) await followReadingPlan(f.db, user, made.id);
    expect((await getPublishedReadingPlan(f.db, made.id)).readers).toBeNull();
    await followReadingPlan(f.db, people.outsider, made.id);
    expect((await getPublishedReadingPlan(f.db, made.id)).readers).toBe(5);
    await withdrawReadingPlan(f.db, people.owner, people.tenant, made.id);
    expect(await listSavedReadingPlans(f.db, people.viewer)).toEqual([]);
    expect(await status(saveReadingPlanForLater(f.db, people.member, made.id))).toBe(404);
    expect(await mineOf(people.viewer, made.id)).toMatchObject({ available: false });
    await unsaveReadingPlan(f.db, people.viewer, made.id);
    expect((await f.admin.query("select 1 from personal_saved_plans where user_id=$1", [people.viewer])).rows).toEqual([]);
  });

  it("shows a draft's cover to the ministry's and Harvest's staff only, and to readers once approved", async () => {
    const made = await createReadingPlan(f.db, people.owner, people.tenant, rich("Covered")), file = randomUUID();
    await f.admin.query("insert into reading_plan_cover_files (id, tenant_id, key, name, mime, size, checksum, status) values ($1,$2,$3,'cover.png','image/png',10,$4,'ready')",
      [file, people.tenant, `workspaces/${people.tenant}/reading-plans/covers/${file}`, "a".repeat(64)]);
    await setPlanCover(f.db, people.owner, { tenantId: people.tenant, planId: made.id }, { fileId: file, version: 1 });
    const storage = () => ({ presignDownload: async (key: string) => `signed:${key}` }) as unknown as StorageAdapter;
    expect(await planCoverUrl(f.db, null, made.id, false, storage)).toBeNull();
    for (const user of [people.owner, staff]) expect(await planCoverUrl(f.db, user, made.id, true, storage)).toContain(file);
    for (const user of [people.member, people.outsider]) expect(await planCoverUrl(f.db, user, made.id, true, storage)).toBeNull();
    await submitReadingPlan(f.db, people.owner, people.tenant, made.id, { version: 2 });
    await decideReadingPlan(f.db, staff, made.id, { decision: "approve", version: 3 });
    expect(await planCoverUrl(f.db, null, made.id, false, storage)).toContain(file);
  });

  it("puts saved plans in the export and removes them with the account", async () => {
    const made = await approvedRich("Gone with the account");
    await f.admin.query("insert into users(id,name,email) values ('rp-leaver','rp-leaver','rp-leaver@example.invalid')");
    await saveReadingPlanForLater(f.db, "rp-leaver", made.id);
    await followReadingPlan(f.db, "rp-leaver", made.id);
    const data = await withUser(f.db, "rp-leaver", async (tx) => (await tx.execute<{ v: unknown }>(sql`select public.account_export() as v`)).rows[0].v);
    expect(JSON.stringify(data)).toContain("personalSavedPlans");
    await withUser(f.db, "rp-leaver", (tx) => tx.execute(sql`select public.account_delete('DELETE')`));
    for (const table of ["personal_saved_plans", "personal_reading_plans"]) expect((await f.admin.query(`select 1 from ${table} where user_id='rp-leaver'`)).rows).toEqual([]);
  });
});

describe("the plan reminder in the bell", () => {
  it("is due from its time in the person's zone until that day is read", () => {
    const base = { reminderAt: "07:00", reminderZone: "Europe/Bucharest", startDate: "2026-12-20", done: [1, 2], days: 5 };
    // 05:00 UTC is 07:00 in Bucharest; day 3 is dated 22 December.
    expect(reminderDue(base, new Date("2026-12-22T05:00:00Z"))).toBe(true);
    expect(reminderDue(base, new Date("2026-12-22T04:59:00Z"))).toBe(false);
    expect(reminderDue({ ...base, done: [1, 2, 3] }, new Date("2026-12-22T10:00:00Z"))).toBe(false);
    expect(reminderDue({ ...base, reminderAt: null }, new Date("2026-12-22T10:00:00Z"))).toBe(false);
  });
});
