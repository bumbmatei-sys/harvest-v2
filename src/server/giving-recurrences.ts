import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { message } from "../i18n/messages";
import type { Database, Transaction } from "../db/client";
import { givingRecurrences, givingRecurrenceSkips, givingReminders, users } from "../db/schema";
import { centsInput, fundraisingCurrencies } from "../lib/fundraising";
import { uuidInput } from "../lib/contact-input";
import { loadLiveContact } from "./contacts";
import { giftAttribution, giftContact, giftWasReversed, requireGivingContactAccess, supporterName } from "./giving-history";
import { AccessError } from "./permissions";
import { withTenant } from "./tenancy";

const date = z.iso.date().refine((value) => value >= "1900-01-01");
const recurrenceInput = z.object({
  contactId: z.uuid().nullish().transform((value) => value ?? null),
  supporterName: z.string().trim().min(1).max(120).nullish().transform((value) => value ?? null),
  amountCents: centsInput,
  currency: z.enum(fundraisingCurrencies),
  frequency: z.enum(["weekly", "monthly", "quarterly", "yearly"]),
  startsOn: date,
  endsOn: date.nullish().transform((value) => value ?? null),
}).strict().refine((value) => Boolean(value.contactId) !== Boolean(value.supporterName))
  .refine((value) => !value.endsOn || value.endsOn >= value.startsOn, { path: ["endsOn"] });

export function createGivingRecurrence(db: Database, user: string, workspace: string, data: unknown) {
  const input = recurrenceInput.parse(data);
  return withTenant(db, user, uuidInput.parse(workspace), "giving:record", async (tx, tenantId, _role, access) => {
    if (input.contactId) {
      requireGivingContactAccess(access);
      await loadLiveContact(tx, tenantId, input.contactId, "share");
    }
    const [row] = await tx.insert(givingRecurrences).values({ ...input, tenantId, amountCents: BigInt(input.amountCents) })
      .returning({ id: givingRecurrences.id });
    return row;
  });
}

export function changeGivingRecurrenceEnd(db: Database, user: string, workspace: string, recurrenceId: string, data: unknown) {
  const id = uuidInput.parse(recurrenceId), { endsOn } = z.object({ endsOn: date.nullable() }).strict().parse(data);
  return withTenant(db, user, uuidInput.parse(workspace), "giving:record", async (tx, tenantId) => {
    const where = and(eq(givingRecurrences.tenantId, tenantId), eq(givingRecurrences.id, id));
    const [recurrence] = await tx.select({ startsOn: givingRecurrences.startsOn }).from(givingRecurrences).where(where).for("update");
    if (!recurrence) throw new AccessError(404, message("Errors.theRelatedRecordIsNotAvailable"));
    if (endsOn && endsOn < recurrence.startsOn) throw new AccessError(400, message("Errors.checkTheSuppliedDetails"), { reason: "end_before_start" });
    await tx.update(givingRecurrences).set({ endsOn }).where(where);
    return { id, endsOn };
  });
}

const termsInput = z.object({ amountCents: centsInput.optional(), frequency: z.enum(["weekly", "monthly", "quarterly", "yearly"]).optional() })
  .strict().refine((value) => value.amountCents !== undefined || value.frequency !== undefined);

/**
 * Change a schedule's amount or frequency. One that has not started is corrected in place. A started one keeps its history: it ends the day before its next
 * due date and a new schedule with the new terms starts on that date, in one transaction.
 */
export function changeGivingRecurrenceTerms(db: Database, user: string, workspace: string, recurrenceId: string, data: unknown, now = new Date()) {
  const id = uuidInput.parse(recurrenceId), input = termsInput.parse(data);
  return withTenant(db, user, uuidInput.parse(workspace), "giving:record", async (tx, tenantId) => {
    const where = and(eq(givingRecurrences.tenantId, tenantId), eq(givingRecurrences.id, id));
    const [current] = await tx.select().from(givingRecurrences).where(where).for("update");
    if (!current) throw new AccessError(404, message("Errors.theRelatedRecordIsNotAvailable"));
    const amountCents = input.amountCents === undefined ? current.amountCents : BigInt(input.amountCents), frequency = input.frequency ?? current.frequency;
    if (amountCents === current.amountCents && frequency === current.frequency) return { id };
    const today = iso(now);
    if (current.startsOn > today) {
      await tx.update(givingRecurrences).set({ amountCents, frequency }).where(where);
      return { id };
    }
    let next = current.startsOn;
    for (let i = 1; next <= today; i++) next = dueDate(current, i);
    if (current.endsOn && next > current.endsOn) throw new AccessError(409, message("Errors.thisRecordChangedReloadAndTryAgain"));
    await tx.update(givingRecurrences).set({ endsOn: addDays(next, -1) }).where(where);
    const [row] = await tx.insert(givingRecurrences).values({ tenantId, contactId: current.contactId, supporterName: current.supporterName, amountCents,
      currency: current.currency, frequency, startsOn: next, endsOn: current.endsOn }).returning({ id: givingRecurrences.id });
    return row;
  });
}

