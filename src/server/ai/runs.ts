import "server-only";

import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, gt, inArray, lte, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database, Transaction } from "../../db/client";
import { aiConversations, aiMessageParts, aiMessages, aiRunEvents, aiRuns } from "../../db/schema";
import { message } from "../../i18n/messages";
import { AccessError } from "../permissions";
import { withTenant } from "../tenancy";
import { withAssistantMember } from "./conversations";
import { assistantModels, type AssistantModels } from "./models";
import { runModel, type ModelMessage, type ModelUsage } from "./runtime";
import { releaseAssistantSlot, reserveAssistantUsage, settleAssistantUsage, type UsageScope } from "./usage";

/**
 * AI-1d: one run per message, claimed once, streamed through the database.
 *
 * - Starting a run claims it under a row lock with a fresh lease token and reserves usage (AI-1c) in the same transaction. A run
 *   that is not queued is never claimed again, so nothing runs twice.
 * - The process that claimed the run writes its events as they arrive and keeps writing after the person's connection drops.
 *   Readers, including the request that started the run, replay the persisted events and follow new ones. A reload or a lost
 *   connection resumes from the last sequence the client saw.
 * - Every read re-checks the verified owner or admin membership. Every write re-checks the membership and the lease token.
 * - A run whose lease lapses (its process stopped) is failed as interrupted by the next reader. It is not retried.
 */
export const RUN_LEASE_SECONDS = 30;
const HEARTBEAT_MS = 10_000;
const FLUSH_MS = 250;
const FLUSH_BYTES = 2_048;
const PART_BYTES = 8_192;
const POLL_MS = 250;
const TAIL_MS = 150_000;
export const RUN_CONTEXT = { messages: 20, bytes: 24_000 } as const;
const SYSTEM_PROMPT = "You are the Harvest assistant for a ministry team. Answer briefly and plainly.";

const utf8 = new TextEncoder();
const notFound = () => new AccessError(404, message("Errors.assistantConversationUnavailable"));
const ids = z.object({ conversationId: z.uuid(), runId: z.uuid() });
const afterInput = z.strictObject({
  after: z.string().regex(/^-1$|^\d{1,9}$/).transform(Number).optional(),
});

type RunKey = UsageScope & { conversationId: string; runId: string };
type Wire =
  | { sequence: number; type: "text"; text: string }
  | { sequence: number; type: "finish"; messageId: string | null }
  | { sequence: number; type: "error"; code: string }
  | { type: "status"; status: "queued" }
  | { type: "pending"; after: number };

function runWhere({ tenantId, ownerId, conversationId, runId }: RunKey) {
  return and(eq(aiRuns.tenantId, tenantId), eq(aiRuns.ownerId, ownerId), eq(aiRuns.conversationId, conversationId), eq(aiRuns.id, runId));
}
const attempt = (key: RunKey) => ({ runId: key.runId, attempt: 1 });

/** Splits text into pieces of at most `limit` UTF-8 bytes without cutting a character. */
export function splitUtf8(text: string, limit = PART_BYTES): string[] {
  const pieces: string[] = [];
  let current = "", size = 0;
  for (const char of text) {
    const bytes = utf8.encode(char).byteLength;
    if (size + bytes > limit && current) {
      pieces.push(current);
      current = "";
      size = 0;
    }
    current += char;
    size += bytes;
  }
  if (current) pieces.push(current);
  return pieces;
}

/**
 * Lock order everywhere: the conversation, then its runs, then the ministry's usage lock (inside the usage service). Submissions
 * take the person's advisory lock and then the conversation, so the orders never cross.
 */
async function lockConversation(tx: Transaction, key: Omit<RunKey, "runId">) {
  const [conversation] = await tx.select({ id: aiConversations.id }).from(aiConversations).where(and(eq(aiConversations.tenantId, key.tenantId),
    eq(aiConversations.ownerId, key.ownerId), eq(aiConversations.id, key.conversationId))).for("no key update");
  return conversation;
}

async function lockRun(tx: Transaction, key: RunKey) {
  const [run] = await tx.select({
    status: aiRuns.status, leaseToken: aiRuns.leaseToken, messageId: aiRuns.messageId, replyMessageId: aiRuns.replyMessageId,
    cancelRequested: sql<boolean>`${aiRuns.cancelRequestedAt} is not null`,
    leaseExpired: sql<boolean>`coalesce(${aiRuns.leaseExpiresAt} <= clock_timestamp(), false)`,
  }).from(aiRuns).where(runWhere(key)).for("update");
  return run;
}

