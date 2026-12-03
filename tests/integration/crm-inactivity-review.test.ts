import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";
import { users } from "../../src/db/schema";
import { changeMemberAccess } from "../../src/server/access";
import { createContact, eraseContact } from "../../src/server/contacts";
import { listInactiveContacts } from "../../src/server/crm-inactivity";
import { createNote } from "../../src/server/crm-tasks";
import { testDatabase } from "../database";
import { seedPeople } from "./social-layer-fixture";

// Founder decision 1 Dec 2026: CRM people are kept until the ministry erases them; every live contact with no activity for
// 24 months is flagged for review (not only Connect-verified ones). Nothing is deleted by the rule.
let f: Awaited<ReturnType<typeof testDatabase>>;
let p: Awaited<ReturnType<typeof seedPeople>>;
const collaborator = "inactivity-collaborator";
const sweep = async () => (await f.workerPool.query("select public.retention_run_rule('verified_contact_review') as result")).rows[0].result;
const reviews = async (tenant: string) => (await f.admin.query(
  "select contact_id, verified_at, review_due, flagged_at from retention_contact_reviews where tenant_id=$1 order by contact_id", [tenant])).rows;
const seedInactive = async (tenant: string, name: string, months: number) => {
  const id = randomUUID();
  await f.admin.query(`insert into contacts(tenant_id,id,name,created_at,updated_at) values ($1,$2,$3,now()-make_interval(months => $4),now()-make_interval(months => $4))`,
    [tenant, id, name, months]);
  return id;
};
const contactCount = async () => Number((await f.admin.query("select count(*) from contacts")).rows[0].count);
const audits = async () => (await f.admin.query("select actor_id, target_id, metadata from audit_logs where action='contact.inactivity_review.read' order by created_at, id")).rows;

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  p = await seedPeople(f, "inactivity", "example.invalid");
  await f.db.insert(users).values({ id: collaborator, name: "Inactivity collaborator", email: "inactivity-collaborator@example.invalid", emailVerified: true });
  await f.admin.query("insert into workspace_members (tenant_id,user_id,role_id) values ($1,$2,'viewer')", [p.tenant, collaborator]);
  await changeMemberAccess(f.db, p.owner, p.tenant, { userId: collaborator, role: "collaborator", grants: { crm: "manage" } });
}, 120_000);
afterAll(async () => { await f?.close(); });

it("tracks every new live contact, from the app and from direct inserts, without verification", async () => {
  const person = await createContact(f.db, p.owner, p.tenant, { name: "Synthetic new person", email: "new-person@example.invalid" });
  const direct = await seedInactive(p.tenant, "Synthetic direct insert", 1);
  const rows = await reviews(p.tenant);
  expect(rows).toEqual(expect.arrayContaining([
    { contact_id: person.id, verified_at: null, review_due: false, flagged_at: null },
    { contact_id: direct, verified_at: null, review_due: false, flagged_at: null },
  ]));
  // Bulk inserts (one statement, many rows) are tracked too.
  await f.admin.query(`insert into contacts(tenant_id,name) select $1, 'Synthetic bulk '||n from generate_series(1,3) n`, [p.tenant]);
  const live = Number((await f.admin.query("select count(*) from contacts where tenant_id=$1 and erased_at is null", [p.tenant])).rows[0].count);
  expect(await reviews(p.tenant)).toHaveLength(live);
  // The insert trigger hands the caller's app.* flags back unchanged.
  const client = await f.admin.connect();
  try {
    await client.query("begin");
    await client.query("select set_config('app.tenant_id',$1,true), set_config('app.nl02_tenant',$1,true), set_config('app.retention_jobs','',true)", [p.tenant]);
    await client.query("insert into contacts(tenant_id,name) values ($1,'Synthetic flags')", [p.tenant]);
    const { rows: [flags] } = await client.query("select current_setting('app.tenant_id') t, current_setting('app.nl02_tenant') n, current_setting('app.retention_jobs') r");
    expect(flags).toEqual({ t: p.tenant, n: p.tenant, r: "" });
  } finally { await client.query("rollback"); client.release(); }
});