/** Leave one past due date unrecorded on purpose. It stays in the history with who skipped it. */
export function skipGivingOccurrence(db: Database, user: string, workspace: string, recurrenceId: string, data: unknown, now = new Date()) {
  const id = uuidInput.parse(recurrenceId), { dueOn } = z.object({ dueOn: date }).strict().parse(data);
  return withTenant(db, user, uuidInput.parse(workspace), "giving:record", async (tx, tenantId) => {
    const { occurrences } = await givingSchedule(tx, tenantId, iso(now));
    const due = occurrences.find((row) => row.recurrenceId === id && row.dueOn === dueOn);
    if (!due) throw new AccessError(404, message("Errors.theRelatedRecordIsNotAvailable"));
    if (due.status === "settled") throw new AccessError(409, message("Errors.thisRecordChangedReloadAndTryAgain"));
    await tx.insert(givingRecurrenceSkips).values({ tenantId, recurrenceId: id, dueOn, skippedBy: user }).onConflictDoNothing();
    return { id, dueOn };
  });
}

const DAY = 86_400_000;
const GRACE_DAYS = 7;
const iso = (value: number | Date) => new Date(value).toISOString().slice(0, 10);
const addDays = (value: string, days: number) => iso(Date.parse(value) + days * DAY);
type Recurrence = typeof givingRecurrences.$inferSelect;

// Use the original day of the month, clamping each occurrence independently (Jan 31 → Feb 28 → Mar 31).
function dueDate(recurrence: Recurrence, occurrence: number) {
  if (recurrence.frequency === "weekly") return addDays(recurrence.startsOn, occurrence * 7);
  const months = { monthly: 1, quarterly: 3, yearly: 12 }[recurrence.frequency];
  const start = new Date(recurrence.startsOn);
  const year = start.getUTCFullYear(), targetMonth = start.getUTCMonth() + months * occurrence;
  const lastDay = new Date(Date.UTC(year, targetMonth + 1, 0)).getUTCDate();
  return iso(Date.UTC(year, targetMonth, Math.min(start.getUTCDate(), lastDay)));
}

type Due = { recurrenceId: string; dueOn: string; graceThrough: string; status: "due" | "expected" | "settled" | "skipped"; giftId: string | null; skippedBy?: string | null; skippedAt?: string };
type MatchingGift = { id: string; contactId: string | null; supporterName: string | null; amountCents: string; currency: string; date: string };

function matchKey(row: Pick<MatchingGift, "contactId" | "supporterName" | "currency"> & { amountCents: bigint | string }) {
  const donor = row.contactId ? ["contact", row.contactId] : ["name", row.supporterName?.normalize("NFC").trim().toLowerCase()];
  return JSON.stringify([...donor, row.currency, row.amountCents.toString()]);
}

