import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database, Transaction } from "../../db/client";
import { inboxConversations, inboxDrafts, inboxNotes, inboxUserState, workspaceMembers } from "../../db/schema";
import { inboxFolders, inboxTabs, replyOptions, tabChannels, folderKinds, type InboxFolder, type InboxSource } from "../../lib/inbox/model";
import { can } from "../../lib/permissions";
import { AccessError, type Permission } from "../permissions";
import { withTenant } from "../tenancy";
import { publishConflict, publishInvalid, recordId, unavailable, versionInput } from "../social/publish-access";
import { mutateInboxItem, mutateInboxNote } from "../social/inbox-metadata";
import { listInboxNotes } from "../social/inbox-read";
import { defaultSocialDeps, type SocialDeps } from "../social/registry";

/**
 * The combined inbox: an index over conversations that live in their own stores. It stores a subject and a 160-character preview, never a message body,
 * and it never sends. Social conversations keep their state in social_inbox_items and are changed through the existing social service.
 * Owners and admins only; a personal mailbox row is further limited to its owner by the database.
 */
const text = (max: number) => z.string().trim().min(1).max(max).refine((value) => value.isWellFormed() && !value.includes("\u0000"));
const clip = (value: string | null | undefined, max: number) => {
  const flat = (value ?? "").replace(/\s+/g, " ").trim();
  return flat ? Array.from(flat).slice(0, max).join("") : null;
};

async function within<T>(db: Database, user: string, workspace: string, permission: Permission, run: (tx: Transaction, tenant: string, role: string) => Promise<T>) {
  try { return await withTenant(db, user, recordId(workspace), permission, (tx, tenant, role) => run(tx, tenant, role)); }
  catch (error) {
    // The same neutral answer for "not allowed" and "not there".
    if (error instanceof AccessError && error.status === 403) throw unavailable();
    throw error;
  }
}

/**
 * Index the social conversations and link-in-bio messages the caller may see, each under its own module's permission. Idempotent; never overwrites shared
 * state. Community support threads are not indexed here: they carry their own per-community support permission and are read only through the community
 * support service, so they wait for a decision (see docs/acceptance/inbox-combined-server.md).
 */
export function syncInbox(db: Database, user: string, workspace: string) {
  return within(db, user, workspace, "inbox:write", async (tx, tenant, role) => {
    if (can(role, "social:inbox")) await tx.execute(sql`
      insert into inbox_conversations (tenant_id, source, source_ref, channel, kind, last_activity_at, contact_id, social_item_id)
      select i.tenant_id, 'social', i.id::text, 'social', i.kind, i.activity_at, i.contact_id, i.id from social_inbox_items i where i.tenant_id = ${tenant}
      on conflict (tenant_id, source, source_ref) do update set last_activity_at = excluded.last_activity_at, contact_id = excluded.contact_id`);
    if (can(role, "bio:manage")) await tx.execute(sql`
      insert into inbox_conversations (tenant_id, source, source_ref, channel, kind, subject, preview, last_activity_at, contact_id, bio_message_id, status)
      select b.tenant_id, 'form', b.id::text, 'harvest', 'message', left(b.name, 200), left(regexp_replace(b.body, '\s+', ' ', 'g'), 160), b.created_at, b.contact_id, b.id,
        case when b.status = 'handled' then 'done' else 'open' end
      from bio_messages b where b.tenant_id = ${tenant}
      on conflict (tenant_id, source, source_ref) do update set contact_id = excluded.contact_id`);
    return { synced: true };
  });
}

const mailThread = z.object({ ref: text(200), subject: z.string().trim().max(200).nullable().optional(), preview: z.string().max(2000).nullable().optional(), activityAt: z.iso.datetime({ offset: true }).nullable().optional() }).strict();
/**
 * Record mailbox threads the caller's mail screen has already listed through the gated mail service. The subject and a 160-character preview are kept;
 * a body is never accepted. Only the caller's own mailbox connection can be named, and the row is visible to the caller alone.
 */