it("flags non-verified contacts inactive 24 months, lists them oldest first for owners and admins, and deletes nothing", async () => {
  const older = await seedInactive(p.tenant, "Synthetic oldest", 30);
  const old = await seedInactive(p.tenant, "Synthetic old", 25);
  const recent = await seedInactive(p.tenant, "Synthetic recent", 23);
  // Due is computed when the list is read, so it does not wait for a sweep; the flagged-since date does.
  const early = await listInactiveContacts(f.db, p.owner, p.tenant, null);
  expect(early.contacts.map(c => [c.id, c.flaggedAt])).toEqual([[older, null], [old, null]]);
  const before = await contactCount();
  expect(await sweep()).toMatchObject({ deleted: 0, anonymised: 0, flagged: 2, errorCode: null });
  expect(await contactCount()).toBe(before);
  const flagged = (await reviews(p.tenant)).filter(row => row.review_due);
  expect(flagged.map(row => row.contact_id).sort()).toEqual([older, old].sort());
  for (const row of flagged) { expect(row.verified_at).toBeNull(); expect(row.flagged_at).toBeInstanceOf(Date); }
  expect((await reviews(p.tenant)).find(row => row.contact_id === recent)).toMatchObject({ review_due: false, flagged_at: null });

  for (const staff of [p.owner, p.admin]) {
    const result = await listInactiveContacts(f.db, staff, p.tenant, null);
    expect(result).toMatchObject({ total: 2, page: 1, hasMore: false });
    expect(result.contacts.map(c => c.id)).toEqual([older, old]);
    expect(Object.keys(result.contacts[0]).sort()).toEqual(["flaggedAt", "id", "lastActivityAt", "name"]);
    expect(result.contacts[0].name).toBe("Synthetic oldest");
    expect(new Date(result.contacts[0].lastActivityAt) < new Date(result.contacts[1].lastActivityAt)).toBe(true);
    expect(new Date(result.contacts[0].flaggedAt!).getTime()).toBeGreaterThan(Date.now() - 60_000);
  }
  // A second sweep keeps the flag and its start time.
  const stamp = (await reviews(p.tenant)).find(row => row.contact_id === older)!.flagged_at;
  expect(await sweep()).toMatchObject({ flagged: 0, errorCode: null });
  expect((await reviews(p.tenant)).find(row => row.contact_id === older)!.flagged_at).toEqual(stamp);
});

it("drops a person from the list as soon as there is activity, and the next sweep clears the flag", async () => {
  const quiet = await seedInactive(p.tenant, "Synthetic quiet", 26);
  await sweep();
  expect((await listInactiveContacts(f.db, p.owner, p.tenant, null)).contacts.map(c => c.id)).toContain(quiet);
  await createNote(f.db, p.owner, p.tenant, { body: "Synthetic activity", target: "person", targetId: quiet });
  expect((await listInactiveContacts(f.db, p.owner, p.tenant, null)).contacts.map(c => c.id)).not.toContain(quiet);
  expect((await reviews(p.tenant)).find(row => row.contact_id === quiet)).toMatchObject({ review_due: true });
  expect(await sweep()).toMatchObject({ deleted: 0, flagged: 0, errorCode: null });
  expect((await reviews(p.tenant)).find(row => row.contact_id === quiet)).toMatchObject({ review_due: false, flagged_at: null });
});

