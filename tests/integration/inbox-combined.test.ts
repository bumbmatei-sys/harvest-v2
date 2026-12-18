import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { testDatabase } from "../database";
import { seedPeople } from "./social-layer-fixture";

let f: Awaited<ReturnType<typeof testDatabase>>;
let people: Awaited<ReturnType<typeof seedPeople>>;
const mailbox = randomUUID();
const as = <T>(user: string, tenant: string, run: (tx: Parameters<Parameters<typeof f.db.transaction>[0]>[0]) => Promise<T>) =>
  f.db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.user_id', ${user}, true), set_config('app.tenant_id', ${tenant}, true)`);
    return run(tx);
  });
const rejected = async (run: () => Promise<unknown>) => { let hit = false; try { await run(); } catch { hit = true; } expect(hit).toBe(true); };

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  people = await seedPeople(f, "inb", "example.invalid");
  // A legacy (unconnected) mailbox row is enough to own an email conversation.
  await f.admin.query(
    "insert into office_connections(tenant_id,id,owner_user_id,kind,provider,external_account_ref) values ($1,$2,$3,'mail','fake','fixture')",
    [people.tenant, mailbox, people.owner]);
}, 120_000);
afterAll(async () => { await f?.close(); });

const insertEmail = (tx: Parameters<Parameters<typeof as>[2]>[0], owner: string, ref: string, preview = "Short preview") => tx.execute(sql`
  insert into inbox_conversations(tenant_id,source,source_ref,owner_user_id,channel,kind,subject,preview,office_connection_id)
  values (${people.tenant},'email',${ref},${owner},'email','thread','Subject',${preview},${mailbox}) returning id`);

it("keeps a personal mailbox conversation visible to its owner alone, even among admins", async () => {
  const id = (await as(people.owner, people.tenant, (tx) => insertEmail(tx, people.owner, "t1"))).rows[0].id as string;
  expect((await as(people.owner, people.tenant, (tx) => tx.execute(sql`select id from inbox_conversations`))).rows).toHaveLength(1);
  // Another admin sees nothing, cannot update, and cannot attach notes or drafts to it.
  expect((await as(people.admin, people.tenant, (tx) => tx.execute(sql`select id from inbox_conversations`))).rows).toHaveLength(0);
  await rejected(() => as(people.admin, people.tenant, (tx) => tx.execute(sql`insert into inbox_notes(tenant_id,conversation_id,author_id,note) values (${people.tenant},${id},${people.admin},'x')`)));
  await rejected(() => as(people.admin, people.tenant, (tx) => tx.execute(sql`insert into inbox_drafts(tenant_id,user_id,conversation_id,mode,body) values (${people.tenant},${people.admin},${id},'email','x')`)));
  // Members below admin and other ministries see nothing.
  expect((await as(people.member, people.tenant, (tx) => tx.execute(sql`select id from inbox_conversations`))).rows).toHaveLength(0);
  expect((await as(people.outsider, people.other, (tx) => tx.execute(sql`select id from inbox_conversations`))).rows).toHaveLength(0);
});

it("limits the stored preview to 160 characters and rejects a body-sized preview", async () => {
  await rejected(() => as(people.owner, people.tenant, (tx) => insertEmail(tx, people.owner, "long", "x".repeat(161))));
  await as(people.owner, people.tenant, (tx) => insertEmail(tx, people.owner, "edge", "x".repeat(160)));
});

it("allows an email conversation to be assigned only to its mailbox owner", async () => {
  const id = (await as(people.owner, people.tenant, (tx) => insertEmail(tx, people.owner, "assign"))).rows[0].id as string;
  await rejected(() => as(people.owner, people.tenant, (tx) => tx.execute(sql`update inbox_conversations set assignee_id=${people.admin} where tenant_id=${people.tenant} and id=${id}`)));
  await as(people.owner, people.tenant, (tx) => tx.execute(sql`update inbox_conversations set assignee_id=${people.owner}, status='done', version=2 where tenant_id=${people.tenant} and id=${id}`));
});