async function nextSequence(tx: Transaction, key: RunKey) {
  const [{ next }] = await tx.select({ next: sql<number>`coalesce(max(${aiRunEvents.sequence}) + 1, 0)::int` }).from(aiRunEvents)
    .where(and(eq(aiRunEvents.tenantId, key.tenantId), eq(aiRunEvents.ownerId, key.ownerId),
      eq(aiRunEvents.conversationId, key.conversationId), eq(aiRunEvents.runId, key.runId)));
  return next;
}

async function appendEvents(tx: Transaction, key: RunKey, from: number,
  events: ReadonlyArray<{ type: "text"; text: string } | { type: "finish" } | { type: "error"; code: string }>) {
  let sequence = from;
  for (const event of events) {
    // Explicit columns keep created_at with the database.
    await tx.execute(sql`
      insert into ${aiRunEvents} (tenant_id, owner_id, conversation_id, run_id, sequence, type, text, code)
      values (${key.tenantId}, ${key.ownerId}, ${key.conversationId}, ${key.runId}, ${sequence}, ${event.type},
        ${event.type === "text" ? event.text : null}, ${event.type === "error" ? event.code : null})`);
    sequence += 1;
  }
  return sequence;
}

/** Ends a run that will produce no further output, with a terminal event, and frees its usage slot. */
async function endRun(tx: Transaction, key: RunKey, outcome: { status: "failed"; code: string } | { status: "cancelled" },
  usage: ModelUsage | null = null) {
  const sequence = await nextSequence(tx, key);
  await appendEvents(tx, key, sequence, [{ type: "error", code: outcome.status === "failed" ? outcome.code : "cancelled" }]);
  await tx.update(aiRuns).set({ status: outcome.status, errorCode: outcome.status === "failed" ? outcome.code : null })
    .where(runWhere(key));
  await settleAssistantUsage(tx, key, { ...attempt(key), status: outcome.status, actual: usage, releaseSlot: true });
}

/** The newest messages up to and including the run's own message, within the context budget, oldest first. */
async function runContext(tx: Transaction, key: RunKey, messageId: string): Promise<ModelMessage[]> {
  const scope = and(eq(aiMessages.tenantId, key.tenantId), eq(aiMessages.ownerId, key.ownerId), eq(aiMessages.conversationId, key.conversationId));
  const [own] = await tx.select({ position: aiMessages.position }).from(aiMessages).where(and(scope, eq(aiMessages.id, messageId)));
  const rows = await tx.select({ id: aiMessages.id, role: aiMessages.role }).from(aiMessages)
    .where(and(scope, lte(aiMessages.position, own.position))).orderBy(desc(aiMessages.position)).limit(RUN_CONTEXT.messages);
  const parts = await tx.select({ messageId: aiMessageParts.messageId, text: aiMessageParts.text }).from(aiMessageParts)
    .where(and(eq(aiMessageParts.tenantId, key.tenantId), eq(aiMessageParts.ownerId, key.ownerId),
      eq(aiMessageParts.conversationId, key.conversationId), inArray(aiMessageParts.messageId, rows.map(row => row.id))))
    .orderBy(asc(aiMessageParts.position));
  const context: ModelMessage[] = [];
  let budget = RUN_CONTEXT.bytes;
  for (const row of rows) {
    const text = parts.filter(part => part.messageId === row.id).map(part => part.text).join("");
    const size = utf8.encode(text).byteLength;
    if (context.length && size > budget) break;
    budget -= size;
    context.unshift({ role: row.role as "user" | "assistant", parts: [{ kind: "text", text }] });
  }
  return [{ role: "system", parts: [{ kind: "text", text: SYSTEM_PROMPT }] }, ...context];
}

const estimateTokens = (messages: readonly ModelMessage[]) =>
  // UTF-8 bytes bound the token count from above for the fake model's text. Live providers can count more tokens than bytes
  // (special tokens, message framing); recheck this bound per provider before AI-1a's live connection is switched on.
  messages.reduce((total, item) => total + item.parts.reduce((sum, part) =>
    sum + (part.kind === "text" ? utf8.encode(part.text).byteLength : part.bytes.byteLength), 0), 0);

/**
 * Claims a queued run for the verified owner or admin and starts it. Returns the work to keep alive after the response, or
 * nothing when the run was already started, finished or refused (its events say which).
 */
