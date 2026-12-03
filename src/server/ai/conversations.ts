import "server-only";

import { and, asc, count, desc, eq, gt, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../../db/client";
import { aiConversations, aiMessageParts, aiMessages, aiRuns, aiSubmissionUsage } from "../../db/schema";
import { message } from "../../i18n/messages";
import { AccessError } from "../permissions";
import { withTenant } from "../tenancy";
import { assistantFeatures } from "./config";

const pageSize = 25;
const utf8 = new TextEncoder();
const validText = (value: string) => value.isWellFormed() && !value.includes("\0");
const titleInput = z.strictObject({ title: z.string().trim().min(1).max(120).refine(validText) });
const submissionInput = z.strictObject({
  submissionId: z.uuid().transform(value => value.toLowerCase()),
  text: z.string().min(1).max(8192).refine(value =>
    validText(value) && value.trim().length > 0 && utf8.encode(value).byteLength <= 8192),
});
const cursorTimestamp = z.iso.datetime({ precision: 6 }).refine(value => !value.startsWith("0000-"));
const cursorInput = z.string().max(64).transform(value => value.split("~"))
  .pipe(z.tuple([cursorTimestamp, z.uuid()]));
const listInput = z.strictObject({ cursor: cursorInput.optional() });
const historyInput = z.strictObject({
  after: z.string().regex(/^\d{1,10}$/).transform(Number).pipe(z.number().int().min(0).max(2_147_483_647)).optional(),
});
const conversationFields = {
  id: aiConversations.id, title: aiConversations.title,
  createdAt: aiConversations.createdAt, updatedAt: aiConversations.updatedAt,
};
const runFields = {
  id: aiRuns.id, status: aiRuns.status, createdAt: aiRuns.createdAt, updatedAt: aiRuns.updatedAt,
};
type ConversationSummary = Pick<typeof aiConversations.$inferSelect, keyof typeof conversationFields>;
type RunSummary = Pick<typeof aiRuns.$inferSelect, keyof typeof runFields>;
type RawTimestamps<T> = Omit<T, "createdAt" | "updatedAt"> & { createdAt: string; updatedAt: string };
function mapTimestamps<T extends { createdAt: string; updatedAt: string }>(row: T) {
  return {
    ...row,
    createdAt: aiConversations.createdAt.mapFromDriverValue(row.createdAt),
    updatedAt: aiConversations.updatedAt.mapFromDriverValue(row.updatedAt),
  };
}
const notFound = () => new AccessError(404, message("Errors.assistantConversationUnavailable"));
const limitReached = () => new AccessError(429, message("Errors.assistantLimitReached"));
/** Per person and ministry. Bounds stored history and queued work until quotas (AI-1c) are wired. */
export const ASSISTANT_LIMITS = { conversations: 200, submissionsPerHour: 60 } as const;
// Founder decision (1 Dec 2026): only owners and admins use the assistant. Collaborator tokens, members, viewers and guests do not.
const assistantRoles: readonly string[] = ["owner", "admin"];

type OwnerScope = { tenantId: string; ownerId: string };
/** The assistant gate, a verified owner or admin membership, and a neutral 404 for everyone else. */
export const withAssistantMember = withConversationOwner;
async function withConversationOwner<T>(db: Database, actor: string, workspace: string,
  work: Parameters<typeof withTenant<T>>[4]) {
  if (!assistantFeatures().assistant) throw notFound();
  try {
    return await withTenant(db, actor, z.uuid().parse(workspace), "workspace:read", (tx, tenantId, effective, access) => {
      if (!assistantRoles.includes(access)) throw notFound();
      return work(tx, tenantId, effective, access);
    });
  } catch (error) {
    if (error instanceof AccessError && error.status === 403) throw notFound();
    throw error;
  }
}
// Serializes one person's creations and submissions in a ministry so the limits hold under concurrency.
async function lockOwner(tx: Parameters<Parameters<typeof withTenant>[4]>[0], tenantId: string, ownerId: string) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${JSON.stringify(["assistant", tenantId, ownerId])}, 0))`);
}
function ownedConversation({ tenantId, ownerId }: OwnerScope, id?: string) {
  return and(eq(aiConversations.tenantId, tenantId), eq(aiConversations.ownerId, ownerId),
    id === undefined ? undefined : eq(aiConversations.id, id));
}

// actor comes from a verified server session. workspace only locates a membership for that actor.
export function listConversations(db: Database, actor: string, workspace: string, query: unknown) {
  return withConversationOwner(db, actor, workspace, async (tx, tenantId) => {
    const { cursor } = listInput.parse(query);
    const rows = await tx.select({
      ...conversationFields,
      // Preserve PostgreSQL's full precision even though public dates serialize to milliseconds.
      cursorTime: sql<string>`to_char(${aiConversations.updatedAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
    }).from(aiConversations).where(and(ownedConversation({ tenantId, ownerId: actor }), cursor
      ? sql`(${aiConversations.updatedAt}, ${aiConversations.id}) < (${cursor[0]}::timestamptz, ${cursor[1]}::uuid)`
      : undefined))
      .orderBy(desc(aiConversations.updatedAt), desc(aiConversations.id)).limit(pageSize + 1);
    const page = rows.slice(0, pageSize);
    const last = page.at(-1);
    return {
      conversations: page.map(({ id, title, createdAt, updatedAt }) => ({ id, title, createdAt, updatedAt })),
      nextCursor: last && rows.length > pageSize ? `${last.cursorTime}~${last.id}` : null,
    };
  });
}