it("counts gifts, pledges, deals, volunteer roles, follow-up moves and linked DMs as activity in the sweep and the list alike", async () => {
  const person = { gift: await seedInactive(p.tenant, "Synthetic donor", 30), pledge: await seedInactive(p.tenant, "Synthetic pledger", 30),
    deal: await seedInactive(p.tenant, "Synthetic deal", 30), openRole: await seedInactive(p.tenant, "Synthetic open role", 30),
    endedRecently: await seedInactive(p.tenant, "Synthetic ended role", 30), endedLongAgo: await seedInactive(p.tenant, "Synthetic old role", 30),
    followUp: await seedInactive(p.tenant, "Synthetic follow-up", 30), message: await seedInactive(p.tenant, "Synthetic DM", 30) };
  // Orphan parents (ledger entry, campaign, pipeline, volunteer role, response, connection) are fine here: only the person link matters.
  const client = await f.admin.connect();
  try {
    await client.query("set session_replication_role = replica");
    await client.query("insert into giving_contact_links (tenant_id,entry_id,contact_id,created_by,created_at) values ($1,$2,$3,$4,now()-interval '1 month')",
      [p.tenant, randomUUID(), person.gift, p.owner]);
    await client.query(`insert into fundraising_pledges (tenant_id,fundraising_id,amount_cents,currency,contact_id,created_by,idempotency_key,fingerprint,created_at,updated_at)
      values ($1,$2,500,'USD',$3,$4,$5,'synthetic',now()-interval '3 months',now()-interval '3 months')`, [p.tenant, randomUUID(), person.pledge, p.owner, randomUUID()]);
    await client.query(`insert into opportunities (tenant_id,name,pipeline_id,stage_id,contact_id,created_by,created_at,updated_at,stage_changed_at)
      values ($1,'Synthetic deal',$2,$3,$4,$5,now()-interval '30 months',now()-interval '2 months',now()-interval '30 months')`, [p.tenant, randomUUID(), randomUUID(), person.deal, p.owner]);
    await client.query(`insert into volunteers (tenant_id,role_id,contact_id,start_date,end_date) values
      ($1,$2,$3,current_date-interval '5 years',null),($1,$2,$4,current_date-interval '5 years',current_date-interval '6 months'),
      ($1,$2,$5,current_date-interval '5 years',current_date-interval '3 years')`, [p.tenant, randomUUID(), person.openRole, person.endedRecently, person.endedLongAgo]);
    // A case opened long ago whose state moved last month, and a DM from last week linked to the person.
    await client.query(`insert into followup_cases (tenant_id,campaign_id,response_id,contact_id,state,created_at,updated_at,state_changed_at)
      values ($1,$2,$3,$4,'requested',now()-interval '30 months',now()-interval '30 months',now()-interval '1 month')`, [p.tenant, randomUUID(), randomUUID(), person.followUp]);
    await client.query(`insert into social_inbox_items (tenant_id,connection_id,provider_ref,kind,activity_at,contact_id)
      values ($1,$2,'synthetic-thread','dm',now()-interval '7 days',$3)`, [p.tenant, randomUUID(), person.message]);
  } finally { await client.query("set session_replication_role = origin"); client.release(); }
  await sweep();
  const due = new Set((await reviews(p.tenant)).filter(row => row.review_due).map(row => row.contact_id));
  const listed = new Set((await listInactiveContacts(f.db, p.owner, p.tenant, null)).contacts.map(c => c.id));
  for (const [kind, id] of Object.entries(person)) {
    const expected = kind === "endedLongAgo";
    expect([kind, due.has(id), listed.has(id)]).toEqual([kind, expected, expected]);
  }
});

it("never flags or lists an erased contact", async () => {
  const gone = await seedInactive(p.tenant, "Synthetic erased", 40);
  await sweep();
  expect((await reviews(p.tenant)).find(row => row.contact_id === gone)).toMatchObject({ review_due: true });
  await eraseContact(f.db, p.owner, p.tenant, gone);
  const rows = await reviews(p.tenant);
  expect(rows.find(row => row.contact_id === gone)).toBeUndefined();
  await sweep();
  const erasedIds = (await f.admin.query("select id from contacts where tenant_id=$1 and erased_at is not null", [p.tenant])).rows.map(row => row.id);
  expect(erasedIds.length).toBeGreaterThan(0);
  expect((await reviews(p.tenant)).filter(row => erasedIds.includes(row.contact_id))).toEqual([]);
  const listed = (await listInactiveContacts(f.db, p.owner, p.tenant, null)).contacts.map(c => c.id);
  expect(listed.filter(id => id === gone || erasedIds.includes(id))).toEqual([]);
});