export async function startRun(db: Database, actor: string, workspace: string, rawIds: { conversationId: string; runId: string },
  models: AssistantModels = assistantModels()): Promise<{ driver?: Promise<void> }> {
  const { conversationId, runId } = ids.parse(rawIds);
  const claim = await withAssistantMember(db, actor, workspace, async (tx, tenantId) => {
    const key = { tenantId, ownerId: actor, conversationId, runId };
    // Serializes with submissions, writers and other starts in this conversation.
    if (!await lockConversation(tx, key)) throw notFound();
    const run = await lockRun(tx, key);
    if (!run) throw notFound();
    if (run.status !== "queued") return null;

    const others = await tx.select({ id: aiRuns.id, leaseExpired: sql<boolean>`${aiRuns.leaseExpiresAt} <= clock_timestamp()` })
      .from(aiRuns).where(and(eq(aiRuns.tenantId, tenantId), eq(aiRuns.ownerId, actor), eq(aiRuns.conversationId, conversationId),
        eq(aiRuns.status, "running"))).for("update");
    for (const other of others) {
      if (!other.leaseExpired) throw new AccessError(409, message("Errors.assistantRunBusy"));
      await endRun(tx, { ...key, runId: other.id }, { status: "failed", code: "interrupted" });
    }
    // A run whose question has been followed by another one is never answered: its reply would land after the follow-up.
    const [latest] = await tx.select({ id: aiMessages.id }).from(aiMessages).where(and(eq(aiMessages.tenantId, tenantId),
      eq(aiMessages.ownerId, actor), eq(aiMessages.conversationId, conversationId))).orderBy(desc(aiMessages.position)).limit(1);
    if (latest?.id !== run.messageId) {
      await endRun(tx, key, { status: "failed", code: "superseded" });
      return null;
    }

    const { configuration, prices } = models;
    const price = prices.get(configuration.defaultModel);
    if (!price) {
      await endRun(tx, key, { status: "failed", code: "invalid_configuration" });
      return null;
    }
    const messages = await runContext(tx, key, run.messageId);
    const reservation = await reserveAssistantUsage(tx, key, {
      ...attempt(key), inputTokens: estimateTokens(messages), outputTokenCap: configuration.maxOutputTokens, price, toolSteps: 0,
    });
    if (reservation.code !== "allowed") {
      await endRun(tx, key, { status: "failed", code: reservation.code });
      return null;
    }
    const leaseToken = randomUUID();
    await tx.update(aiRuns).set({ status: "running", leaseToken,
      leaseExpiresAt: sql`clock_timestamp() + ${RUN_LEASE_SECONDS} * interval '1 second'` }).where(runWhere(key));
    return { key, leaseToken, messages };
  });
  if (!claim) return {};
  return { driver: drive(db, claim.key, claim.leaseToken, claim.messages, models) };
}

class StopWriting extends Error {}
const refusedBeforeCall = new Set(["assistant_disabled", "invalid_configuration", "model_unavailable", "live_models_disabled", "unsupported_capability"]);