export function createConversation(db: Database, actor: string, workspace: string, body: unknown) {
  return withConversationOwner(db, actor, workspace, async (tx, tenantId) => {
    const { title } = titleInput.parse(body);
    await lockOwner(tx, tenantId, actor);
    const [{ total }] = await tx.select({ total: count() }).from(aiConversations).where(ownedConversation({ tenantId, ownerId: actor }));
    if (total >= ASSISTANT_LIMITS.conversations) throw limitReached();
    // Explicit column lists keep database-generated IDs and timestamps outside app INSERT grants.
    const { rows: [conversation] } = await tx.execute<RawTimestamps<ConversationSummary>>(sql`
      insert into ${aiConversations} (tenant_id, owner_id, title)
      values (${tenantId}, ${actor}, ${title})
      returning id, title, created_at as "createdAt", updated_at as "updatedAt"
    `);
    return mapTimestamps(conversation);
  });
}

export function getConversation(db: Database, actor: string, workspace: string, id: string, query: unknown) {
  return withConversationOwner(db, actor, workspace, async (tx, tenantId) => {
    const conversationId = z.uuid().parse(id);
    const { after = 0 } = historyInput.parse(query);
    const [conversation] = await tx.select(conversationFields).from(aiConversations)
      .where(ownedConversation({ tenantId, ownerId: actor }, conversationId)).for("share");
    if (!conversation) throw notFound();
    const rows = await tx.select({
      id: aiMessages.id, position: aiMessages.position, role: aiMessages.role, createdAt: aiMessages.createdAt,
      run: runFields,
    }).from(aiMessages).leftJoin(aiRuns, and(eq(aiRuns.tenantId, aiMessages.tenantId), eq(aiRuns.ownerId, aiMessages.ownerId),
      eq(aiRuns.conversationId, aiMessages.conversationId), eq(aiRuns.messageId, aiMessages.id)))
      .where(and(eq(aiMessages.tenantId, tenantId), eq(aiMessages.ownerId, actor), eq(aiMessages.conversationId, conversationId),
        gt(aiMessages.position, after))).orderBy(asc(aiMessages.position)).limit(pageSize + 1);
    const messages = rows.slice(0, pageSize);
    const parts = messages.length ? await tx.select({
      messageId: aiMessageParts.messageId, position: aiMessageParts.position, kind: aiMessageParts.kind, text: aiMessageParts.text,
    }).from(aiMessageParts).where(and(eq(aiMessageParts.tenantId, tenantId), eq(aiMessageParts.ownerId, actor),
      eq(aiMessageParts.conversationId, conversationId), inArray(aiMessageParts.messageId, messages.map(row => row.id))))
      .orderBy(asc(aiMessageParts.position)) : [];
    return {
      conversation,
      messages: messages.map(row => ({
        ...row,
        parts: parts.filter(part => part.messageId === row.id).map(({ position, kind, text }) => ({ position, kind, text })),
      })),
      nextAfter: rows.length > pageSize ? messages.at(-1)!.position : null,
    };
  });
}

export function renameConversation(db: Database, actor: string, workspace: string, id: string, body: unknown) {
  return withConversationOwner(db, actor, workspace, async (tx, tenantId) => {
    const { title } = titleInput.parse(body);
    const [renamed] = await tx.update(aiConversations).set({ title, updatedAt: sql`clock_timestamp()` })
      .where(ownedConversation({ tenantId, ownerId: actor }, z.uuid().parse(id))).returning(conversationFields);
    if (!renamed) throw notFound();
    return renamed;
  });
}

