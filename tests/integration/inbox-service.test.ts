import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { changeConversation, changeNotes, conversationNotes, ingestMailThreads, listConversations, listDrafts, saveDraft, syncInbox } from "../../src/server/inbox/service";
import { listInbox } from "../../src/server/social/inbox-read";
import { FakeProvider } from "../../src/server/social/fake-provider";
import { useKeyProvider } from "../../src/server/connect-key-provider";
import { testDatabase } from "../database";
import { CANARY, depsFor, linkFixtureAccount, noNetwork, seedPeople, useTestKeys } from "./social-layer-fixture";

vi.mock("server-only", () => ({}));
let f: Awaited<ReturnType<typeof testDatabase>>;
let people: Awaited<ReturnType<typeof seedPeople>>;
let network: ReturnType<typeof noNetwork>;
const mailbox = randomUUID();
const provider = new FakeProvider({ validSecret: CANARY, accounts: [{ accountRef: "facebook", platform: "facebook", displayName: "facebook" }] });
const deps = depsFor(provider);
const t0 = new Date("2026-12-18T09:00:00Z").getTime();
const list = (body: unknown = {}, user = people.owner) => listConversations(f.db, user, people.tenant, body, new Date("2026-12-18T12:00:00Z"));
const mailRef = (n: number) => `thread-${n}`;

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  people = await seedPeople(f, "ibx", "example.invalid");
  useTestKeys(); network = noNetwork();
  await linkFixtureAccount(f.db, people.owner, people.tenant, provider.accounts[0], provider);
  provider.inboxEntries = [
    { accountRef: "facebook", kind: "dm", ref: "dm-1", title: "Live title", preview: "live-body-never-stored", activityAt: new Date(t0 + 60_000) },
    { accountRef: "facebook", kind: "comment", ref: "c-1", title: "Live title", preview: "live-body-never-stored", activityAt: new Date(t0 + 120_000) },
  ];
  await listInbox(f.db, people.owner, people.tenant, {}, deps); // discovers the social items
  await f.admin.query("insert into office_connections(tenant_id,id,owner_user_id,kind,provider,external_account_ref) values ($1,$2,$3,'mail','fake','fixture')", [people.tenant, mailbox, people.owner]);
  const page = randomUUID(), contact = randomUUID();
  await f.admin.query("insert into bio_pages(id,tenant_id,handle,draft,created_by) values ($1,$2,'ibx-page','{}'::jsonb,$3)", [page, people.tenant, people.owner]);
  await f.admin.query("insert into contacts(tenant_id,id,name) values ($1,$2,'Synthetic Person')", [people.tenant, contact]);
  await f.admin.query(
    `insert into bio_messages(tenant_id,id,page_id,contact_id,name,email,body,notice,request_hash,created_contact,created_at,expires_at)
     values ($1,$2,$3,$4,'Synthetic Person','person@example.invalid',$5,'notice',$6,true,$7,$8)`,
    [people.tenant, randomUUID(), page, contact, `${"long form body ".repeat(30)}`, "a".repeat(64), new Date(t0 + 180_000), new Date(t0 + 86_400_000 * 30)]);
}, 180_000);
afterAll(async () => { network?.mockRestore(); useKeyProvider(null); await f?.close(); });

it("indexes social conversations and form messages, never a body", async () => {
  await syncInbox(f.db, people.owner, people.tenant);
  await syncInbox(f.db, people.owner, people.tenant); // idempotent
  const all = (await list()).items;
  expect(all.map((item) => item.source).sort()).toEqual(["form", "social", "social"]);
  const form = all.find((item) => item.source === "form")!;
  expect(form.preview!.length).toBeLessThanOrEqual(160);
  expect(form.replyOptions.map((option) => option.mode)).toEqual(["note"]);
  expect(JSON.stringify(all)).not.toContain("live-body-never-stored");
  const social = all.filter((item) => item.source === "social");
  expect(social.every((item) => item.platform === "facebook" && item.unread)).toBe(true);
  expect(social.find((item) => item.kind === "comment")!.replyOptions.map((option) => option.mode)).toEqual(["public", "private", "note"]);
});

