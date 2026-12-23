import "server-only";
import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database, Transaction } from "../db/client";
import { auditLogs, personalReadingPlans as followed, personalSavedPlans as saved, readingPlans as plans } from "../db/schema";
import { message } from "../i18n/messages";
import { addDays, daysBetween, dayParts, nextDay, planContent as content, reminderDue, withDayIds, type PlanDay, type ReadingPlanContent } from "../lib/reading-plan";
import { requireAccount } from "./account-lock";
import { AccessError } from "./permissions";
import { withTenant, withUser } from "./tenancy";

const text = (max: number) => z.string().trim().max(max).refine((value) => value.isWellFormed() && !value.includes("\0"));
export type { ReadingPlanContent };
const version = z.number().int().min(1).max(2_147_483_646);
const missing = () => new AccessError(404, message("Errors.workspaceUnavailable"));
const stale = () => new AccessError(409, message("Errors.thisRecordChangedReloadAndTryAgain"));
const uuid = (value: string) => { const parsed = z.uuid().safeParse(value); if (!parsed.success) throw missing(); return parsed.data.toLowerCase(); };

type Row = typeof plans.$inferSelect;
const view = (row: Row) => ({ id: row.id, status: row.status, version: row.version, reviewReason: row.reviewReason,
  draft: row.draft as ReadingPlanContent, published: row.published as ReadingPlanContent | null });

/** The ministry's change history (who, what, which plan). */
const logged = (tx: Transaction, tenantId: string, actorId: string, action: "create" | "edit" | "submit" | "withdraw" | "delete", targetId: string) =>
  tx.insert(auditLogs).values({ tenantId, actorId, action: `reading_plan.${action}`, targetId });

/** `followers` is how many people would lose their progress if the plan were deleted: 0, a number from five, or null for a few. */
export async function listMinistryReadingPlans(db: Database, userId: string, tenant: string) {
  return withTenant(db, userId, tenant, "catalog:manage", async (tx, scope) => {
    const rows = await tx.select().from(plans).where(eq(plans.tenantId, scope)).orderBy(desc(plans.updatedAt), asc(plans.id));
    const { f } = (await tx.execute<{ f: Record<string, number | null> }>(sql`select public.reading_plan_followers(${scope}::uuid) as f`)).rows[0];
    // Exact from five; `null` says only that there are some.
    return rows.map((row) => ({ ...view(row), followers: row.id in f ? f[row.id] : 0 }));
  });
}
export async function createReadingPlan(db: Database, userId: string, tenant: string, raw: unknown) {
  const draft = withDayIds(content.parse(raw), [], randomUUID);
  return withTenant(db, userId, tenant, "catalog:manage", async (tx, scope) => {
    const { id } = (await tx.execute<{ id: string }>(sql`select gen_random_uuid() as id`)).rows[0];
    await tx.execute(sql`insert into reading_plans (tenant_id, id, draft, created_by) values (${scope}, ${id}, ${JSON.stringify(draft)}::jsonb, ${userId})`);
    await logged(tx, scope, userId, "create", id);
    return view((await tx.select().from(plans).where(and(eq(plans.tenantId, scope), eq(plans.id, id))))[0]);
  });
}
export async function saveReadingPlan(db: Database, userId: string, tenant: string, id: string, raw: unknown) {
  const { version: expected, ...rest } = z.looseObject({ version }).parse(raw), sent = content.parse(rest), target = uuid(id);
  return withTenant(db, userId, tenant, "catalog:manage", async (tx, scope) => {
    const own = and(eq(plans.tenantId, scope), eq(plans.id, target));
    const [before] = await tx.select({ draft: plans.draft, published: plans.published }).from(plans).where(own).for("update");
    if (!before) throw missing();
    const draft = withDayIds(sent, [...(before.draft as ReadingPlanContent).days, ...((before.published as ReadingPlanContent | null)?.days ?? [])], randomUUID);
    const [row] = await tx.update(plans).set({ draft, version: sql`${plans.version} + 1`, updatedAt: sql`now()` }).where(and(own, eq(plans.version, expected))).returning();
    if (row) { await logged(tx, scope, userId, "edit", target); return view(row); }
    throw (await tx.select({ id: plans.id }).from(plans).where(own)).length ? stale() : missing();
  });
}
export async function deleteReadingPlan(db: Database, userId: string, tenant: string, id: string) {
  const target = uuid(id);
  return withTenant(db, userId, tenant, "catalog:manage", async (tx, scope) => {
    const removed = await tx.delete(plans).where(and(eq(plans.tenantId, scope), eq(plans.id, target))).returning({ id: plans.id });
    if (!removed.length) throw missing();
    await logged(tx, scope, userId, "delete", target);
    return { id: target, removed: true };
  });
}
async function transition(db: Database, userId: string, tenant: string, id: string, action: "submit" | "withdraw", expected: number | null) {
  const target = uuid(id);
  return withTenant(db, userId, tenant, "catalog:manage", async (tx, scope) => {
    const { r } = (await tx.execute<{ r: string }>(sql`select public.reading_plan_transition(${scope}::uuid, ${target}::uuid, ${action}, ${expected}) as r`)).rows[0];
    if (r === "not_found") throw missing();
    if (r === "conflict") throw stale();
    await logged(tx, scope, userId, action, target);
    return view((await tx.select().from(plans).where(and(eq(plans.tenantId, scope), eq(plans.id, target))))[0]);
  });
}
export const submitReadingPlan = async (db: Database, userId: string, tenant: string, id: string, raw: unknown) =>
  transition(db, userId, tenant, id, "submit", z.strictObject({ version }).parse(raw).version);
