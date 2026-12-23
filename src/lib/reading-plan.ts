/** Reading plans: what the server, the editor and the reader share. No server code here. */
import { z } from "zod";
import { bookByCode } from "./bible/books";

/** The fixed topics a ministry may give a plan (up to three). Names are in the message catalogue. */
export const PLAN_TOPICS = ["love", "healing", "hope", "anxiety", "anger", "depression", "faith", "prayer", "peace", "forgiveness", "grief", "family", "marriage", "relationships", "purpose", "salvation"] as const;
export type PlanTopic = (typeof PLAN_TOPICS)[number];

/** The draft column's limit, in bytes, with room left for what JSON storage adds. */
export const PLAN_CONTENT_LIMIT = 900_000;

const text = (max: number) => z.string().trim().max(max).refine((value) => value.isWellFormed() && !value.includes("\0"));
const verse = z.number().int().min(1).max(200);
/** A passage is a reference only; the words are read from the imported Bible. */
const passage = z.strictObject({ book: z.string(), chapter: z.number().int().min(1), verse: verse.optional(), endVerse: verse.optional() })
  .refine((ref) => bookByCode(ref.book)?.code === ref.book && ref.chapter <= bookByCode(ref.book)!.chapters &&
    (ref.endVerse === undefined || (ref.verse !== undefined && ref.endVerse >= ref.verse)));
const devotional = z.strictObject({ title: text(120).default(""), text: text(8000).min(1) });
export const planContent = z.strictObject({
  title: text(120).min(1), description: text(1000).default(""),
  cover: z.uuid().nullable().default(null),
  topics: z.array(z.enum(PLAN_TOPICS)).max(3).default([]).refine((topics) => new Set(topics).size === topics.length),
  days: z.array(z.strictObject({ id: z.uuid().optional(), passages: z.array(passage).min(1).max(10), note: text(1000).optional(), devotional: devotional.optional() })).max(366),
}).refine((plan) => new TextEncoder().encode(JSON.stringify(plan)).length <= PLAN_CONTENT_LIMIT, { path: ["days"] });
export type ReadingPlanContent = z.output<typeof planContent>;
export type PlanDay = ReadingPlanContent["days"][number];
export type PlanPassage = PlanDay["passages"][number];

/**
 * A day is read in parts: the devotional (or the older short note), then each passage. A part's key names what it is, not where it stands, so a
 * ministry's edit never moves a reader's finished parts.
 */
export const DEVOTIONAL_PART = "devotional";
export const passagePart = (ref: PlanPassage) => `${ref.book}.${ref.chapter}.${ref.verse ?? ""}-${ref.endVerse ?? ""}`;
export const dayParts = (day: PlanDay) => [...(day.devotional || day.note ? [DEVOTIONAL_PART] : []), ...new Set(day.passages.map(passagePart))];

/** Calendar days as yyyy-mm-dd, counted without time zones. */
export const addDays = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
/** The first day not yet read, or the last day when all are. */
export const nextDay = (done: readonly number[], count: number) => { for (let day = 1; day <= count; day += 1) if (!done.includes(day)) return day; return count; };
/** Behind: a day dated before today is still unread. */
export const isBehind = (done: readonly number[], count: number, startDate: string, today: string) =>
  done.length < count && addDays(startDate, nextDay(done, count) - 1) < today;

/** The date and clock where a reminder was set. */
export function zonedNow(zone: string, now = new Date()) {
  const part = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .formatToParts(now).map(({ type, value }) => [type, value]));
  return { date: `${part.year}-${part.month}-${part.day}`, time: `${part.hour}:${part.minute}` };
}
/** A reminder is due once its time has passed today and there is a day dated today or earlier still to read. */
export function reminderDue(plan: { reminderAt: string | null; reminderZone: string | null; startDate: string; done: readonly number[]; days: number }, now = new Date()) {
  if (!plan.reminderAt || !plan.reminderZone || plan.done.length >= plan.days) return false;
  const { date, time } = zonedNow(plan.reminderZone, now);
  return time >= plan.reminderAt && addDays(plan.startDate, nextDay(plan.done, plan.days) - 1) <= date;
}

/**
 * Every day keeps its own id, which a reader's progress is stored under, so inserting, moving or removing a day never moves what was read. The
 * server sets them: a day sent with the id of one of the plan's days keeps it; a day sent without one keeps the id of an identical day; any other
 * gets a new one.
 */
export function withDayIds(plan: ReadingPlanContent, previous: readonly PlanDay[], newId: () => string): ReadingPlanContent {
  const known = new Set(previous.flatMap((day) => day.id ?? [])), used = new Set<string>();
  const text = ({ passages, note, devotional }: PlanDay) => JSON.stringify([passages.map(passagePart), note ?? null, devotional?.title ?? null, devotional?.text ?? null]);
  const kept = plan.days.map((day) => { if (!day.id || !known.has(day.id) || used.has(day.id)) return undefined; used.add(day.id); return day.id; });
  return { ...plan, days: plan.days.map((day, index) => {
    let id = kept[index];
    if (!id && !day.id) { id = previous.find((old) => old.id && !used.has(old.id) && text(old) === text(day))?.id; if (id) used.add(id); }
    return { ...day, id: id ?? newId() };
  }) };
}