/** Writes one run's output. Runs after the claiming transaction commits, independent of any client connection. */
async function drive(db: Database, key: RunKey, leaseToken: string, messages: ModelMessage[], models: AssistantModels) {
  const abort = new AbortController();
  let sequence = 0;
  let pending = "";
  let writes: Promise<void> = Promise.resolve();
  let failure: unknown;

  // Every write re-checks the membership, the owner or admin role, the run state and the lease token.
  const write = (work: (tx: Transaction) => Promise<void>) => {
    writes = writes.then(() => failure ? undefined : withTenant(db, key.ownerId, key.tenantId, "workspace:read", async (tx, _tenant, _role, access) => {
      if (access !== "owner" && access !== "admin") throw new StopWriting();
      const run = await lockConversation(tx, key) && await lockRun(tx, key);
      // A lapsed lease means a follow-up may already have been accepted, so a stalled writer never writes again.
      if (!run || run.status !== "running" || run.leaseToken !== leaseToken || run.leaseExpired) throw new StopWriting();
      await work(tx);
      if (run.cancelRequested) abort.abort("cancelled");
    })).catch(error => {
      failure ??= error;
      abort.abort("stopped");
    });
    return writes;
  };
  const flush = () => {
    const text = pending;
    pending = "";
    return write(async tx => {
      sequence = await appendEvents(tx, key, sequence, splitUtf8(text).map(piece => ({ type: "text" as const, text: piece })));
      await tx.update(aiRuns).set({ leaseExpiresAt: sql`clock_timestamp() + ${RUN_LEASE_SECONDS} * interval '1 second'` }).where(runWhere(key));
    });
  };
  const heartbeat = setInterval(() => void flush(), HEARTBEAT_MS);
  // Text reaches readers within FLUSH_MS of arriving, or at once when a large chunk has built up.
  let flushTimer: ReturnType<typeof setTimeout> | undefined;
  const scheduleFlush = () => {
    if (utf8.encode(pending).byteLength >= FLUSH_BYTES) {
      clearTimeout(flushTimer);
      flushTimer = undefined;
      void flush();
    } else flushTimer ??= setTimeout(() => { flushTimer = undefined; void flush(); }, FLUSH_MS);
  };

  let finish: { usage?: ModelUsage } | undefined;
  let errorCode: string | undefined;
  let reply = "";
  try {
    for await (const event of runModel(models.configuration, { messages, streaming: true, signal: abort.signal })) {
      if (event.type === "text") {
        pending += event.text;
        reply += event.text;
        scheduleFlush();
      } else if (event.type === "finish") {
        finish = { usage: event.usage };
      } else if (event.type === "error") {
        errorCode = event.code;
      }
      // Structured values and tool proposals are not requested by plain runs; the runtime refuses them.
    }
  } finally {
    clearInterval(heartbeat);
    clearTimeout(flushTimer);
  }
  await writes;

  if (!failure) {
    await write(async tx => {
      sequence = await appendEvents(tx, key, sequence, splitUtf8(pending).map(piece => ({ type: "text" as const, text: piece })));
      if (finish && reply === "") {
        // An empty answer is not stored: an assistant message with no text would break later prompts. Usage is still charged.
        await endRun(tx, key, { status: "failed", code: "empty_answer" }, finish.usage ?? null);
      } else if (finish) {
        const [latest] = await tx.select({ position: aiMessages.position }).from(aiMessages).where(and(eq(aiMessages.tenantId, key.tenantId),
          eq(aiMessages.ownerId, key.ownerId), eq(aiMessages.conversationId, key.conversationId))).orderBy(desc(aiMessages.position)).limit(1);
        const { rows: [{ id: replyId }] } = await tx.execute<{ id: string }>(sql`
          insert into ${aiMessages} (tenant_id, owner_id, conversation_id, position, role)
          values (${key.tenantId}, ${key.ownerId}, ${key.conversationId}, ${(latest?.position ?? 0) + 1}, 'assistant')
          returning id`);
        let position = 1;
        for (const piece of splitUtf8(reply)) {
          await tx.execute(sql`
            insert into ${aiMessageParts} (tenant_id, owner_id, conversation_id, message_id, position, kind, text)
            values (${key.tenantId}, ${key.ownerId}, ${key.conversationId}, ${replyId}, ${position}, 'text', ${piece})`);
          position += 1;
        }
        sequence = await appendEvents(tx, key, sequence, [{ type: "finish" }]);
        await tx.update(aiRuns).set({ status: "succeeded", replyMessageId: replyId }).where(runWhere(key));
        await tx.update(aiConversations).set({ updatedAt: sql`clock_timestamp()` }).where(and(eq(aiConversations.tenantId, key.tenantId),
          eq(aiConversations.ownerId, key.ownerId), eq(aiConversations.id, key.conversationId)));
        await settleAssistantUsage(tx, key, { ...attempt(key), status: "succeeded", actual: finish.usage ?? null, releaseSlot: true });
      } else {
        const code = errorCode ?? "provider_error";
        // These refusals happen before any model call, so nothing was used: settle at zero instead of holding the reservation.
        const unused = reply === "" && refusedBeforeCall.has(code) ? { inputTokens: 0, outputTokens: 0 } : null;
        await endRun(tx, key, code === "cancelled" ? { status: "cancelled" } : { status: "failed", code }, unused);
      }
    });
  }
  if (failure) {
    // The run can no longer be written (access removed, lease lost or a database error). Free the person's usage slot; the run
    // itself is ended by its new owner or as interrupted once its lease lapses.
    await withTenant(db, key.ownerId, key.tenantId, "workspace:read", async tx => {
      await releaseAssistantSlot(tx, key, attempt(key));
      await settleAssistantUsage(tx, key, { ...attempt(key), status: "failed", actual: finish?.usage ?? null });
    }).catch(() => undefined);
  }
}