export async function ingestMailThreads(db: Database, user: string, workspace: string, body: unknown) {
  const input = z.object({ connectionId: z.uuid(), threads: z.array(mailThread).min(1).max(50) }).strict().parse(body);
  // Naming a mailbox also needs Office access: the connection is read under its own policy, so a caller without it receives the neutral 404.
  return within(db, user, workspace, "inbox:write", async (tx, tenant) => {
    const [owned] = (await tx.execute<{ id: string }>(sql`select id from office_connections where tenant_id = ${tenant} and id = ${input.connectionId} and owner_user_id = ${user} and kind = 'mail'`)).rows;
    if (!owned) throw unavailable();
    for (const thread of input.threads) {
      await tx.execute(sql`
        insert into inbox_conversations (tenant_id, source, source_ref, owner_user_id, channel, kind, subject, preview, last_activity_at, office_connection_id)
        values (${tenant}, 'email', ${thread.ref}, ${user}, 'email', 'thread', ${clip(thread.subject, 200)}, ${clip(thread.preview, 160)}, ${thread.activityAt ?? null}, ${input.connectionId})
        on conflict (tenant_id, source, source_ref) do update set subject = excluded.subject, preview = excluded.preview, last_activity_at = excluded.last_activity_at
          where inbox_conversations.owner_user_id = ${user}`);
    }
    return { ingested: input.threads.length };
  });
}