export async function givingSchedule(tx: Transaction, tenant: string, through: string) {
  const schedules = await tx.select().from(givingRecurrences)
    .where(and(eq(givingRecurrences.tenantId, tenant), sql`(${givingRecurrences.contactId} is null or exists (
      select 1 from public.contacts c where (c.tenant_id, c.id) = (${givingRecurrences.tenantId}, ${givingRecurrences.contactId}) and c.erased_at is null
    ))`)).orderBy(asc(givingRecurrences.startsOn), asc(givingRecurrences.id));
  const first = schedules[0]?.startsOn;
  const skips = new Map((await tx.select({ recurrenceId: givingRecurrenceSkips.recurrenceId, dueOn: givingRecurrenceSkips.dueOn, at: givingRecurrenceSkips.skippedAt, by: users.name })
    .from(givingRecurrenceSkips).leftJoin(users, eq(users.id, givingRecurrenceSkips.skippedBy)).where(eq(givingRecurrenceSkips.tenantId, tenant)))
    .map((row) => [`${row.recurrenceId}:${row.dueOn}`, row]));
  const pending: Array<{ key: string; recurrenceId: string; dueOn: string; graceThrough: string }> = [];
  for (const schedule of schedules) {
    for (let i = 0; ; i++) {
      const dueOn = dueDate(schedule, i);
      if (dueOn > through || (schedule.endsOn && dueOn > schedule.endsOn)) break;
      pending.push({ key: matchKey(schedule), recurrenceId: schedule.id, dueOn, graceThrough: addDays(dueOn, GRACE_DAYS) });
    }
  }
  if (!first || !pending.length) return { schedules, occurrences: [] as Due[] };
  const { rows } = await tx.execute<MatchingGift>(sql`
    select g.id, ${giftContact} as "contactId", ${supporterName} as "supporterName",
      g.amount_cents::text as "amountCents", g.currency, g.gift_date::text as date
    from public.giving_ledger_entries g
    ${giftAttribution}
    where g.tenant_id = ${tenant} and g.kind = 'gift' and g.gift_date between ${first}::date and ${through}::date
      and (${giftContact} is not null or ${supporterName} is not null) and not ${giftWasReversed}
    order by g.gift_date, g.id
  `);
  const gifts = new Map<string, { rows: MatchingGift[]; next: number }>();
  for (const row of rows) {
    const key = matchKey(row), group = gifts.get(key) ?? { rows: [], next: 0 };
    group.rows.push(row);
    gifts.set(key, group);
  }
  pending.sort((a, b) => a.dueOn.localeCompare(b.dueOn) || a.recurrenceId.localeCompare(b.recurrenceId));
  const occurrences = pending.map(({ key, ...due }): Due => {
    // A skipped date takes no gift: the next gift settles the next date.
    const skip = skips.get(`${due.recurrenceId}:${due.dueOn}`);
    if (skip) return { ...due, status: "skipped", giftId: null, skippedBy: skip.by, skippedAt: skip.at.toISOString() };
    const group = gifts.get(key);
    if (group) {
      while (group.next < group.rows.length && group.rows[group.next].date < due.dueOn) group.next++;
      const next = group.rows[group.next];
      if (next && next.date <= due.graceThrough) {
        group.next++;
        return { ...due, status: "settled", giftId: next.id };
      }
    }
    return { ...due, status: through > due.graceThrough ? "expected" : "due", giftId: null };
  });
  return { schedules, occurrences };
}

export function listGivingRecurrences(db: Database, user: string, workspace: string, now = new Date()) {
  return withTenant(db, user, uuidInput.parse(workspace), "giving:read_donors", async (tx, tenant, _role, access) => {
    requireGivingContactAccess(access);
    const { schedules, occurrences } = await givingSchedule(tx, tenant, iso(now));
    return { schedules: schedules.map(({ tenantId, amountCents, ...row }) => {
      void tenantId;
      return { ...row, amountCents: amountCents.toString() };
    }), occurrences };
  });
}

const reminderKey = (row: { recurrenceId: string; dueOn: string }) => `${row.recurrenceId}:${row.dueOn}`;
function ownReminders(tenant: string, user: string) {
  return and(eq(givingReminders.tenantId, tenant), eq(givingReminders.recipientUserId, user));
}

/** Generate before reading the bell. Settled occurrences are hidden, while the key preserves the one-notice guarantee after a correction. */
export async function visibleGivingReminders(tx: Transaction, tenant: string, user: string, now: Date) {
  const { occurrences } = await givingSchedule(tx, tenant, iso(now));
  const expected = new Map(occurrences.filter((due) => due.status === "expected").map((due) => [reminderKey(due), due]));
  if (!expected.size) return [];
  const previous = await tx.select().from(givingReminders).where(ownReminders(tenant, user));
  const seen = new Set(previous.map(reminderKey));
  const missing = [...expected].filter(([key]) => !seen.has(key)).slice(0, 200);
  if (!missing.length) return previous.filter((notice) => expected.has(reminderKey(notice)));
  await tx.insert(givingReminders).values(missing.map(([, { recurrenceId, dueOn }]) => ({ tenantId: tenant, recipientUserId: user, recurrenceId, dueOn })))
    .onConflictDoNothing();
  const current = await tx.select().from(givingReminders).where(ownReminders(tenant, user));
  return current.filter((notice) => expected.has(reminderKey(notice)));
}

export async function markGivingRemindersRead(tx: Transaction, tenant: string, user: string, ids: "all" | string[]) {
  if (ids !== "all" && !ids.length) return 0;
  const rows = await tx.update(givingReminders).set({ readAt: new Date() })
    .where(and(ownReminders(tenant, user), isNull(givingReminders.readAt), ids === "all" ? undefined : inArray(givingReminders.id, ids)))
    .returning({ id: givingReminders.id });
  return rows.length;
}