export const withdrawReadingPlan = (db: Database, userId: string, tenant: string, id: string) => transition(db, userId, tenant, id, "withdraw", null);

/** Harvest staff only: each database function re-checks the role; anyone else gets the neutral not found. */
async function asStaff<T>(run: () => Promise<T>) {
  try { return await run(); }
  catch (error) {
    const cause = (error as { cause?: { code?: string; message?: string } }).cause;
    if (cause?.code === "P0001" && cause.message?.includes("not staff")) throw missing();
    throw error;
  }
}
export type QueuedReadingPlan = { id: string; ministry: string; draft: ReadingPlanContent; version: number; submittedAt: string };
export async function readingPlanQueue(db: Database, userId: string) {
  return asStaff(() => withUser(db, userId, async (tx) => (await tx.execute<{ q: QueuedReadingPlan[] }>(sql`select public.platform_reading_plan_queue(50) as q`)).rows[0].q));
}
const page = z.string().regex(/^[1-9][0-9]{0,3}$/).transform(Number).default(1);
const paged = <T>(rows: T[], at: number) => ({ items: rows.slice(0, 50), next: rows.length > 50 ? at + 1 : null });
export async function publishedReadingPlansForStaff(db: Database, userId: string, raw?: string) {
  const at = page.parse(raw);
  return paged(await asStaff(() => withUser(db, userId, async (tx) => (await tx.execute<{ p: { id: string; title: string; ministry: string }[] }>(
    sql`select public.platform_reading_plan_published(${at}) as p`)).rows[0].p)), at);
}
const decision = z.discriminatedUnion("decision", [
  z.strictObject({ decision: z.literal("approve"), version }),
  z.strictObject({ decision: z.literal("reject"), version, reason: text(500).min(1) }),
  // Taking a plan down, and lifting that, do not depend on the version.
  z.strictObject({ decision: z.literal("suspend"), reason: text(500).min(1) }),
  z.strictObject({ decision: z.literal("reinstate") }),
]);
export async function decideReadingPlan(db: Database, userId: string, id: string, raw: unknown) {
  const input = decision.parse(raw), target = uuid(id), reason = "reason" in input ? input.reason : null, seen = "version" in input ? input.version : null;
  const outcome = await asStaff(() => withUser(db, userId, async (tx) => (await tx.execute<{ r: string }>(
    sql`select public.platform_reading_plan_decide(${target}::uuid, ${input.decision}, ${reason}, ${seen}) as r`)).rows[0].r));
  if (outcome === "not_found") throw missing();
  if (outcome === "stale" || outcome === "not_reviewable") throw stale();
  return { status: outcome };
}