it("gives members, viewers, collaborators and outsiders the same not-available answer", async () => {
  const answers = await Promise.all([p.member, p.viewer, collaborator, p.outsider].map(user =>
    listInactiveContacts(f.db, user, p.tenant, null).then(() => null, (error: { status: number; message: string }) => ({ status: error.status, message: error.message }))));
  expect(answers[0]).toMatchObject({ status: 404 });
  expect(answers).toEqual([answers[0], answers[0], answers[0], answers[0]]);
  // The database function refuses a non-owner/admin caller and a tenant other than the caller's own, whatever the app layer does.
  const asMember = async (user: string, tenant: string, scoped: string) => {
    const client = await f.pool.connect();
    try {
      await client.query("begin");
      await client.query("select set_config('app.user_id',$1,true), set_config('app.tenant_id',$2,true)", [user, scoped]);
      return await client.query("select * from public.crm_inactive_contacts($1,50,0)", [tenant]);
    } finally { await client.query("rollback"); client.release(); }
  };
  await expect(asMember(p.member, p.tenant, p.tenant)).rejects.toMatchObject({ code: "42501" });
  await expect(asMember(collaborator, p.tenant, p.tenant)).rejects.toMatchObject({ code: "42501" });
  await expect(asMember(p.owner, p.other, p.tenant)).rejects.toMatchObject({ code: "42501" });
  await expect(asMember(p.owner, p.other, p.other)).rejects.toMatchObject({ code: "42501" });
  await expect(f.pool.query("select * from retention_contact_reviews")).rejects.toMatchObject({ code: "42501" });
});

it("keeps each ministry's review list to its own people", async () => {
  const elsewhere = await seedInactive(p.other, "Synthetic other ministry", 30);
  await sweep();
  expect((await reviews(p.other)).find(row => row.contact_id === elsewhere)).toMatchObject({ review_due: true });
  expect((await listInactiveContacts(f.db, p.owner, p.tenant, null)).contacts.map(c => c.id)).not.toContain(elsewhere);
  expect((await listInactiveContacts(f.db, p.outsider, p.other, null)).contacts.map(c => c.id)).toEqual([elsewhere]);
});

it("pages by 50 and writes one count-only audit row per read", async () => {
  await f.admin.query(`insert into contacts(tenant_id,name,updated_at) select $1, 'Synthetic paged '||n, now()-interval '28 months' from generate_series(1,55) n`, [p.tenant]);
  await sweep();
  const auditsBefore = (await audits()).length;
  const first = await listInactiveContacts(f.db, p.admin, p.tenant, "1");
  const second = await listInactiveContacts(f.db, p.admin, p.tenant, "2");
  const beyond = await listInactiveContacts(f.db, p.admin, p.tenant, "9");
  expect(first.contacts).toHaveLength(50);
  expect(first).toMatchObject({ page: 1, hasMore: true });
  expect(second.total).toBe(first.total);
  expect(second.contacts).toHaveLength(first.total - 50);
  expect(second.hasMore).toBe(false);
  expect(new Set([...first.contacts, ...second.contacts].map(c => c.id)).size).toBe(first.total);
  expect(beyond).toMatchObject({ contacts: [], total: first.total, hasMore: false });
  const written = (await audits()).slice(auditsBefore);
  expect(written).toEqual([
    { actor_id: p.admin, target_id: null, metadata: { page: "1", returned: "50", total: String(first.total) } },
    { actor_id: p.admin, target_id: null, metadata: { page: "2", returned: String(first.total - 50), total: String(first.total) } },
    { actor_id: p.admin, target_id: null, metadata: { page: "9", returned: "0", total: String(first.total) } },
  ]);
  // Denied reads are not audited as list reads.
  await listInactiveContacts(f.db, p.member, p.tenant, null).catch(() => undefined);
  expect(await audits()).toHaveLength(auditsBefore + 3);
  expect(JSON.stringify(written)).not.toMatch(/Synthetic/);
});
