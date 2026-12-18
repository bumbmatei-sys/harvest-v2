import { randomUUID } from "node:crypto";
import { expect } from "vitest";
import { inboxConversations, inboxDrafts, inboxNotes, inboxUserState } from "@/db/schema";
import { areaCases, permit, type MatrixCase, type MatrixFixture } from "./cases";
import type { Actor } from "./fixture";

const read = permit("inbox:read", 404);
const write = permit("inbox:write", 404);
// Mail ingest needs the inbox and the caller's own mailbox connection (Office), which only an owner or admin holds with the inbox.
const mail = { ...write, allowedFor: (actor: Actor) => actor.label === "owner" || actor.label === "admin" };
const tables = [inboxConversations, inboxUserState, inboxNotes, inboxDrafts] as const;
const marker = "Synthetic inbox subject";

export async function seedInbox({ admin, people }: MatrixFixture) {
  // One mailbox conversation in the other ministry: it must never appear in, or change, an answer for this one.
  const connection = randomUUID(), conversation = randomUUID();
  await admin.query("insert into office_connections(tenant_id,id,owner_user_id,kind,provider,external_account_ref) values ($1,$2,$3,'mail','fake','foreign')", [people.other, connection, people.outsider]);
  await admin.query(`insert into inbox_conversations(tenant_id,id,source,source_ref,owner_user_id,channel,kind,subject,office_connection_id)
    values ($1,$2,'email','foreign',$3,'email','thread','Synthetic other ministry subject',$4)`, [people.other, conversation, people.outsider, connection]);
  return { foreign: conversation };
}
type Records = Awaited<ReturnType<typeof seedInbox>>;

/** The caller's own mailbox and one conversation in it, so a permitted caller always has a row only they can see. */
async function mine({ admin, people }: MatrixFixture, actor: Actor) {
  if (!actor.user) return { connection: randomUUID(), conversation: randomUUID() };
  const existing = await admin.query("select id, office_connection_id from inbox_conversations where tenant_id=$1 and owner_user_id=$2 and source_ref=$3", [people.tenant, actor.user, `matrix-${actor.user}`]);
  if (existing.rows[0]) return { connection: existing.rows[0].office_connection_id as string, conversation: existing.rows[0].id as string };
  const connection = randomUUID(), conversation = randomUUID();
  const made = await admin.query(`insert into office_connections(tenant_id,id,owner_user_id,kind,provider,external_account_ref)
    select $1,$2,$3,'mail','fake',$4 where exists (select 1 from workspace_members where tenant_id=$1 and user_id=$3)`, [people.tenant, connection, actor.user, `matrix-${actor.user}`]);
  if (!made.rowCount) return { connection, conversation };
  await admin.query(`insert into inbox_conversations(tenant_id,id,source,source_ref,owner_user_id,channel,kind,subject,office_connection_id)
    values ($1,$2,'email',$6,$3,'email','thread',$4,$5)`, [people.tenant, conversation, actor.user, marker, connection, `matrix-${actor.user}`]);
  return { connection, conversation };
}
const own = async (fixture: MatrixFixture, records: Records, actor: Actor) => {
  const { conversation } = await mine(fixture, actor);
  return { params: { id: conversation }, excluded: [records.foreign] };
};
const foreignConversation = (records: Records) => ({ foreign: { id: records.foreign }, missing: { id: randomUUID() } });

export const inboxCases = areaCases<Records>("", [
  { path: "/inbox", method: "POST", ...read, tables, prepare: async (fixture, records, actor) => { await mine(fixture, actor); return { body: { tab: "email" }, excluded: [records.foreign] }; },
    verify: (text) => expect(text).toContain(marker) },
  { path: "/inbox/sync", method: "POST", ...write, tables, prepare: (_, records) => ({ excluded: [records.foreign] }) },
  { path: "/inbox/mail", method: "POST", ...mail, tables, prepare: async (fixture, records, actor) => {
    const { connection } = await mine(fixture, actor);
    return { body: { connectionId: connection, threads: [{ ref: "matrix-thread", subject: marker }] }, excluded: [records.foreign] };
  } },
  { path: "/inbox/conversations/[id]", method: "PATCH", ...write, tables, prepare: async (fixture, records, actor) => ({ ...(await own(fixture, records, actor)), body: { version: 1, change: { action: "star", value: true } } }) },
  { path: "/inbox/conversations/[id]/notes", method: "GET", ...read, tables, prepare: own, foreign: foreignConversation },
  { path: "/inbox/conversations/[id]/notes", method: "POST", ...write, tables, prepare: async (fixture, records, actor) => ({ ...(await own(fixture, records, actor)), body: { action: "create", note: "Synthetic internal note" } }) },
  { path: "/inbox/drafts", method: "GET", ...read, tables, prepare: (_, records) => ({ excluded: [records.foreign] }) },
  { path: "/inbox/drafts", method: "POST", ...write, tables, prepare: () => ({ body: { conversationId: null, mode: "compose", channel: "email", recipient: "a@example.invalid", subject: "Synthetic", body: "Synthetic draft" } }) },
] satisfies MatrixCase<Records>[]);
