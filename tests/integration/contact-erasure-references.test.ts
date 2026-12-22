import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { testDatabase } from "../database";
import { users } from "../../src/db/schema";
import { eraseContact } from "../../src/server/contacts";
import { mergeContacts } from "../../src/server/crm-merge";
import { changeVolunteerRoster } from "../../src/server/volunteer-roster";
import { createWorkspace } from "../../src/server/workspaces";

// Erasing or merging a person changes their id (erasure re-keys it to a tombstone). Every table that points at a person must cope with that.
const owner = "er-owner";
let f: Awaited<ReturnType<typeof testDatabase>>, tenant: string, connection: string;
const day = (offset: number) => new Date(Date.parse(new Date().toISOString().slice(0, 10) + "T00:00:00Z") + offset * 86_400_000).toISOString().slice(0, 10);
const roster = (data: unknown) => changeVolunteerRoster(f.db, owner, tenant, data);
const person = async (name: string) => (await f.admin.query("insert into contacts(tenant_id,name) values($1,$2) returning id, version", [tenant, name])).rows[0] as { id: string; version: number };
const serve = async (roleId: string, contactId: string, note: string | null = null) => (await roster({ action: "volunteer", roleId, contactId, startDate: day(-10), note })).id as string;
const shiftFor = async (roleId: string) => (await roster({ action: "slot", roleId, title: "Synthetic shift", startsAt: `${day(5)}T10:00:00Z`, endsAt: `${day(5)}T11:00:00Z`, needed: 5 })).id as string;
const assign = (slotId: string, volunteerId: string) => roster({ action: "assign", slotId, volunteerId });
const rows = async (query: string, values: unknown[]) => (await f.admin.query(query, values)).rows;
const conversation = async (contactId: string) => (await rows("insert into social_inbox_items(tenant_id,connection_id,kind,provider_ref,contact_id) values ($1,$2,'dm',$3,$4) returning id", [tenant, connection, randomUUID(), contactId]))[0].id as string;
const merge = (source: { id: string; version: number }, target: { id: string; version: number }) => mergeContacts(f.db, owner, tenant, target.id, { sourceId: source.id, sourceVersion: source.version, targetVersion: target.version });

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  await f.db.insert(users).values([{ id: owner, name: owner, email: `${owner}@example.test`, emailVerified: true }]);
  tenant = (await createWorkspace(f.db, owner, "Erasure ministry", "church")).tenantId;
  // A seeded connection: the create guard (signed-in person) is for the app, not for this fixture.
  await f.admin.query("alter table social_connections disable trigger user");
  connection = (await rows("insert into social_connections (tenant_id, provider, platform, external_account_ref, credential_envelope, created_by) values ($1,'fake','instagram','er-account',$2,$3) returning id", [tenant, JSON.stringify({ version: 1, keyId: "k", binding: "b", iv: "i", tag: "t", ciphertext: "c" }), owner]))[0].id;
  await f.admin.query("alter table social_connections enable trigger user");
}, 120_000);
afterAll(async () => { await f?.close(); });

it("erases a person who serves in a team, leaving no name, note or shift that points back", async () => {
  const subject = await person("Synthetic volunteer");
  const team = (await roster({ action: "role", name: "Synthetic erasure team" })).id!;
  const record = await serve(team, subject.id, "Synthetic private note");
  const slot = await shiftFor(team);
  await assign(slot, record);
  const item = await conversation(subject.id);
  await expect(eraseContact(f.db, owner, tenant, subject.id)).resolves.toEqual({ erased: true });
  expect(await rows("select * from volunteers where tenant_id=$1 and role_id=$2", [tenant, team])).toEqual([]);
  expect(await rows("select * from volunteer_assignments where tenant_id=$1 and slot_id=$2", [tenant, slot])).toEqual([]);
  expect(await rows("select contact_id from social_inbox_items where id=$1", [item])).toEqual([{ contact_id: null }]);
  expect(JSON.stringify(await rows("select * from audit_logs where tenant_id=$1 and action like 'volunteers.%'", [tenant]))).not.toMatch(/Synthetic private note|Synthetic volunteer/);
});

