import "server-only";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database, Transaction } from "../db/client";
import { auditLogs, personalReadingPlans as followed, readingPlans as plans } from "../db/schema";
import { message } from "../i18n/messages";
import { bookByCode } from "../lib/bible/books";
import { AccessError } from "./permissions";
import { withTenant, withUser } from "./tenancy";

const text = (max: number) => z.string().trim().max(max).refine((value) => value.isWellFormed() && !value.includes("\0"));
const verse = z.number().int().min(1).max(200);
/** A passage is a reference only; the words are read from the imported Bible. */
const passage = z.strictObject({ book: z.string(), chapter: z.number().int().min(1), verse: verse.optional(), endVerse: verse.optional() })
  .refine((ref) => bookByCode(ref.book)?.code === ref.book && ref.chapter <= bookByCode(ref.book)!.chapters &&
    (ref.endVerse === undefined || (ref.verse !== undefined && ref.endVerse >= ref.verse)));
const content = z.strictObject({
  title: text(120).min(1), description: text(1000).default(""),
  days: z.array(z.strictObject({ passages: z.array(passage).min(1).max(10), note: text(1000).optional() })).max(366),
});
export type ReadingPlanContent = z.output<typeof content>;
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

/** `followers` is how many people would lose their progress if the plan were deleted. */
export async function listMinistryReadingPlans(db: Database, userId: string, tenant: string) {
  return withTenant(db, userId, tenant, "catalog:manage", async (tx, scope) => {
    const rows = await tx.select().from(plans).where(eq(plans.tenantId, scope)).orderBy(desc(plans.updatedAt), asc(plans.id));
    const { f } = (await tx.execute<{ f: Record<string, number> }>(sql`select public.reading_plan_followers(${scope}::uuid) as f`)).rows[0];
    return rows.map((row) => ({ ...view(row), followers: f[row.id] ?? 0 }));
  });
}
export async function createReadingPlan(db: Database, userId: string, tenant: string, raw: unknown) {
  const draft = content.parse(raw);
  return withTenant(db, userId, tenant, "catalog:manage", async (tx, scope) => {
    const { id } = (await tx.execute<{ id: string }>(sql`select gen_random_uuid() as id`)).rows[0];
    await tx.execute(sql`insert into reading_plans (tenant_id, id, draft, created_by) values (${scope}, ${id}, ${JSON.stringify(draft)}::jsonb, ${userId})`);
    await logged(tx, scope, userId, "create", id);
    return view((await tx.select().from(plans).where(and(eq(plans.tenantId, scope), eq(plans.id, id))))[0]);
  });
}
export async function saveReadingPlan(db: Database, userId: string, tenant: string, id: string, raw: unknown) {
  const { version: expected, ...draft } = content.extend({ version }).parse(raw), target = uuid(id);
  return withTenant(db, userId, tenant, "catalog:manage", async (tx, scope) => {
    const own = and(eq(plans.tenantId, scope), eq(plans.id, target));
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

export type PublishedReadingPlan = { id: string; title: string; description: string; ministry: string; days: number };
export async function listPublishedReadingPlans(db: Database, raw?: string) {
  const at = page.parse(raw);
  const { items, next } = paged((await db.execute<{ p: PublishedReadingPlan[] }>(sql`select public.reading_plans_published(null, ${at}) as p`)).rows[0].p, at);
  return { plans: items, next };
}
export async function getPublishedReadingPlan(db: Database, id: string) {
  const target = uuid(id);
  const [found] = (await db.execute<{ p: (Omit<PublishedReadingPlan, "days"> & { days: ReadingPlanContent["days"] })[] }>(
    sql`select public.reading_plans_published(${target}::uuid) as p`)).rows[0].p;
  if (!found) throw missing();
  return found;
}

/** Days a newer, shorter edition no longer has are not counted. A plan taken down keeps them all. */
const counted = (done: number[], days: unknown[] | null) => [...done].sort((a, b) => a - b).filter((day) => !days || day <= days.length);
const own = (userId: string, planId: string) => and(eq(followed.userId, userId), eq(followed.planId, planId));
const published = (db: Database, id: string) => getPublishedReadingPlan(db, id).catch((error) => { if (error instanceof AccessError && error.status === 404) return null; throw error; });

/** Following again changes nothing and answers with what has been read. */
export async function followReadingPlan(db: Database, userId: string, id: string) {
  const target = uuid(id);
  const row = await withUser(db, userId, async (tx) => {
    const open = (await tx.execute<{ ok: boolean }>(sql`select public.reading_plan_follow(${target}::uuid) as ok`)).rows[0].ok;
    return open ? (await tx.select().from(followed).where(own(userId, target)))[0] : undefined;
  });
  if (!row) throw missing();
  return { planId: target, following: true, done: counted(row.done, (await published(db, target))?.days ?? null) };
}
export async function unfollowReadingPlan(db: Database, userId: string, id: string) {
  const target = uuid(id);
  await withUser(db, userId, (tx) => tx.delete(followed).where(own(userId, target)));
  return { planId: target, following: false };
}
type Mine = { planId: string; done: number[]; startedAt: string; title: string | null; description: string | null; ministry: string | null; days: ReadingPlanContent["days"] | null };
/** The person's plans. A plan that is no longer published stays listed with their progress, marked unavailable. */
export async function listMyReadingPlans(db: Database, userId: string) {
  const rows = await withUser(db, userId, async (tx) => (await tx.execute<{ p: Mine[] }>(sql`select public.my_reading_plans() as p`)).rows[0].p);
  return rows.map((row) => ({ ...row, available: row.days !== null, done: counted(row.done, row.days), startedAt: new Date(row.startedAt).toISOString() }));
}
export async function setReadingDay(db: Database, userId: string, id: string, raw: unknown) {
  const { day, done } = z.strictObject({ day: z.number().int().min(1).max(366), done: z.boolean() }).parse(raw), target = uuid(id);
  // Unticking always works, also for a day a newer version dropped or a plan that was taken down.
  const plan = await published(db, target);
  if (done && !plan) throw missing();
  return withUser(db, userId, async (tx) => {
    const [row] = await tx.select().from(followed).where(own(userId, target)).for("update");
    if (!row) throw missing();
    if (done && day > plan!.days.length) throw new AccessError(400, message("Errors.checkTheSuppliedDetails"));
    const days = done ? [...new Set([...row.done, day])] : row.done.filter((value) => value !== day);
    await tx.update(followed).set({ done: days.sort((a, b) => a - b), updatedAt: sql`now()` }).where(own(userId, target));
    return { planId: target, done: counted(days, plan?.days ?? null) };
  });
}