const listQuery = z.object({
  tab: z.enum(inboxTabs).default("all"), folder: z.enum(inboxFolders).default("conversations"),
  cursor: z.string().max(200).optional(), limit: z.number().int().min(1).max(50).default(30),
}).strict();
type Cursor = { at: string; id: string };
const decodeCursor = (cursor: string | undefined): Cursor | null => {
  if (!cursor) return null;
  try {
    const parsed = z.object({ at: z.string().max(40), id: z.uuid() }).strict().parse(JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")));
    return Number.isNaN(Date.parse(parsed.at)) ? (() => { throw 0; })() : parsed;
  } catch { throw publishInvalid("INBOX_CURSOR"); }
};

type Row = {
  id: string; source: InboxSource; channel: string; kind: string; subject: string | null; preview: string | null; last_activity_at: Date | null; contact_id: string | null;
  platform: string | null; status: "open" | "done"; assignee_id: string | null; snoozed_until: Date | null; version: number; starred: boolean; unread: boolean;
  social_item_id: string | null; office_connection_id: string | null;
};
// One view of every conversation with state resolved: social rows read their state from social_inbox_items, the rest from the index.
const resolved = (tenant: string, user: string) => sql`
  select c.id, c.source, c.channel, c.kind, c.subject, c.preview, c.last_activity_at, c.contact_id, c.social_item_id, c.office_connection_id,
    sc.platform,
    case when c.source = 'social' then si.status else c.status end as status,
    case when c.source = 'social' then si.assignee_id else c.assignee_id end as assignee_id,
    case when c.source = 'social' then si.snoozed_until else c.snoozed_until end as snoozed_until,
    case when c.source = 'social' then si.version else c.version end as version,
    case when c.source = 'social' then si.starred else coalesce(us.starred, false) end as starred,
    case when c.source = 'social' then coalesce(r.read_through < si.activity_at, si.activity_at is not null)
      else coalesce(us.marked_unread, false) or (c.last_activity_at is not null and (us.read_through is null or us.read_through < c.last_activity_at)) end as unread
  from inbox_conversations c
  left join social_inbox_items si on c.source = 'social' and si.tenant_id = c.tenant_id and si.id = c.social_item_id
  left join social_connections sc on si.tenant_id = sc.tenant_id and si.connection_id = sc.id
  left join social_inbox_reads r on r.tenant_id = c.tenant_id and r.item_id = c.social_item_id and r.reader_id = ${user}
  left join inbox_user_state us on us.tenant_id = c.tenant_id and us.conversation_id = c.id and us.user_id = ${user}
  where c.tenant_id = ${tenant}`;
const folderSql = (folder: InboxFolder, user: string) => {
  const kinds = folderKinds[folder];
  switch (folder) {
    case "conversations": case "open": return sql`v.status = 'open' and not snoozed`;
    case "unread": return sql`v.status = 'open' and v.unread and not snoozed`;
    case "starred": return sql`v.starred and not snoozed`;
    case "assigned_to_me": return sql`v.status = 'open' and v.assignee_id = ${user} and not snoozed`;
    case "unassigned": return sql`v.status = 'open' and v.assignee_id is null and not snoozed`;
    case "done": return sql`v.status = 'done' and not snoozed`;
    case "snoozed": return sql`snoozed`;
    case "community": return sql`v.channel = 'community' and v.status = 'open' and not snoozed`;
    case "sent": case "drafts": return sql`false`;
    default: return sql`v.status = 'open' and not snoozed and v.kind in (${sql.join((kinds ?? []).map((kind) => sql`${kind}`), sql`, `)})`;
  }
};

export async function listConversations(db: Database, user: string, workspace: string, body: unknown, now = new Date()) {
  const query = listQuery.parse(body ?? {});
  const cursor = decodeCursor(query.cursor);
  return within(db, user, workspace, "inbox:read", async (tx, tenant) => {
    const channels = query.tab === "all" ? null : tabChannels[query.tab];
    const rows = (await tx.execute<Row>(sql`
      with v as (${resolved(tenant, user)}), w as (select v.*, coalesce(v.snoozed_until > ${now.toISOString()}::timestamptz, false) as snoozed from v)
      select * from w v where ${folderSql(query.folder, user)}
        ${channels ? sql`and v.channel in (${sql.join(channels.map((channel) => sql`${channel}`), sql`, `)})` : sql``}
        ${cursor ? sql`and (coalesce(v.last_activity_at, 'epoch'::timestamptz), v.id) < (${cursor.at}::timestamptz, ${cursor.id}::uuid)` : sql``}
      order by coalesce(v.last_activity_at, 'epoch'::timestamptz) desc, v.id desc limit ${query.limit + 1}`)).rows;
    const page = rows.slice(0, query.limit);
    const last = page.at(-1);
    const next = rows.length > query.limit && last
      ? Buffer.from(JSON.stringify({ at: new Date(last.last_activity_at ?? 0).toISOString(), id: last.id })).toString("base64url") : null;
    return { items: page.map(view), next };
  });
}
const view = (row: Row) => ({
  id: row.id, source: row.source, channel: row.channel, kind: row.kind, platform: row.platform, subject: row.subject, preview: row.preview,
  lastActivityAt: row.last_activity_at, contactId: row.contact_id, status: row.status, assigneeId: row.assignee_id, snoozedUntil: row.snoozed_until,
  version: row.version, starred: row.starred, unread: row.unread, replyOptions: replyOptions(row.source, row.kind),
});

const change = z.discriminatedUnion("action", [
  z.object({ action: z.literal("star"), value: z.boolean() }).strict(),
  z.object({ action: z.literal("read") }).strict(),
  z.object({ action: z.literal("unread") }).strict(),
  z.object({ action: z.literal("assign"), assigneeId: text(200).nullable() }).strict(),
  z.object({ action: z.literal("status"), value: z.enum(["open", "done"]) }).strict(),
  z.object({ action: z.literal("snooze"), until: z.iso.datetime({ offset: true }).nullable() }).strict(),
]);
const changeBody = z.object({ version: versionInput, change }).strict();

async function loadRow(tx: Transaction, tenant: string, user: string, id: string, lock = false) {
  const [row] = (await tx.execute<{ source: InboxSource; owner_user_id: string | null; social_item_id: string | null; version: number; last_activity_at: Date | null }>(sql`
    select source, owner_user_id, social_item_id, version, last_activity_at from inbox_conversations where tenant_id = ${tenant} and id = ${recordId(id)} ${lock ? sql`for update` : sql``}`)).rows;
  if (!row) throw unavailable();
  return row;
}

/** Star, read, assign, status and snooze. Social rows go through the existing social service (same versions, same rules). */
export async function changeConversation(db: Database, user: string, workspace: string, id: string, body: unknown, deps: SocialDeps = defaultSocialDeps()) {
  const input = changeBody.parse(body);
  return within(db, user, workspace, "inbox:write", async (tx, tenant) => {
    const row = await loadRow(tx, tenant, user, id, true);
    if (row.source === "social") return { kind: "social" as const, item: row.social_item_id! };
    // Personal state: no version, applies to this person only.
    const act = input.change;
    if (act.action === "star") {
      await tx.insert(inboxUserState).values({ tenantId: tenant, conversationId: id, userId: user, starred: act.value })
        .onConflictDoUpdate({ target: [inboxUserState.tenantId, inboxUserState.conversationId, inboxUserState.userId], set: { starred: act.value } });
      return { kind: "local" as const, value: { id, starred: act.value } };
    }
    if (act.action === "read" || act.action === "unread") {
      const read = act.action === "read";
      const readThrough = read ? new Date(row.last_activity_at ?? Date.now()) : null;
      await tx.insert(inboxUserState).values({ tenantId: tenant, conversationId: id, userId: user, readThrough, markedUnread: !read })
        .onConflictDoUpdate({ target: [inboxUserState.tenantId, inboxUserState.conversationId, inboxUserState.userId], set: { readThrough, markedUnread: !read } });
      return { kind: "local" as const, value: { id, unread: !read } };
    }
    // Shared state: versioned.
    if (row.version !== input.version) throw publishConflict();
    const values: Partial<typeof inboxConversations.$inferInsert> = {};
    if (act.action === "status") values.status = act.value;
    if (act.action === "snooze") values.snoozedUntil = act.until ? new Date(act.until) : null;
    if (act.action === "assign") {
      if (row.source === "email" && act.assigneeId !== null && act.assigneeId !== row.owner_user_id) throw publishInvalid("MAILBOX_OWNER_ONLY");
      if (act.assigneeId !== null) {
        const [member] = await tx.select({ role: workspaceMembers.roleId }).from(workspaceMembers).where(and(eq(workspaceMembers.tenantId, tenant), eq(workspaceMembers.userId, act.assigneeId)));
        if (!member || !["owner", "admin"].includes(member.role)) throw publishInvalid("ASSIGNEE_NOT_ELIGIBLE");
      }
      values.assigneeId = act.assigneeId;
    }
    await tx.update(inboxConversations).set({ ...values, version: row.version + 1 }).where(and(eq(inboxConversations.tenantId, tenant), eq(inboxConversations.id, id), eq(inboxConversations.version, row.version)));
    return { kind: "local" as const, value: { id, version: row.version + 1 } };
  }).then(async (result) => {
    if (result.kind === "local") return result.value;
    const { change: socialChange } = input;
    const mapped = socialChange.action === "read" ? { action: "read", value: true } : socialChange.action === "unread" ? { action: "read", value: false } : socialChange;
    return mutateInboxItem(db, user, workspace, result.item, { version: input.version, change: mapped }, deps);
  });
}

const noteBody = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create"), note: text(5_000), itemVersion: versionInput.optional() }).strict(),
  z.object({ action: z.literal("delete"), noteId: z.uuid() }).strict(),
]);
/** Internal notes. Harvest-only: nothing here reaches a provider. Social conversations keep theirs in the social inbox. */
export function conversationNotes(db: Database, user: string, workspace: string, id: string, deps: SocialDeps = defaultSocialDeps()) {
  return within(db, user, workspace, "inbox:read", async (tx, tenant) => {
    const row = await loadRow(tx, tenant, user, id);
    if (row.source === "social") return { kind: "social" as const, item: row.social_item_id! };
    const notes = await tx.select({ id: inboxNotes.id, authorId: inboxNotes.authorId, note: inboxNotes.note, createdAt: inboxNotes.createdAt })
      .from(inboxNotes).where(and(eq(inboxNotes.tenantId, tenant), eq(inboxNotes.conversationId, id))).orderBy(inboxNotes.createdAt);
    return { kind: "local" as const, value: { notes } };
  }).then((result) => result.kind === "social" ? listInboxNotes(db, user, workspace, result.item, deps) : result.value);
}
export async function changeNotes(db: Database, user: string, workspace: string, id: string, body: unknown, deps: SocialDeps = defaultSocialDeps()) {
  const input = noteBody.parse(body);
  return within(db, user, workspace, "inbox:write", async (tx, tenant) => {
    const row = await loadRow(tx, tenant, user, id);
    if (row.source === "social") return { kind: "social" as const, item: row.social_item_id! };
    if (input.action === "create") {
      const [created] = await tx.insert(inboxNotes).values({ tenantId: tenant, conversationId: id, authorId: user, note: input.note }).returning({ id: inboxNotes.id });
      return { kind: "local" as const, value: { id: created.id } };
    }
    const removed = await tx.delete(inboxNotes).where(and(eq(inboxNotes.tenantId, tenant), eq(inboxNotes.conversationId, id), eq(inboxNotes.id, input.noteId), eq(inboxNotes.authorId, user))).returning({ id: inboxNotes.id });
    if (!removed.length) throw unavailable();
    return { kind: "local" as const, value: { id: input.noteId } };
  }).then((result) => {
    if (result.kind === "local") return result.value;
    if (input.action !== "create" || input.itemVersion === undefined) throw publishInvalid("SOCIAL_NOTE_VERSION");
    return mutateInboxNote(db, user, workspace, result.item, { action: "create", itemVersion: input.itemVersion, note: input.note }, deps);
  });
}