it("moves team membership and coming shifts to the survivor of a merge without a second active record", async () => {
  const source = await person("Synthetic duplicate"), target = await person("Synthetic survivor");
  const both = (await roster({ action: "role", name: "Synthetic shared team" })).id!, only = (await roster({ action: "role", name: "Synthetic source team" })).id!;
  const sourceBoth = await serve(both, source.id), targetBoth = await serve(both, target.id), sourceOnly = await serve(only, source.id);
  const shared = await shiftFor(both), moved = await shiftFor(both), other = await shiftFor(only);
  await assign(shared, sourceBoth); await assign(shared, targetBoth); await assign(moved, sourceBoth); await assign(other, sourceOnly);
  const item = await conversation(source.id);
  await merge(source, target);
  const records = await rows("select id, role_id, contact_id from volunteers where tenant_id=$1 and role_id in ($2,$3)", [tenant, both, only]);
  expect(records.filter((row) => row.role_id === both)).toEqual([{ id: targetBoth, role_id: both, contact_id: target.id }]);
  expect(records.filter((row) => row.role_id === only)).toEqual([{ id: sourceOnly, role_id: only, contact_id: target.id }]);
  const assigned = await rows("select slot_id, volunteer_id from volunteer_assignments where tenant_id=$1 and slot_id in ($2,$3,$4)", [tenant, shared, moved, other]);
  expect(assigned).toHaveLength(3);
  expect(assigned).toEqual(expect.arrayContaining([{ slot_id: shared, volunteer_id: targetBoth }, { slot_id: moved, volunteer_id: targetBoth }, { slot_id: other, volunteer_id: sourceOnly }]));
  expect(await rows("select contact_id from social_inbox_items where id=$1", [item])).toEqual([{ contact_id: target.id }]);
});

it("keeps an ended record as the survivor's history", async () => {
  const source = await person("Synthetic former"), target = await person("Synthetic current");
  const team = (await roster({ action: "role", name: "Synthetic history team" })).id!;
  await rows("insert into volunteers(tenant_id,role_id,contact_id,start_date,end_date) values($1,$2,$3,$4,$5) returning id", [tenant, team, source.id, day(-30), day(-20)]);
  await serve(team, target.id);
  await merge(source, target);
  expect(await rows("select end_date::text as end from volunteers where tenant_id=$1 and role_id=$2 and contact_id=$3 order by end_date nulls last", [tenant, team, target.id])).toEqual([{ end: day(-20) }, { end: null }]);
});

// Every foreign key to a person that does not follow a new id by itself, with what clears or moves it before erasure re-keys the person. A new
// table that references contacts fails here until it either declares ON UPDATE CASCADE or is handled and listed.
const handledElsewhere: Record<string, string> = {
  "ads_leads.contact_id": "ads_contact_before_erase",
  "bio_messages.contact_id": "bio_contact_before_erase",
  "campaign_responses.contact_id": "erase_contact (connect_scrub_response)",
  "contact_company_links.contact_id": "erase_contact",
  "contact_consents.contact_id": "erase_contact",
  "contact_first_sources.contact_id": "contact_first_source_before_erase",
  "contact_form_sources.contact_id": "crm_form_source_before_erase",
  "contact_identifiers.contact_id": "erase_contact",
  "contact_source_events.contact_id": "contact_source_erased",
  "crm_associations.contact_id": "erase_contact",
  "crm_field_values.contact_id": "erase_contact",
  "crm_field_values.relation_contact_id": "erase_contact",
  "crm_form_responses.contact_id": "crm_form_contact_before_rekey",
  "crm_import_rows.contact_id": "erase_contact",
  "crm_notes.contact_id": "erase_contact",
  "crm_tasks.contact_id": "erase_contact",
  "followup_cases.contact_id": "removed with its response (hc13-follow-up-cases)",
  "fundraising_pledges.contact_id": "giving_contact_before_rekey",
  "giving_contact_links.contact_id": "giving_contact_before_rekey",
  "giving_receipt_numbers.contact_id": "manual_giving_contact_before_rekey",
  "giving_recurrences.contact_id": "manual_giving_contact_before_rekey",
  "newsletter_automation_runs.contact_id": "newsletter_automation_before_erase",
  "newsletter_signup_challenges.contact_id": "newsletter_forget_pending_signup",
  "newsletter_subscribers.contact_id": "newsletter_contact_erased",
  "office_contact_references.contact_id": "office_contact_before_rekey",
  "office_thread_markers.contact_id": "office_contact_before_rekey",
  "opportunities.contact_id": "erase_contact",
  "social_inbox_items.contact_id": "contact_links_before_erase",
  "volunteers.contact_id": "contact_links_before_erase",
};

it("lists every reference to a person that does not follow a re-keyed id", async () => {
  const found = await rows(`select c.conrelid::regclass::text || '.' || a.attname as reference from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any(c.conkey) and a.attname <> 'tenant_id'
    where c.contype = 'f' and c.confrelid = 'public.contacts'::regclass and c.confupdtype <> 'c' order by 1`, []);
  expect(found.map((row) => row.reference).filter((name) => !(name in handledElsewhere))).toEqual([]);
  // And nothing stays on the list after it is gone.
  expect(Object.keys(handledElsewhere).filter((name) => !found.some((row) => row.reference === name))).toEqual([]);
});
