import { sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { message } from "../i18n/messages";
import type { Database, Transaction } from "../db/client";
import { newsletterLateMs } from "../lib/newsletter-late";
import { contentSources, contentStatuses, type ContentItem, type ContentPage, type ContentSource, type ContentState } from "../lib/content-list";
import { blogEnabled } from "./blog-mode";
import { newsletterEnabled } from "./newsletter";
import { AccessError, type Permission } from "./permissions";
import { socialPublishGateOpen } from "./social-publish-gate";
import { withTenant } from "./tenancy";

/**
 * Publish's one list: social posts and drafts, newsletter campaigns and articles, newest first. Each source is read under its own permission and feature
 * gate, narrowed by status and search on the server, and paged with its own (date, id) position; the positions travel together in one cursor. A source the
 * person may not read is left out; one that fails to load is named so the screen can say so. Read only.
 */
const position = z.tuple([z.iso.datetime(), z.uuid()]);
const cursorSchema = z.object({ post: position.optional(), email: position.optional(), article: position.optional(), done: z.array(z.enum(contentSources)).max(3) }).strict();
type Cursor = z.infer<typeof cursorSchema>;
const query = z.object({ status: z.enum(contentStatuses).default("all"), q: z.string().trim().max(100).default(""), cursor: z.string().max(600).nullish() }).strict();
export const contentPageSize = 20;

const encode = (cursor: Cursor) => Buffer.from(JSON.stringify(cursor)).toString("base64url");
function decode(value: string): Cursor {
  try { return cursorSchema.parse(JSON.parse(Buffer.from(value, "base64url").toString("utf8"))); } catch { throw new AccessError(400, message("Errors.invalidDetails")); }
}
const like = (q: string) => `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

type Row = { id: string; title: string; state: ContentState; at: string | Date; ref: string | null };
type Read = { tenant: string; status: z.infer<typeof query>["status"]; q: string; after: z.infer<typeof position> | undefined; limit: number };
const page = (read: Read, entries: SQL) => sql`select * from (${entries}) as e where true
  ${read.status === "all" ? sql`` : read.status === "drafts" ? sql`and state in ('draft', 'missed')` : read.status === "scheduled" ? sql`and state in ('scheduled', 'sending')` : sql`and state in ('published', 'partial')`}
  ${read.after ? sql`and (at, id) < (${read.after[0]}::timestamptz, ${read.after[1]}::uuid)` : sql``}
  order by at desc, id desc limit ${read.limit}`;

/** Dates are cut to milliseconds, as the cursor carries them. */
const sources: Record<ContentSource, { permission: Permission; enabled: () => boolean; entries: (read: Read) => SQL }> = {
  post: { permission: "social:schedule", enabled: () => socialPublishGateOpen(), entries: ({ tenant, q }) => sql`
    select p.id, left(p.content, 200) as title,
      case p.status when 'queued' then 'scheduled' when 'publishing' then 'sending' else p.status end as state,
      date_trunc('milliseconds', coalesce(p.published_at, p.scheduled_for, p.updated_at)) as at, p.draft_id::text as ref
    from public.social_posts p where p.tenant_id = ${tenant} ${q ? sql`and p.content ilike ${like(q)}` : sql``}
    union all
    select d.id, left(d.document->>'content', 200), 'draft', date_trunc('milliseconds', d.updated_at), d.id::text
    from public.social_drafts d where d.tenant_id = ${tenant} and d.status = 'draft' ${q ? sql`and d.document->>'content' ilike ${like(q)}` : sql``}` },
  email: { permission: "newsletter:campaigns", enabled: () => newsletterEnabled(), entries: ({ tenant, q }) => sql`
    select c.id, c.name as title, case when c.state = 'scheduled' and c.scheduled_at <= now() - make_interval(secs => ${newsletterLateMs / 1000}) then 'missed'
        when c.state = 'reviewed' then 'draft' when c.state = 'sent' then 'published' else c.state end as state,
      date_trunc('milliseconds', coalesce(c.scheduled_at, c.frozen_at, edits.at, 'epoch'::timestamptz)) as at, null::text as ref
    from public.newsletter_campaigns c join public.newsletter_campaign_revisions r on (r.tenant_id, r.campaign_id, r.revision) = (c.tenant_id, c.id, c.revision)
    -- A campaign keeps no edit time of its own: its last change is the last one the audit log has for it.
    left join (select a.target_id, max(a.created_at) as at from public.audit_logs a
      where a.tenant_id = ${tenant} and a.action like 'newsletter.campaign.%' group by a.target_id) edits on edits.target_id = c.id::text
    where c.tenant_id = ${tenant} ${q ? sql`and (c.name ilike ${like(q)} or r.subject ilike ${like(q)})` : sql``}` },
  article: { permission: "blog:manage", enabled: () => blogEnabled(), entries: ({ tenant, q }) => sql`
    select b.id, b.title, b.status as state, date_trunc('milliseconds', coalesce(b.published_at, b.publish_at, b.updated_at)) as at, null::text as ref
    from public.blog_posts b where b.tenant_id = ${tenant} ${q ? sql`and b.title ilike ${like(q)}` : sql``}` },
};

export async function listContent(db: Database, user: string, workspace: string, raw: unknown): Promise<ContentPage> {
  const input = query.parse(raw ?? {}), tenantId = z.uuid().parse(workspace);
  const cursor: Cursor = input.cursor ? decode(input.cursor) : { done: [] };
  const failed: ContentSource[] = [], allowed: ContentSource[] = [];
  const found = await Promise.all(contentSources.map(async (source) => {
    const { permission, enabled, entries } = sources[source];
    if (!enabled() || cursor.done.includes(source)) return [];
    try {
      const rows = await withTenant(db, user, tenantId, permission, async (tx: Transaction, tenant) => {
        const read: Read = { tenant, status: input.status, q: input.q, after: cursor[source], limit: contentPageSize + 1 };
        return (await tx.execute<Row>(page(read, entries(read)))).rows;
      });
      allowed.push(source);
      return rows.map((row) => ({ source, id: row.id, title: row.title, state: row.state, at: new Date(row.at).toISOString(), ref: row.ref }));
    } catch (error) {
      if (error instanceof AccessError && (error.status === 403 || error.status === 404)) return [];
      console.error("content_list_source_failed", source);
      failed.push(source);
      return [];
    }
  }));
  const items: ContentItem[] = found.flat().sort((a, b) => b.at.localeCompare(a.at) || b.id.localeCompare(a.id)).slice(0, contentPageSize);
  const next: Cursor = { ...cursor, done: [...cursor.done] };
  let more = false;
  contentSources.forEach((source, index) => {
    const read = found[index];
    if (!allowed.includes(source)) { if (failed.includes(source)) more = true; return; }
    const taken = items.filter((item) => item.source === source), last = taken.at(-1);
    if (last) next[source] = [last.at, last.id];
    if (read.length <= contentPageSize && taken.length === read.length) next.done.push(source);
    else more = true;
  });
  return { items, failed, readable: allowed, nextCursor: more ? encode(next) : null };
}
