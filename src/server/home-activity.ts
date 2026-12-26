import { sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/client";
import { uuidInput } from "../lib/contact-input";
import { dayKey } from "../lib/event-view";
import type { Permission } from "../lib/permissions";
import { communitiesEnabled } from "./communities-mode";
import { docsEnabled } from "./docs-access";
import { blogEnabled } from "./blog-mode";
import { fundraisingEnabled } from "./fundraising";
import { mayRead } from "./home-overview";
import { newsletterEnabled } from "./newsletter";
import { withTenant } from "./tenancy";

/**
 * Ministry activity (Harvest Mobile M3b, the Home › Overview › Activity page): a read-only feed built from records that already exist. Nothing
 * is written and no event table is kept; each kind is read in the member's own tenant transaction (row security) and only when the member may
 * open that module's own page, with the module switched on, exactly as the Home blocks are gated.
 */
export type ActivityKind = "member_joined" | "newsletter_sent" | "gift_recorded" | "doc_updated" | "article_updated" | "task_completed";
export const activityKinds: readonly ActivityKind[] = ["member_joined", "newsletter_sent", "gift_recorded", "doc_updated", "article_updated", "task_completed"];
export type ActivitySwitches = { communities: boolean; newsletter: boolean; giving: boolean; docs: boolean; blog: boolean };
/**
 * Which kinds this member's feed holds. Member names are shown only to those who manage communities (the roster's own rule); readers see that
 * someone joined.
 */
export function activityAccess(may: (permission: Permission) => boolean, on: ActivitySwitches) {
  const kinds: Record<ActivityKind, boolean> = {
    member_joined: on.communities && may("communities:read"),
    newsletter_sent: on.newsletter && may("newsletter:campaigns"),
    // Gifts are read where the Home giving figure reads them: the fundraising module on and the right to record gifts.
    gift_recorded: on.giving && may("giving:record"),
    doc_updated: on.docs && may("docs:read"),
    article_updated: on.blog && may("blog:manage"),
    task_completed: may("tasks:read"),
  };
  return { kinds, memberNames: kinds.member_joined && may("communities:manage") };
}

/**
 * One row. `subject` is the record's own title (the community for a new member, the fund for a gift); `person` is the new member's display name
 * when the reader may see it; `amount` only on gifts.
 */
export type ActivityRow = { key: string; kind: ActivityKind; at: string; subject: string; person: string | null; amount: { cents: string; currency: string } | null; href: string };
/** `today` and `yesterday` are day keys (YYYY-MM-DD) in the ministry's time zone, for the rows' day labels. */
export type ActivityPage = { timeZone: string; today: string; yesterday: string; rows: ActivityRow[]; next: string | null };
export const activityPageSize = 30;

const cursorShape = z.tuple([z.iso.datetime(), z.string().regex(/^[a-z_]+:[0-9a-f-]{36}(:[A-Za-z0-9_-]{1,80})?$/)]);
export const encodeCursor = (at: string, key: string) => Buffer.from(JSON.stringify([at, key])).toString("base64url");
/** A cursor from `next`; anything else is refused as invalid input (400 at the route). */
export function decodeCursor(cursor: string) {
  let raw: unknown;
  try { raw = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")); } catch { raw = null; }
  return cursorShape.parse(raw);
}

type Raw = { kind: ActivityKind; id: string; ref: string; at: string; subject: string | null; person: string | null; cents: string | null; currency: string | null };
// Microsecond timestamps as text, so a cursor compares exactly with the database value.
const stamp = (column: SQL) => sql`to_char(${column} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;

export async function ministryActivity(db: Database, actor: string, workspace: string, options: { cursor?: string | null; limit?: number; now?: Date } = {}): Promise<ActivityPage> {
  const tenantId = uuidInput.parse(workspace), limit = Math.min(Math.max(options.limit ?? activityPageSize, 1), 50);
  const after = options.cursor ? decodeCursor(options.cursor) : null;
  const switches: ActivitySwitches = { communities: communitiesEnabled(), newsletter: newsletterEnabled(), giving: fundraisingEnabled(), docs: docsEnabled(), blog: blogEnabled() };
  return withTenant(db, actor, tenantId, "workspace:read", async (tx, tenant, _role, access) => {
    const { kinds, memberNames } = activityAccess((permission) => mayRead(tenant, access, permission), switches);
    const [{ tz }] = (await tx.execute<{ tz: string }>(sql`select time_zone as tz from public.workspaces where tenant_id=${tenant}::uuid`)).rows;
    const now = options.now ?? new Date(), days = { timeZone: tz, today: dayKey(now.toISOString(), tz), yesterday: dayKey(new Date(now.getTime() - 86_400_000).toISOString(), tz) };
    const branches: SQL[] = [];
    if (kinds.member_joined) branches.push(sql`
      select 'member_joined' as kind, m.community_id::text || ':' || md5(m.user_id) as id, m.community_id::text as ref, m.joined_at as at, c.name as subject,
        ${memberNames ? sql`nullif(btrim(u.name), '')` : sql`null::text`} as person, null::text as cents, null::text as currency
      from public.community_memberships m
        join public.communities c on c.tenant_id = m.tenant_id and c.id = m.community_id
        join public.users u on u.id = m.user_id
      where m.tenant_id = ${tenant}::uuid and m.status = 'active' and m.role <> 'owner' and m.joined_at is not null and c.status <> 'archived' and c.archived_at is null`);
    if (kinds.newsletter_sent) branches.push(sql`
      select 'newsletter_sent', id::text, id::text, frozen_at, name, null, null, null from public.newsletter_campaigns
      where tenant_id = ${tenant}::uuid and state in ('sent', 'partial') and frozen_at is not null`);
    if (kinds.gift_recorded) branches.push(sql`
      select 'gift_recorded', l.id::text, l.fundraising_id::text, l.confirmed_at, f.title, null, l.amount_cents::text, l.currency
      from public.giving_ledger_entries l join public.fundraising_campaigns f on f.tenant_id = l.tenant_id and f.id = l.fundraising_id
      where l.tenant_id = ${tenant}::uuid and l.kind = 'gift' and not exists (select 1 from public.giving_ledger_entries r
        where r.tenant_id = l.tenant_id and r.kind = 'reversal' and r.correction_of = l.id)`);
    // Row security returns only documents this member may read (private, shared and ministry visibility), as on the Docs page.
    if (kinds.doc_updated) branches.push(sql`
      select 'doc_updated', id::text, id::text, updated_at, title, null, null, null from public.docs
      where tenant_id = ${tenant}::uuid and deleted_at is null and archived_at is null`);
    if (kinds.article_updated) branches.push(sql`
      select 'article_updated', id::text, id::text, updated_at, title, null, null, null from public.blog_posts where tenant_id = ${tenant}::uuid`);
    if (kinds.task_completed) branches.push(sql`
      select 'task_completed', id::text, id::text, completed_at, title, null, null, null from public.crm_tasks
      where tenant_id = ${tenant}::uuid and status = 'done' and completed_at is not null and archived_at is null`);
    if (branches.length === 0) return { ...days, rows: [], next: null };
    const { rows } = await tx.execute<Raw & { key: string }>(sql`
      select kind, id, ref, ${stamp(sql`at`)} as at, subject, person, cents, currency, kind || ':' || id as key
      from (${sql.join(branches, sql` union all `)}) feed (kind, id, ref, at, subject, person, cents, currency)
      ${after ? sql`where (at, kind || ':' || id) < (${after[0]}::timestamptz, ${after[1]})` : sql``}
      order by feed.at desc, key desc limit ${limit + 1}`);
    const root = `/workspaces/${tenant}`;
    const href = (row: Raw) => ({
      member_joined: `${root}/communities/${row.ref}/edit`, newsletter_sent: `${root}/newsletter/campaigns/${row.ref}`, gift_recorded: `${root}/giving/fundraising/${row.ref}`,
      doc_updated: `${root}/docs/${row.ref}`, article_updated: `${root}/blog/${row.ref}`, task_completed: `${root}/crm/tasks?status=all`,
    })[row.kind];
    const page = rows.slice(0, limit);
    const last = page.at(-1);
    return {
      ...days,
      rows: page.map((row) => ({ key: row.key, kind: row.kind, at: row.at, subject: row.subject ?? "", person: row.person,
        amount: row.cents && row.currency ? { cents: row.cents, currency: row.currency } : null, href: href(row) })),
      next: rows.length > limit && last ? encodeCursor(last.at, last.key) : null,
    };
  });
}