it("keeps connected-mailbox threads with their owner, even from another admin", async () => {
  await ingestMailThreads(f.db, people.owner, people.tenant, { connectionId: mailbox, threads: [
    { ref: mailRef(1), subject: "Question about Sunday", preview: "p".repeat(500), activityAt: new Date(t0 + 240_000).toISOString() },
    { ref: mailRef(2), subject: "Second", activityAt: new Date(t0 + 300_000).toISOString() },
  ] });
  const mine = (await list({ tab: "email" })).items;
  expect(mine.map((item) => item.subject)).toEqual(["Second", "Question about Sunday"]);
  expect(mine[1].preview).toHaveLength(160);
  expect((await list({ tab: "email" }, people.admin)).items).toEqual([]);
  expect((await list({}, people.admin)).items.some((item) => item.source === "email")).toBe(false);
  // Another admin cannot ingest into, or name, someone else's mailbox.
  await expect(ingestMailThreads(f.db, people.admin, people.tenant, { connectionId: mailbox, threads: [{ ref: "x" }] })).rejects.toMatchObject({ status: 404 });
  await expect(changeConversation(f.db, people.admin, people.tenant, mine[0].id, { version: 1, change: { action: "star", value: true } })).rejects.toMatchObject({ status: 404 });
});

it("denies members and viewers, and other ministries, with the neutral answer", async () => {
  for (const user of [people.member, people.viewer]) await expect(list({}, user)).rejects.toMatchObject({ status: 404 });
  await expect(listConversations(f.db, people.outsider, people.tenant, {})).rejects.toMatchObject({ status: 404 });
  expect((await listConversations(f.db, people.outsider, people.other, {})).items).toEqual([]);
});

it("pages with a keyset cursor and filters by tab and folder", async () => {
  const first = await list({ limit: 2 });
  expect(first.items).toHaveLength(2);
  expect(first.next).not.toBeNull();
  const second = await list({ limit: 2, cursor: first.next! });
  const third = await list({ limit: 2, cursor: second.next! });
  const paged = [...first.items, ...second.items, ...third.items].map((item) => item.id);
  expect(paged).toHaveLength(5);
  expect(new Set(paged).size).toBe(5);
  expect(third.next).toBeNull();
  expect((await list({ tab: "social" })).items.every((item) => item.channel === "social")).toBe(true);
  expect((await list({ folder: "comments" })).items.map((item) => item.kind)).toEqual(["comment"]);
  expect((await list({ tab: "team" })).items).toEqual([]);
  await expect(list({ cursor: "not-a-cursor" })).rejects.toMatchObject({ status: 422 });
});