const draftBody = z.object({
  conversationId: z.uuid().nullable(), mode: z.enum(["public", "private", "email", "team", "community", "note", "compose"]),
  channel: text(40).nullable().optional(), recipient: text(254).nullable().optional(), subject: text(200).nullable().optional(), body: z.string().max(5_000),
}).strict().refine((draft) => (draft.mode === "compose") === (draft.conversationId === null));
/** An unsent draft, private to its author. Saving a draft never sends. An empty body removes the draft. */
export async function saveDraft(db: Database, user: string, workspace: string, body: unknown) {
  const input = draftBody.parse(body);
  return within(db, user, workspace, "inbox:write", async (tx, tenant) => {
    if (input.conversationId) await loadRow(tx, tenant, user, input.conversationId);
    if (input.conversationId && !input.body.trim()) {
      await tx.delete(inboxDrafts).where(and(eq(inboxDrafts.tenantId, tenant), eq(inboxDrafts.userId, user), eq(inboxDrafts.conversationId, input.conversationId), eq(inboxDrafts.mode, input.mode)));
      return { saved: false };
    }
    if (input.conversationId) {
      await tx.insert(inboxDrafts).values({ tenantId: tenant, userId: user, conversationId: input.conversationId, mode: input.mode, body: input.body })
        .onConflictDoUpdate({ target: [inboxDrafts.tenantId, inboxDrafts.userId, inboxDrafts.conversationId, inboxDrafts.mode], targetWhere: sql`${inboxDrafts.conversationId} is not null`,
          set: { body: input.body, updatedAt: new Date(), version: sql`${inboxDrafts.version} + 1` } });
    } else {
      await tx.insert(inboxDrafts).values({ tenantId: tenant, userId: user, conversationId: null, mode: "compose", channel: input.channel ?? null, recipient: input.recipient ?? null, subject: input.subject ?? null, body: input.body });
    }
    return { saved: true };
  });
}
export function listDrafts(db: Database, user: string, workspace: string) {
  return within(db, user, workspace, "inbox:read", async (tx, tenant) => ({
    drafts: await tx.select({ id: inboxDrafts.id, conversationId: inboxDrafts.conversationId, mode: inboxDrafts.mode, channel: inboxDrafts.channel, recipient: inboxDrafts.recipient,
      subject: inboxDrafts.subject, body: inboxDrafts.body, updatedAt: inboxDrafts.updatedAt }).from(inboxDrafts)
      .where(and(eq(inboxDrafts.tenantId, tenant), eq(inboxDrafts.userId, user))).orderBy(sql`${inboxDrafts.updatedAt} desc`).limit(100),
  }));
}