/** A card of an approved plan. `cover` is the file's id, to know there is one. */
export type PublishedReadingPlan = { id: string; title: string; description: string; ministry: string; days: number; topics: string[]; books: string[]; cover: string | null; publishedAt: string | null };
/** One approved plan: its days, its ministry's public page (when it has one) and, only from five, how many people read it. */
export type PublishedReadingPlanDetail = Omit<PublishedReadingPlan, "days"> & { days: PlanDay[]; handle: string | null; logo: boolean; readers: number | null };
export async function listPublishedReadingPlans(db: Database, raw?: string) {
  const at = page.parse(raw);
  const { items, next } = paged((await db.execute<{ p: PublishedReadingPlan[] }>(sql`select public.reading_plans_published(null, ${at}) as p`)).rows[0].p, at);
  return { plans: items, next };
}
/** Every approved plan, for the shelves of Find, read page by page (bounded at ten thousand). */
export async function allPublishedReadingPlans(db: Database) {
  const all: PublishedReadingPlan[] = [];
  for (let at: number | null = 1; at && at <= 200;) {
    const { plans: found, next }: Awaited<ReturnType<typeof listPublishedReadingPlans>> = await listPublishedReadingPlans(db, String(at));
    all.push(...found);
    at = next;
  }
  return all;
}
export async function getPublishedReadingPlan(db: Database, id: string) {
  const target = uuid(id);
  const [found] = (await db.execute<{ p: PublishedReadingPlanDetail[] }>(sql`select public.reading_plans_published(${target}::uuid) as p`)).rows[0].p;
  if (!found) throw missing();
  return found;
}

/** The day numbers read, in the edition given: a day it no longer has is not counted. A plan taken down keeps the count. */
const numbers = (doneDays: readonly string[], days: PlanDay[] | null) => days ? days.flatMap((day, index) => day.id && doneDays.includes(day.id) ? [index + 1] : []) : doneDays.map((_, index) => index + 1);
const own = (userId: string, planId: string) => and(eq(followed.userId, userId), eq(followed.planId, planId));
const published = (db: Database, id: string) => getPublishedReadingPlan(db, id).catch((error) => { if (error instanceof AccessError && error.status === 404) return null; throw error; });
const date = z.iso.date();
/** A calendar day as the person's own device names it: never more than a day away from the server's in either direction of the time zones. */
const localDay = date.refine((value) => Math.abs(daysBetween(new Date().toISOString().slice(0, 10), value)) <= 2);

/** Following again changes nothing and answers with what has been read. A start date is today or within a year. */
export async function followReadingPlan(db: Database, userId: string, id: string, startDate?: string) {
  const target = uuid(id);
  const start = date.optional().refine((value) => !value || (daysBetween(new Date().toISOString().slice(0, 10), value) >= -2 && daysBetween(new Date().toISOString().slice(0, 10), value) <= 366)).parse(startDate);
  const row = await withUser(db, userId, async (tx) => {
    await requireAccount(tx, userId);
    const before = await tx.select({ planId: followed.planId }).from(followed).where(own(userId, target));
    const open = (await tx.execute<{ ok: boolean }>(sql`select public.reading_plan_follow(${target}::uuid) as ok`)).rows[0].ok;
    if (open && !before.length && start) await tx.update(followed).set({ startDate: start }).where(own(userId, target));
    return open ? (await tx.select().from(followed).where(own(userId, target)))[0] : undefined;
  });
  if (!row) throw missing();
  return { planId: target, following: true, done: numbers(row.doneDays, (await published(db, target))?.days ?? null) };
}
/** Stopping removes the person's progress, stars and reminder. */
export async function unfollowReadingPlan(db: Database, userId: string, id: string) {
  const target = uuid(id);
  await withUser(db, userId, (tx) => tx.delete(followed).where(own(userId, target)));
  return { planId: target, following: false };
}
type Mine = { planId: string; done: string[]; parts: Record<string, string[]>; startedAt: string; startDate: string | null; finishedAt: string | null; stars: number | null;
  reminderAt: string | null; reminderZone: string | null; title: string | null; description: string | null; ministry: string | null; cover: string | null; days: PlanDay[] | null };