it("stars, reads and unreads per person, and versions shared state", async () => {
  const item = (await list({ tab: "email" })).items[0];
  await changeConversation(f.db, people.owner, people.tenant, item.id, { version: item.version, change: { action: "star", value: true } });
  expect((await list({ folder: "starred" })).items.map((i) => i.id)).toEqual([item.id]);
  await changeConversation(f.db, people.owner, people.tenant, item.id, { version: item.version, change: { action: "read" } });
  expect((await list({ folder: "unread", tab: "email" })).items.map((i) => i.id)).not.toContain(item.id);
  await changeConversation(f.db, people.owner, people.tenant, item.id, { version: item.version, change: { action: "unread" } });
  expect((await list({ folder: "unread", tab: "email" })).items.map((i) => i.id)).toContain(item.id);
  // Assign (self only for mail), snooze, done: each bumps the version, and a stale version is refused.
  const assigned = await changeConversation(f.db, people.owner, people.tenant, item.id, { version: item.version, change: { action: "assign", assigneeId: people.owner } }) as { version: number };
  expect(assigned.version).toBe(item.version + 1);
  await expect(changeConversation(f.db, people.owner, people.tenant, item.id, { version: item.version, change: { action: "status", value: "done" } })).rejects.toMatchObject({ status: 409 });
  await expect(changeConversation(f.db, people.owner, people.tenant, item.id, { version: assigned.version, change: { action: "assign", assigneeId: people.admin } })).rejects.toMatchObject({ status: 422 });
  expect((await list({ folder: "assigned_to_me", tab: "email" })).items.map((i) => i.id)).toEqual([item.id]);
  const snoozed = await changeConversation(f.db, people.owner, people.tenant, item.id, { version: assigned.version, change: { action: "snooze", until: "2026-12-20T00:00:00Z" } }) as { version: number };
  expect((await list({ tab: "email" })).items.map((i) => i.id)).not.toContain(item.id);
  expect((await list({ folder: "snoozed", tab: "email" })).items.map((i) => i.id)).toEqual([item.id]);
  await changeConversation(f.db, people.owner, people.tenant, item.id, { version: snoozed.version, change: { action: "status", value: "done" } });
  expect((await list({ folder: "done", tab: "email" })).items).toEqual([]); // still snoozed
});

it("changes social state through the existing social service, in one source of truth", async () => {
  const social = (await list({ tab: "social" })).items.find((i) => i.kind === "dm")!;
  await changeConversation(f.db, people.owner, people.tenant, social.id, { version: social.version, change: { action: "star", value: true } }, deps);
  const after = (await list({ folder: "starred", tab: "social" })).items;
  expect(after.map((i) => i.id)).toEqual([social.id]);
  const { rows } = await f.admin.query("select starred, version from social_inbox_items where id=(select social_item_id from inbox_conversations where id=$1)", [social.id]);
  expect(rows[0]).toMatchObject({ starred: true, version: social.version + 1 });
  await changeConversation(f.db, people.owner, people.tenant, social.id, { version: social.version + 1, change: { action: "read" } }, deps);
  expect((await list({ folder: "unread", tab: "social" })).items.map((i) => i.id)).not.toContain(social.id);
});

it("keeps internal notes in Harvest and author-only to delete, and drafts private", async () => {
  const form = (await list()).items.find((i) => i.source === "form")!;
  const created = await changeNotes(f.db, people.owner, people.tenant, form.id, { action: "create", note: "Call back Tuesday" }) as { id: string };
  expect(((await conversationNotes(f.db, people.owner, people.tenant, form.id)) as { notes: { note: string }[] }).notes.map((n) => n.note)).toEqual(["Call back Tuesday"]);
  await expect(changeNotes(f.db, people.admin, people.tenant, form.id, { action: "delete", noteId: created.id })).rejects.toMatchObject({ status: 404 });
  await changeNotes(f.db, people.owner, people.tenant, form.id, { action: "delete", noteId: created.id });
  await saveDraft(f.db, people.owner, people.tenant, { conversationId: form.id, mode: "note", body: "Draft one" });
  await saveDraft(f.db, people.owner, people.tenant, { conversationId: form.id, mode: "note", body: "Draft two" });
  await saveDraft(f.db, people.owner, people.tenant, { conversationId: null, mode: "compose", channel: "email", recipient: "a@example.invalid", subject: "Hi", body: "Hello" });
  const drafts = (await listDrafts(f.db, people.owner, people.tenant)).drafts;
  expect(drafts.map((d) => d.body).sort()).toEqual(["Draft two", "Hello"]);
  expect((await listDrafts(f.db, people.admin, people.tenant)).drafts).toEqual([]);
  await saveDraft(f.db, people.owner, people.tenant, { conversationId: form.id, mode: "note", body: "  " });
  expect((await listDrafts(f.db, people.owner, people.tenant)).drafts).toHaveLength(1);
  await expect(saveDraft(f.db, people.owner, people.tenant, { conversationId: null, mode: "email", body: "x" })).rejects.toBeTruthy();
});
