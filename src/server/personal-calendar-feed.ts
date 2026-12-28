import "server-only";
import { z } from "zod";
import type { Database } from "../db/client";
import { listPrayedBetween } from "./personal-prayers";
import { listReminders } from "./personal-reminders";

const day = z.iso.date().refine((value) => !value.startsWith("0000-"), "Year must be at least 0001");
const dayMs = 86_400_000;
const feedInput = z.object({
  from: day,
  to: day,
  limit: z.number().int().min(1).max(200).default(200),
}).strict()
  .refine(({ from, to }) => from <= to, { path: ["to"], message: "End date must be on or after start date" })
  .refine(({ from, to }) => Date.parse(to) - Date.parse(from) <= 100 * dayMs,
    { path: ["to"], message: "Date range must be at most 100 days" });

export type PersonalCalendarFeedItem = {
  id: string;
  kind: "prayer" | "reminder";
  date: string;
  time: string | null;
  title: string;
  href: string;
};

/** Lists the verified user's own calendar items. Both readers use withUser and explicit owner filters. */
export async function listPersonalCalendarFeed(db: Database, userId: string, input: unknown): Promise<PersonalCalendarFeedItem[]> {
  const { from, to, limit } = feedInput.parse(input);
  const [reminders, prayers] = await Promise.all([
    listReminders(db, userId, { from, to }),
    listPrayedBetween(db, userId, { from, to }),
  ]);
  const items: PersonalCalendarFeedItem[] = [
    ...reminders.map(({ id, title, dueOn, dueTime }) => ({
      id, kind: "reminder" as const, date: dueOn, time: dueTime, title, href: "/account/calendar",
    })),
    ...prayers.map(({ id, title, day }) => ({
      id, kind: "prayer" as const, date: day, time: null, title, href: "/account/communities",
    })),
  ];

  return items.sort((a, b) => a.date.localeCompare(b.date)
    || (a.time ?? "24:00").localeCompare(b.time ?? "24:00")
    || a.kind.localeCompare(b.kind)
    || a.id.localeCompare(b.id)).slice(0, limit);
}
