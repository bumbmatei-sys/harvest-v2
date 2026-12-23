import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { users } from "@/db/schema";
import { removeMember } from "@/server/access";
import { deleteMyAccount } from "@/server/account-deletion";
import { enterCommunity, leaveCommunity } from "@/server/community-joining";
import { moderateMember } from "@/server/community-moderation";
import { createCommunity } from "@/server/communities";
import { createContact, eraseContact, recordConsent } from "@/server/contacts";
import { mergeContacts } from "@/server/crm-merge";
import { setContactRestriction } from "@/server/crm-restrictions";
import { writeNote } from "@/server/personal-notes";
import { writePrayer } from "@/server/personal-prayers";
import { changeVolunteerRoster } from "@/server/volunteer-roster";
import { createWorkspace, putMember } from "@/server/workspaces";
import { testDatabase } from "../database";

// 0305 (U01-11). Each act that a restore would undo leaves one row of ids, a kind and a day, written in the same transaction.
// Restricted migration owner, as staging and production. Synthetic data only.
vi.mock("server-only", () => ({}));

const owner = "journal-owner", member = "journal-member", visitor = "journal-visitor", slug = "synthetic-journal";
let f: Awaited<ReturnType<typeof testDatabase>>, tenant: string, community: string;

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  await f.db.insert(users).values([owner, member, visitor].map((id) => ({ id, name: "Synthetic " + id, email: id + "@example.invalid", emailVerified: true })));
  tenant = (await createWorkspace(f.db, owner, "Synthetic journal ministry", "church")).tenantId;
  community = (await createCommunity(f.db, owner, tenant, { name: "Synthetic journal", slug })).id;
  await f.admin.query("update communities set status = 'published', visibility = 'listed', allow_open = true where id = $1", [community]);
}, 240_000);
afterAll(async () => { await f?.close(); });

type Row = { kind: string; tenant_id: string | null; scope_id: string | null; subject_id: string; into_id: string | null; purpose: string | null; channel: string | null };
/** What was written since the last look. */
let seen = 0;
async function written(): Promise<Row[]> {
  const { rows } = await f.admin.query("select seq, kind, tenant_id, scope_id, subject_id, into_id, purpose, channel from restore_journal where seq > $1 order by seq", [seen]);
  if (rows.length) seen = Number(rows[rows.length - 1].seq);
  return rows.map((found) => Object.fromEntries(Object.entries(found).filter(([name]) => name !== "seq")) as Row);
}
const row = (kind: string, values: Partial<Row>): Row => ({ kind, tenant_id: null, scope_id: null, subject_id: "", into_id: null, purpose: null, channel: null, ...values });
const person = (name: string) => createContact(f.db, owner, tenant, { name });

it("records a withdrawal, a restriction and an erasure of a CRM person, the erasure under the id it had", async () => {
  const contact = await person("Synthetic person");
  await written();
  await recordConsent(f.db, owner, tenant, contact.id, { purpose: "newsletter", channel: "email", status: "withdrawn", noticeVersion: "notice-v1", source: "Synthetic", evidence: "Synthetic" });
  await setContactRestriction(f.db, owner, tenant, contact.id, { restricted: true });
  await eraseContact(f.db, owner, tenant, contact.id);
  expect(await written()).toEqual([
    row("consent_withdrawn", { tenant_id: tenant, subject_id: contact.id, purpose: "newsletter", channel: "email" }),
    row("contact_restricted", { tenant_id: tenant, subject_id: contact.id }),
    row("contact_erased", { tenant_id: tenant, subject_id: contact.id }),
  ]);
});

it("records a merge as a merge, not as an erasure of the source", async () => {
  const target = await person("Synthetic target"), source = await person("Synthetic source");
  await written();
  await mergeContacts(f.db, owner, tenant, target.id, { sourceId: source.id, targetVersion: target.version, sourceVersion: source.version });
  expect(await written()).toEqual([row("contact_merged", { tenant_id: tenant, subject_id: source.id, into_id: target.id })]);
  // The mark is for that one erasure only.
  await eraseContact(f.db, owner, tenant, target.id);
  expect(await written()).toEqual([row("contact_erased", { tenant_id: tenant, subject_id: target.id })]);
});

it("records leaving and banning in a community, and removal from the ministry", async () => {
  await enterCommunity(f.db, visitor, slug, { rulesVersion: 0, adult: true });
  await written();
  await leaveCommunity(f.db, visitor, slug, {});
  await enterCommunity(f.db, visitor, slug, { rulesVersion: 0, adult: true });
  await moderateMember(f.db, owner, slug, { userId: visitor, action: "ban" });
  expect(await written()).toEqual([
    row("community_member_removed", { tenant_id: tenant, scope_id: community, subject_id: visitor }),
    row("community_member_banned", { tenant_id: tenant, scope_id: community, subject_id: visitor }),
  ]);
  await putMember(f.db, owner, tenant, member + "@example.invalid", "member");
  await written();
  await removeMember(f.db, owner, tenant, member);
  expect(await written()).toEqual([row("ministry_member_removed", { tenant_id: tenant, subject_id: member })]);
});

