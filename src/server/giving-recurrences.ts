import { zonedIsoDate } from "../lib/time-zone";
import { ministryTimeZone } from "./ministry-time-zone";
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { once } from "./once";
import { z } from "zod";
import { message } from "../i18n/messages";
import type { Database, Transaction } from "../db/client";
import { givingRecurrences, givingReminders } from "../db/schema";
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

export function createGivingRecurrence(db: Database, user: string, workspace: string, data: unknown, key?: unknown) {
  const input = recurrenceInput.parse(data);
  return withTenant(db, user, uuidInput.parse(workspace), "giving:record", async (tx, tenantId, _role, access) => {
    if (input.contactId) {
      requireGivingContactAccess(access);
      await loadLiveContact(tx, tenantId, input.contactId, "share");
    }
    return once(tx, { tenantId, userId: user, kind: "giving.recurrence", key, input }, async () => (await tx.insert(givingRecurrences)
      .values({ ...input, tenantId, amountCents: BigInt(input.amountCents) }).returning({ id: givingRecurrences.id }))[0]!);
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

type Due = { recurrenceId: string; dueOn: string; graceThrough: string; status: "due" | "expected" | "settled"; giftId: string | null };
type MatchingGift = { id: string; contactId: string | null; supporterName: string | null; amountCents: string; currency: string; date: string };

function matchKey(row: Pick<MatchingGift, "contactId" | "supporterName" | "currency"> & { amountCents: bigint | string }) {
  const donor = row.contactId ? ["contact", row.contactId] : ["name", row.supporterName?.normalize("NFC").trim().toLowerCase()];
  return JSON.stringify([...donor, row.currency, row.amountCents.toString()]);
}

export const MAX_SCHEDULE_STEPS = 1200;

export async function givingSchedule(tx: Transaction, tenant: string, through: string) {
  const schedules = await tx.select().from(givingRecurrences)
    .where(and(eq(givingRecurrences.tenantId, tenant), sql`(${givingRecurrences.contactId} is null or exists (
      select 1 from public.contacts c where (c.tenant_id, c.id) = (${givingRecurrences.tenantId}, ${givingRecurrences.contactId}) and c.erased_at is null
    ))`)).orderBy(asc(givingRecurrences.startsOn), asc(givingRecurrences.id));
  const first = schedules[0]?.startsOn;
  const pending: Array<{ key: string; recurrenceId: string; dueOn: string; graceThrough: string }> = [];
  for (const schedule of schedules) {
    for (let i = 0; i < MAX_SCHEDULE_STEPS; i++) {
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
    // Due by the ministry's day, not UTC's.
    const { schedules, occurrences } = await givingSchedule(tx, tenant, zonedIsoDate(now, await ministryTimeZone(tx, tenant)));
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
  const { occurrences } = await givingSchedule(tx, tenant, zonedIsoDate(now, await ministryTimeZone(tx, tenant)));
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