export function deleteConversation(db: Database, actor: string, workspace: string, id: string) {
  return withConversationOwner(db, actor, workspace, async (tx, tenantId) => {
    const [deleted] = await tx.delete(aiConversations)
      .where(ownedConversation({ tenantId, ownerId: actor }, z.uuid().parse(id))).returning({ id: aiConversations.id });
    if (!deleted) throw notFound();
    return { deleted: true as const };
  });
}

export function submitConversationMessage(db: Database, actor: string, workspace: string, id: string, body: unknown) {
  return withConversationOwner(db, actor, workspace, async (tx, tenantId) => {
    const conversationId = z.uuid().parse(id);
    const { submissionId, text } = submissionInput.parse(body);
    await lockOwner(tx, tenantId, actor);
    const conversation = ownedConversation({ tenantId, ownerId: actor }, conversationId);
    // Each writer serializes on the parent. The membership is already locked by withTenant.
    const [locked] = await tx.select({ id: aiConversations.id }).from(aiConversations)
      .where(conversation).for("no key update");
    if (!locked) throw notFound();

    const [existing] = await tx.select({ messageId: aiRuns.messageId, run: runFields, text: aiMessageParts.text })
      .from(aiRuns).innerJoin(aiMessageParts, and(eq(aiMessageParts.tenantId, aiRuns.tenantId),
        eq(aiMessageParts.ownerId, aiRuns.ownerId), eq(aiMessageParts.conversationId, aiRuns.conversationId),
        eq(aiMessageParts.messageId, aiRuns.messageId), eq(aiMessageParts.position, 1)))
      .where(and(eq(aiRuns.tenantId, tenantId), eq(aiRuns.ownerId, actor), eq(aiRuns.conversationId, conversationId),
        eq(aiRuns.submissionId, submissionId)));
    if (existing) {
      if (existing.text !== text) throw new AccessError(409, message("Errors.jobIdempotencyConflict"));
      return { messageId: existing.messageId, run: existing.run };
    }

    // AI-1d: one answer at a time per conversation, so each reply is stored right after its own question and a follow-up's
    // context holds the earlier answer. A run whose writer stopped (lease lapsed) does not block.
    const [busy] = await tx.select({ id: aiRuns.id }).from(aiRuns).where(and(eq(aiRuns.tenantId, tenantId), eq(aiRuns.ownerId, actor),
      eq(aiRuns.conversationId, conversationId), eq(aiRuns.status, "running"), sql`${aiRuns.leaseExpiresAt} > clock_timestamp()`)).limit(1);
    if (busy) throw new AccessError(409, message("Errors.assistantRunBusy"));

    // A retried submission returns above without counting. New ones count against the rolling hour in a
    // content-free ledger rooted in the membership, so deleting a conversation does not reset the count.
    const [{ recent }] = await tx.select({ recent: count() }).from(aiSubmissionUsage).where(and(eq(aiSubmissionUsage.tenantId, tenantId),
      eq(aiSubmissionUsage.ownerId, actor), gt(aiSubmissionUsage.createdAt, sql`now() - interval '1 hour'`)));
    if (recent >= ASSISTANT_LIMITS.submissionsPerHour) throw limitReached();
    await tx.execute(sql`insert into ${aiSubmissionUsage} (tenant_id, owner_id) values (${tenantId}, ${actor})`);

    const [latest] = await tx.select({ position: aiMessages.position }).from(aiMessages)
      .where(and(eq(aiMessages.tenantId, tenantId), eq(aiMessages.ownerId, actor), eq(aiMessages.conversationId, conversationId)))
      .orderBy(desc(aiMessages.position)).limit(1);
    const { rows: [{ id: messageId }] } = await tx.execute<{ id: string }>(sql`
      insert into ${aiMessages} (tenant_id, owner_id, conversation_id, position, role)
      values (${tenantId}, ${actor}, ${conversationId}, ${(latest?.position ?? 0) + 1}, 'user')
      returning id
    `);
    await tx.execute(sql`
      insert into ${aiMessageParts} (tenant_id, owner_id, conversation_id, message_id, position, kind, text)
      values (${tenantId}, ${actor}, ${conversationId}, ${messageId}, 1, 'text', ${text})
    `);
    const { rows: [run] } = await tx.execute<RawTimestamps<RunSummary>>(sql`
      insert into ${aiRuns} (tenant_id, owner_id, conversation_id, message_id, submission_id)
      values (${tenantId}, ${actor}, ${conversationId}, ${messageId}, ${submissionId})
      returning id, status, created_at as "createdAt", updated_at as "updatedAt"
    `);
    await tx.update(aiConversations).set({ updatedAt: sql`clock_timestamp()` }).where(conversation);
    return { messageId, run: mapTimestamps(run) };
  });
}
