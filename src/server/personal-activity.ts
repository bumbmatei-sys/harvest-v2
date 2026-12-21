import "server-only";
import { sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/client";
import { churchFollows, personalNotes, personalPrayers, personalReminders } from "../db/schema";
import { withUser } from "./tenancy";

const activityType = z.enum(["note", "prayer", "reminder", "church"]);
type ActivityType = z.infer<typeof activityType>;
const day = z.iso.date().refine(value => !value.startsWith("0000"));
const query = z.object({
  type: activityType.optional(),
  from: day.optional(),
  to: day.optional(),
  limit: z.union([z.string().regex(/^[1-9]\d{0,2}$/).transform(Number), z.number()])
    .pipe(z.int().min(1).max(100)).default(50),
}).strict().refine(({ from, to }) => !from || !to || from <= to);

// User-written titles can themselves contain private content. Never fetch them for the feed.
const details = {
  note: { title: "Note", href: "/account/notes" },
  prayer: { title: "Prayer", href: "/account/prayer" },
  reminder: { title: "Reminder", href: "/account/calendar" },
  church: { title: "Followed church", href: "/account/churches" },
};

/** One entry per current item, dated by last update or follow time. Bounds are inclusive UTC days. */
export async function listPersonalActivity(db: Database, userId: string, opts: unknown = {}) {
  const { type, from, to, limit } = query.parse(opts);
  return withUser(db, userId, async tx => {
    const { rows } = await tx.execute<{ id: string; type: ActivityType; occurredAt: string }>(sql`
      select id, type, occurred_at as "occurredAt" from (
        select id, 'note' as type, updated_at as occurred_at from ${personalNotes} where user_id = ${userId}
        union all
        select id, 'prayer', updated_at from ${personalPrayers} where user_id = ${userId}
        union all
        select id, 'reminder', updated_at from ${personalReminders} where user_id = ${userId}
        union all
        select tenant_id, 'church', created_at from ${churchFollows} where user_id = ${userId}
      ) as activity
      where true
        ${type ? sql`and type = ${type}` : sql.empty()}
        ${from ? sql`and occurred_at >= ${from}::date::timestamp at time zone 'UTC'` : sql.empty()}
        ${to ? sql`and occurred_at < (${to}::date + 1)::timestamp at time zone 'UTC'` : sql.empty()}
      order by occurred_at desc, type asc, id asc
      limit ${limit}
    `);
    return rows.map(({ id, type, occurredAt }) => ({
      id, type, ...details[type], occurredAt: new Date(occurredAt).toISOString(),
    }));
  });
}