/** The person's plans. A plan that is no longer published stays listed with their progress, marked unavailable. */
export async function listMyReadingPlans(db: Database, userId: string) {
  return withUser(db, userId, async (tx) => {
    const rows = (await tx.execute<{ p: Mine[] }>(sql`select public.my_reading_plans() as p`)).rows[0].p;
    const result = [];
    for (const row of rows) {
      const done = numbers(row.done, row.days);
      let finishedAt = row.finishedAt;
      // Every day the plan has now is read (the ministry removed the rest): it is finished from here on, and stays finished.
      if (!finishedAt && row.days?.length && done.length === row.days.length) {
        finishedAt = new Date().toISOString();
        await tx.update(followed).set({ finishedAt: new Date(finishedAt) }).where(own(userId, row.planId));
      }
      // What a screen shows goes by day number; what is stored goes by the day's id.
      const parts = Object.fromEntries((row.days ?? []).flatMap((day, index) => day.id && row.parts[day.id] ? [[String(index + 1), row.parts[day.id]]] : []));
      result.push({ ...row, finishedAt, done, parts, available: row.days !== null,
        startDate: row.startDate ?? new Date(row.startedAt).toISOString().slice(0, 10), startedAt: new Date(row.startedAt).toISOString() });
    }
    return result;
  });
}
export type MyReadingPlan = Awaited<ReturnType<typeof listMyReadingPlans>>[number];