it("keeps notes author-only to change, private drafts, and per-user state", async () => {
  const id = (await as(people.owner, people.tenant, (tx) => insertEmail(tx, people.owner, "notes"))).rows[0].id as string;
  await as(people.owner, people.tenant, async (tx) => {
    await tx.execute(sql`insert into inbox_notes(tenant_id,conversation_id,author_id,note) values (${people.tenant},${id},${people.owner},'Internal only')`);
    await tx.execute(sql`insert into inbox_drafts(tenant_id,user_id,conversation_id,mode,body) values (${people.tenant},${people.owner},${id},'email','Draft')`);
    await tx.execute(sql`insert into inbox_user_state(tenant_id,conversation_id,user_id,starred) values (${people.tenant},${id},${people.owner},true)`);
  });
  // A note cannot be written as someone else.
  await rejected(() => as(people.owner, people.tenant, (tx) => tx.execute(sql`insert into inbox_notes(tenant_id,conversation_id,author_id,note) values (${people.tenant},${id},${people.admin},'forged')`)));
  // The same user cannot create another user's state.
  await rejected(() => as(people.owner, people.tenant, (tx) => tx.execute(sql`insert into inbox_user_state(tenant_id,conversation_id,user_id) values (${people.tenant},${id},${people.admin})`)));
  // A compose draft needs no conversation; a conversation draft cannot be 'compose'.
  await as(people.owner, people.tenant, (tx) => tx.execute(sql`insert into inbox_drafts(tenant_id,user_id,mode,body,channel,recipient,subject) values (${people.tenant},${people.owner},'compose','Hi','email','a@example.invalid','Hello')`));
  await rejected(() => as(people.owner, people.tenant, (tx) => tx.execute(sql`insert into inbox_drafts(tenant_id,user_id,conversation_id,mode,body) values (${people.tenant},${people.owner},${id},'compose','x')`)));
});

it("deletes the index rows when the mailbox connection is removed", async () => {
  const connection = randomUUID();
  await f.admin.query("insert into office_connections(tenant_id,id,owner_user_id,kind,provider,external_account_ref) values ($1,$2,$3,'mail','fake','second')", [people.tenant, connection, people.owner]);
  await f.admin.query(
    `insert into inbox_conversations(tenant_id,id,source,source_ref,owner_user_id,channel,kind,office_connection_id)
     values ($1,$2,'email','gone',$3,'email','thread',$4)`, [people.tenant, randomUUID(), people.owner, connection]);
  await f.admin.query("delete from office_connections where tenant_id=$1 and id=$2", [people.tenant, connection]);
  const { rows } = await f.admin.query("select 1 from inbox_conversations where source_ref='gone'");
  expect(rows).toHaveLength(0);
});

it("adds the person's own drafts, notes and mailbox index to Download my data, and nobody else's", async () => {
  const mine = (await as(people.owner, people.tenant, (tx) => insertEmail(tx, people.owner, "export", "Export preview"))).rows[0].id as string;
  await as(people.owner, people.tenant, async (tx) => {
    await tx.execute(sql`insert into inbox_notes(tenant_id,conversation_id,author_id,note) values (${people.tenant},${mine},${people.owner},'Own export note')`);
    await tx.execute(sql`insert into inbox_drafts(tenant_id,user_id,conversation_id,mode,body) values (${people.tenant},${people.owner},${mine},'email','Own export draft')`);
  });
  const run = async (user: string) => (await f.db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.user_id', ${user}, true)`);
    return (await tx.execute<{ v: { outcome: string; data: Record<string, unknown[]> } }>(sql`select public.account_export() as v`)).rows[0].v;
  }));
  const own = await run(people.owner);
  expect(own.outcome).toBe("ok");
  expect(JSON.stringify(own.data.inboxDrafts)).toContain("Own export draft");
  expect(JSON.stringify(own.data.inboxNotes)).toContain("Own export note");
  expect(JSON.stringify(own.data.inboxMailIndex)).toContain("Export preview");
  const other = await run(people.admin);
  for (const key of ["inboxDrafts", "inboxNotes", "inboxMailIndex"]) expect(other.data[key]).toEqual([]);
  expect(own.data.account).toBeDefined();
});