it("records a person deleting their own note and prayer, and their account", async () => {
  const note = await writeNote(f.db, member, { action: "note", title: "Synthetic", body: "Synthetic private note" }) as { id: string; version: number };
  const prayer = await writePrayer(f.db, member, { action: "create", title: "Synthetic", body: "Synthetic private prayer" }) as { id: string; version: number };
  await written();
  await writeNote(f.db, member, { action: "delete", id: note.id, version: note.version });
  await writePrayer(f.db, member, { action: "delete", id: prayer.id, version: prayer.version });
  expect(await written()).toEqual([
    row("own_note_deleted", { scope_id: member, subject_id: note.id }),
    row("own_prayer_deleted", { scope_id: member, subject_id: prayer.id }),
  ]);
  await deleteMyAccount(f.db, member, new Date(), { confirm: "DELETE" }, null);
  expect(await written()).toContainEqual(row("account_deleted", { subject_id: member }));
});

it("takes a new kind of own item with one line, which replay reads back from the table", async () => {
  await f.admin.query("select public.restore_journal_own('public.personal_reminders', 'own_reminder_deleted')");
  const item = "33333333-3333-4333-8333-333333333333";
  await f.admin.query("insert into personal_reminders (user_id, id, title, due_on) values ($1, $2, 'Synthetic', '2026-12-24')", [owner, item]);
  await written();
  await f.admin.query("delete from personal_reminders where user_id = $1", [owner]);
  expect(await written()).toEqual([row("own_reminder_deleted", { scope_id: owner, subject_id: item })]);
  await expect(f.admin.query("select public.restore_journal_own('public.personal_reminders', 'reminder_removed')")).rejects.toThrow("not an own-item kind");
  // One table per kind, and never the message kind, which replay handles itself.
  for (const kind of ["own_reminder_deleted", "own_note_deleted", "own_message_deleted"]) {
    await expect(f.admin.query(`select public.restore_journal_own('public.personal_pins', '${kind}', 'user_id', 'item_id')`), kind).rejects.toThrow("is already recorded");
  }
});

it("records a stop from serving and a block on invitations, not a planned later end", async () => {
  const contact = await person("Synthetic volunteer");
  const team = (await changeVolunteerRoster(f.db, owner, tenant, { action: "role", name: "Synthetic team" })).id!;
  const today = new Date().toISOString().slice(0, 10), later = new Date(Date.now() + 90 * 86_400_000).toISOString().slice(0, 10);
  const record = { action: "volunteer" as const, roleId: team, contactId: contact.id, startDate: "2026-01-01" };
  const id = (await changeVolunteerRoster(f.db, owner, tenant, record)).id!;
  await written();
  await changeVolunteerRoster(f.db, owner, tenant, { ...record, id, endDate: later });
  expect(await written()).toEqual([]);
  await changeVolunteerRoster(f.db, owner, tenant, { ...record, id, endDate: today });
  await f.admin.query("insert into volunteer_invite_blocks (tenant_id, account_id) values ($1, $2)", [tenant, visitor]);
  expect(await written()).toEqual([row("serving_ended", { tenant_id: tenant, subject_id: id }), row("invite_blocked", { tenant_id: tenant, subject_id: visitor })]);
});

it("counts a stop by the ministry's own date, ahead of or behind UTC", async () => {
  const contact = await person("Synthetic far away");
  const team = (await changeVolunteerRoster(f.db, owner, tenant, { action: "role", name: "Synthetic far team" })).id!;
  const record = { action: "volunteer" as const, roleId: team, contactId: contact.id, startDate: "2026-01-01" };
  const id = (await changeVolunteerRoster(f.db, owner, tenant, record)).id!;
  const dayIn = async (zone: string, days: number) => (await f.admin.query("select ((now() at time zone $1)::date + $2::int)::text as day", [zone, days])).rows[0].day as string;
  const stops = async (zone: string, days: number) => {
    await f.admin.query("update workspaces set time_zone = $2 where tenant_id = $1", [tenant, zone]);
    await f.admin.query("update volunteers set end_date = null where id = $1", [id]);
    await written();
    await changeVolunteerRoster(f.db, owner, tenant, { ...record, id, endDate: await dayIn(zone, days) });
    return (await written()).map((found) => found.kind);
  };
  for (const zone of ["Pacific/Kiritimati", "Pacific/Pago_Pago"]) {
    expect(await stops(zone, 0), zone).toEqual(["serving_ended"]);
    expect(await stops(zone, 1), zone).toEqual([]);
  }
  await f.admin.query("update workspaces set time_zone = 'UTC' where tenant_id = $1", [tenant]);
});

it("holds no name, address or text, and the application cannot read or write it", async () => {
  const all = JSON.stringify((await f.admin.query("select * from restore_journal")).rows);
  expect(all).not.toContain("Synthetic");
  expect(all).not.toContain("@example");
  await expect(f.pool.query("select * from restore_journal")).rejects.toMatchObject({ code: "42501" });
  await expect(f.pool.query("select public.restore_journal_add('account_deleted', null, null, 'x')")).rejects.toMatchObject({ code: "42501" });
});

it("fails the act when its record cannot be written", async () => {
  const contact = await person("Synthetic refused");
  await f.admin.query("alter table restore_journal add constraint journal_closed check (false) not valid");
  try {
    await expect(eraseContact(f.db, owner, tenant, contact.id)).rejects.toThrow();
    expect((await f.admin.query("select erased_at from contacts where id = $1", [contact.id])).rows).toEqual([{ erased_at: null }]);
  } finally { await f.admin.query("alter table restore_journal drop constraint journal_closed"); }
});