/** A day is named by its id; a number means the day at that place in the approved edition now. */
const dayRef = z.union([z.number().int().min(1).max(366), z.uuid()]);
const change = z.union([
  z.strictObject({ day: dayRef, done: z.boolean() }),
  z.strictObject({ day: dayRef, part: z.string().min(1).max(40), read: z.boolean() }),
  z.strictObject({ catchUp: localDay }),
  z.strictObject({ stars: z.number().int().min(1).max(5) }),
  z.strictObject({ reminder: z.strictObject({ at: z.string().regex(/^([01][0-9]|2[0-3]):[0-5][0-9]$/),
    zone: z.string().max(64).refine((zone) => { try { new Intl.DateTimeFormat("en", { timeZone: zone }); return true; } catch { return false; } }) }).nullable() }),
]);
/** Every change to a followed plan: a day or one part of it read or unread, catching up, the stars and the reminder. */
export async function updateMyReadingPlan(db: Database, userId: string, id: string, raw: unknown) {
  const input = change.parse(raw), target = uuid(id);
  // Unticking always works, also for a day a newer version dropped or a plan that was taken down.
  const plan = await published(db, target);
  const adds = ("done" in input && input.done) || ("read" in input && input.read);
  if (adds && !plan) throw missing();
  return withUser(db, userId, async (tx) => {
    await requireAccount(tx, userId);
    const [row] = await tx.select().from(followed).where(own(userId, target)).for("update");
    if (!row) throw missing();
    // Days the approved edition no longer has drop out at the next change; with no edition to compare, all are kept.
    let done = plan ? row.doneDays.filter((id) => plan.days.some((day) => day.id === id)) : row.doneDays;
    const set: Partial<typeof followed.$inferInsert> = {};
    if ("day" in input) {
      const current = typeof input.day === "number" ? plan?.days[input.day - 1] : plan?.days.find((day) => day.id === input.day);
      // A plan taken down has no days to name: a number is then the place in the count the person is shown.
      const dayId = current?.id ?? (typeof input.day === "string" ? input.day : plan ? undefined : done[input.day - 1]);
      if (adds && !current?.id) throw new AccessError(400, message("Errors.checkTheSuppliedDetails"));
      if (dayId) {
        const all = current ? dayParts(current) : [], had = done.includes(dayId), parts = { ...row.parts };
        let read = parts[dayId] ?? (had ? all : []);
        if ("done" in input) {
          read = input.done ? all : [];
          done = input.done ? [...new Set([...done, dayId])] : done.filter((value) => value !== dayId);
        } else {
          if (input.read && !all.includes(input.part)) throw new AccessError(400, message("Errors.checkTheSuppliedDetails"));
          read = input.read ? [...new Set([...read, input.part])] : read.filter((value) => value !== input.part);
          // A day is done once every part it has now is read; unticking a part opens it again.
          if (input.read && all.every((part) => read.includes(part))) done = [...new Set([...done, dayId])];
          if (!input.read) done = done.filter((value) => value !== dayId);
        }
        if (read.length) parts[dayId] = read; else delete parts[dayId];
        set.parts = parts;
        set.doneDays = done;
        // Finished stays finished: a day the ministry adds later, read or not, does not take it back.
        if (adds && !row.finishedAt && numbers(done, plan!.days).length === plan!.days.length) set.finishedAt = new Date();
      }
    } else if ("catchUp" in input) {
      if (!plan) throw missing();
      set.startDate = addDays(input.catchUp, 1 - nextDay(numbers(done, plan.days), plan.days.length));
    } else if ("stars" in input) {
      if (!row.finishedAt) throw new AccessError(400, message("Errors.checkTheSuppliedDetails"));
      set.stars = input.stars;
    } else {
      set.reminderAt = input.reminder?.at ?? null;
      set.reminderZone = input.reminder?.zone ?? null;
    }
    await tx.update(followed).set({ ...set, updatedAt: sql`now()` }).where(own(userId, target));
    return { planId: target, done: numbers(done, plan?.days ?? null) };
  });
}
export const setReadingDay = updateMyReadingPlan;

/** Saved for later: only a published plan can be saved; the list leaves out plans since withdrawn. */
export async function saveReadingPlanForLater(db: Database, userId: string, id: string) {
  const target = uuid(id);
  const ok = await withUser(db, userId, async (tx) => {
    await requireAccount(tx, userId);
    return (await tx.execute<{ ok: boolean }>(sql`select public.reading_plan_save(${target}::uuid) as ok`)).rows[0].ok;
  });
  if (!ok) throw missing();
  return { planId: target, saved: true };
}
export async function unsaveReadingPlan(db: Database, userId: string, id: string) {
  const target = uuid(id);
  await withUser(db, userId, (tx) => tx.delete(saved).where(and(eq(saved.userId, userId), eq(saved.planId, target))));
  return { planId: target, saved: false };
}
export async function listSavedReadingPlans(db: Database, userId: string) {
  return withUser(db, userId, async (tx) => (await tx.execute<{ p: PublishedReadingPlan[] }>(sql`select public.my_saved_plans() as p`)).rows[0].p);
}

/** The plans whose reminder is due now: the in-app bell's rows (no message is sent anywhere). Reads no plan texts. */
export async function duePlanReminders(db: Database, userId: string, now = new Date()) {
  const rows = await withUser(db, userId, async (tx) => (await tx.execute<{ p: { planId: string; title: string; reminderAt: string; reminderZone: string; startDate: string; days: number; done: number[] }[] }>(
    sql`select public.my_reading_reminders() as p`)).rows[0].p);
  return rows.filter((plan) => reminderDue(plan, now)).map((plan) => ({ planId: plan.planId, title: plan.title }));
}
