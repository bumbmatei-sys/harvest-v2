import { sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/client";
import { chatBody, chatRevision } from "../lib/chat";
import { communitySlug } from "./communities";
import type { ChatResult } from "./community-chat";
import { withUser } from "./tenancy";

const userId = z.string().min(1).max(200);
const status = z.enum(["open", "closed"]);
const listInput = z.object({
  scope: z.enum(["mine", "inbox"]).default("mine"),
  status: status.default("open"),
  beforeAt: z.iso.datetime({ offset: true }).optional(),
  beforeId: z.uuid().optional(),
}).strict().refine(input => Boolean(input.beforeAt) === Boolean(input.beforeId));

const updateInput = z.discriminatedUnion("action", [
  z.object({ action: z.literal("update"), id: z.uuid(), status: status.optional(), assignedTo: userId.nullable().optional() }).strict(),
  z.object({ action: z.literal("read"), id: z.uuid(), upTo: chatRevision }).strict(),
  z.object({ action: z.literal("permission"), userId, enabled: z.boolean() }).strict(),
]).refine(input => input.action !== "update" || input.status !== undefined || input.assignedTo !== undefined);

async function operate(db: Database, user: string, slug: string, action: string, id: string | null, input: unknown): Promise<ChatResult> {
  const name = communitySlug.parse(slug);
  return withUser(db, user, async (tx) => {
    const { rows: [row] } = await tx.execute<{ result: ChatResult }>(sql`
      select public.community_support_operate(${name}, ${action}, ${id}::uuid, ${JSON.stringify(input)}::jsonb) as result`);
    return row.result;
  });
}

export function listSupport(db: Database, user: string, slug: string, query: URLSearchParams) {
  return operate(db, user, slug, "list", null, listInput.parse(Object.fromEntries(query)));
}

export function openSupport(db: Database, user: string, slug: string) {
  return operate(db, user, slug, "open", null, {});
}

export function changeSupport(db: Database, user: string, slug: string, raw: unknown) {
  const input = updateInput.parse(raw);
  return operate(db, user, slug, input.action, "id" in input ? input.id : null, input);
}

export function sendSupport(db: Database, user: string, slug: string, id: string, raw: unknown) {
  const input = z.object({ body: chatBody, clientId: z.uuid() }).strict().parse(raw);
  return operate(db, user, slug, "send", z.uuid().parse(id), input);
}
