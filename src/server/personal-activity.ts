import "server-only";
import { sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/client";
import { churchFollows, personalNotes, personalPrayers, personalReminders } from "../db/schema";
import { withUser } from "./tenancy";
import { personalItemHref } from "../lib/personal-home";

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

// User-written titles can themselves contain private content. Never fetch them for the feed; screens name each entry by its type, from the message catalogue.
const hrefs: Record<ActivityType, string> = { note: "/account/notes", prayer: "/account/communities", reminder: "/account/calendar", church: "/account/churches" };

/** A prayer or a reminder opens on its own sheet (a reminder on its day); the other kinds open their list. */
const itemHref = (type: ActivityType, id: string, dueOn: string | null) => type === "prayer" || (type === "reminder" && dueOn) ? personalItemHref(type, id, dueOn) : hrefs[type];

/** One entry per current item, dated by last update or follow time. Bounds are inclusive UTC days. */
export async function listPersonalActivity(db: Database, userId: string, opts: unknown = {}) {
  const { type, from, to, limit } = query.parse(opts);
  return withUser(db, userId, async tx => {
    const { rows } = await tx.execute<{ id: string; type: ActivityType; occurredAt: string; dueOn: string | null }>(sql`
      select id, type, occurred_at as "occurredAt", due_on::text as "dueOn" from (
        select id, 'note' as type, updated_at as occurred_at, null::date as due_on from ${personalNotes} where user_id = ${userId}
        union all
        select id, 'prayer', updated_at, null::date from ${personalPrayers} where user_id = ${userId}
        union all
        select id, 'reminder', updated_at, due_on from ${personalReminders} where user_id = ${userId}
        union all
        select tenant_id, 'church', created_at, null::date from ${churchFollows} where user_id = ${userId}
      ) as activity
      where true
        ${type ? sql`and type = ${type}` : sql.empty()}
        ${from ? sql`and occurred_at >= ${from}::date::timestamp at time zone 'UTC'` : sql.empty()}
        ${to ? sql`and occurred_at < (${to}::date + 1)::timestamp at time zone 'UTC'` : sql.empty()}
      order by occurred_at desc, type asc, id asc
      limit ${limit}
    `);
    return rows.map(({ id, type, occurredAt, dueOn }) => ({
      id, type, href: itemHref(type, id, dueOn), occurredAt: new Date(occurredAt).toISOString(),
    }));
  });
}