/** Asks a running run to stop, or cancels a queued one. Finished runs are left as they are. */
export function cancelRun(db: Database, actor: string, workspace: string, rawIds: { conversationId: string; runId: string }) {
  const { conversationId, runId } = ids.parse(rawIds);
  return withAssistantMember(db, actor, workspace, async (tx, tenantId) => {
    const key = { tenantId, ownerId: actor, conversationId, runId };
    const run = await lockConversation(tx, key) && await lockRun(tx, key);
    if (!run) throw notFound();
    // A queued run, or a running one whose writer has stopped (lease lapsed), is cancelled at once.
    if (run.status === "queued" || (run.status === "running" && run.leaseExpired)) {
      await endRun(tx, key, { status: "cancelled" });
      return { status: "cancelled" as const };
    }
    if (run.status === "running" && !run.cancelRequested) {
      await tx.update(aiRuns).set({ cancelRequestedAt: sql`clock_timestamp()` }).where(runWhere(key));
    }
    return { status: run.status };
  });
}

type Poll = { events: Wire[]; done: boolean; queued: boolean };

/** One read: re-checks access, ends a run whose writer has stopped, and returns the events after `after`. */
function poll(db: Database, actor: string, workspace: string, ids: { conversationId: string; runId: string }, after: number) {
  return withAssistantMember(db, actor, workspace, async (tx, tenantId): Promise<Poll> => {
    const key = { tenantId, ownerId: actor, ...ids };
    let run = await lockConversation(tx, key) && await lockRun(tx, key);
    if (!run) throw notFound();
    if (run.status === "running" && run.leaseExpired) {
      await endRun(tx, key, { status: "failed", code: "interrupted" });
      run = await lockRun(tx, key);
    }
    const rows = await tx.select({ sequence: aiRunEvents.sequence, type: aiRunEvents.type, text: aiRunEvents.text, code: aiRunEvents.code })
      .from(aiRunEvents).where(and(eq(aiRunEvents.tenantId, tenantId), eq(aiRunEvents.ownerId, actor),
        eq(aiRunEvents.conversationId, ids.conversationId), eq(aiRunEvents.runId, ids.runId), gt(aiRunEvents.sequence, after)))
      .orderBy(asc(aiRunEvents.sequence)).limit(200);
    const events: Wire[] = rows.map(row => row.type === "text" ? { sequence: row.sequence, type: "text", text: row.text! }
      : row.type === "finish" ? { sequence: row.sequence, type: "finish", messageId: run!.replyMessageId }
      : { sequence: row.sequence, type: "error", code: row.code! });
    return { events, done: events.some(event => event.type === "finish" || event.type === "error"), queued: run!.status === "queued" };
  });
}

const streamHeaders = {
  "Cache-Control": "private, no-store", "Content-Type": "application/x-ndjson; charset=utf-8", "X-Accel-Buffering": "no",
};

/**
 * Streams a run's events as newline-delimited JSON, starting after the given sequence (-1 for the beginning). The first read
 * happens before the response, so access errors keep their status. The stream ends at the terminal event, with a status line
 * for a run that has not been started, or with a pending line after 150 seconds so the client reconnects from that point.
 */
export async function streamRun(db: Database, actor: string, workspace: string, rawIds: { conversationId: string; runId: string },
  query: unknown, signal?: AbortSignal) {
  const runIds = ids.parse(rawIds);
  let after = afterInput.parse(query).after ?? -1;
  const first = await poll(db, actor, workspace, runIds, after);
  const encoder = new TextEncoder();
  const deadline = Date.now() + TAIL_MS;
  let closed = false;
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (line: Wire) => controller.enqueue(encoder.encode(JSON.stringify(line) + "\n"));
      try {
        for (let batch = first; ;) {
          for (const event of batch.events) {
            send(event);
            if ("sequence" in event) after = event.sequence;
          }
          if (batch.done) break;
          if (batch.queued) { send({ type: "status", status: "queued" }); break; }
          if (closed || signal?.aborted) return;
          if (Date.now() >= deadline) { send({ type: "pending", after }); break; }
          await new Promise(resolve => setTimeout(resolve, POLL_MS));
          if (closed || signal?.aborted) return;
          batch = await poll(db, actor, workspace, runIds, after);
        }
        controller.close();
      } catch {
        // Access lost or a read failed mid-stream: end the stream; the client reconnects and gets the current status.
        if (!closed) controller.close();
      }
    },
    cancel() { closed = true; },
  });
  return new Response(stream, { headers: streamHeaders });
}
