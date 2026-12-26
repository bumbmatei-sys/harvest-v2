import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { testDatabase } from "../database";
import * as schema from "../../src/db/schema";
import { deleteMyAccount } from "../../src/server/account-deletion";
import { changeCampaignTeam, listCampaignTeam } from "../../src/server/campaign-team";
import { createCampaign } from "../../src/server/campaigns";
import { createContact, eraseContact } from "../../src/server/contacts";
import { exportMyData } from "../../src/server/your-data";
import { ministryFeed } from "../../src/server/notification-feed";
import { eventFeed, readEventNotices } from "../../src/server/event-notices";
import { changeOwnServing, changeServingInvitation, inviteToServe, listServingInvitations, listServingTeams, respondToServing, servingMine, type ServingMail } from "../../src/server/serving";
import { withUser } from "../../src/server/tenancy";
import { changeVolunteerRoster, getVolunteerRoster } from "../../src/server/volunteer-roster";
import { createWorkspace, putMember } from "../../src/server/workspaces";

// Invite to serve (0294), with made-up people. Migrations run as a non-superuser owner, as on staging and production.
process.env.BETTER_AUTH_SECRET ||= "synthetic-serving-test-secret-0123456789";
process.env.BETTER_AUTH_URL ||= "http://localhost:3000";
let f: Awaited<ReturnType<typeof testDatabase>>, tenant: string, other: string, team: string, otherTeam: string;
const pools: Pool[] = [];
const owner = "serve-owner", member = "serve-member", otherOwner = "serve-other-owner", stranger = "serve-stranger";
const mails: ServingMail[] = [];
const sender = async (mail: ServingMail) => { mails.push(mail); };
const missing = { status: 404 };
const day = new Date(Date.now() + 172_800_000).toISOString().slice(0, 10);
const startsAt = `${day}T10:00:00Z`, endsAt = `${day}T11:30:00Z`, range = { from: day, to: day };

const addUser = async (id: string, email = `${id}@example.invalid`, verified = true) => {
  await f.admin.query("insert into users(id,name,email,email_verified) values($1,$2,$3,$4)", [id, `Name ${id}`, email, verified]);
  return { id, email: email.toLowerCase() };
};
const invite = (email: string, extra: Record<string, unknown> = {}) => inviteToServe(f.db, owner, tenant, { roleId: team, email, ...extra }, sender);
const accept = (user: string, id: string) => respondToServing(f.db, user, { id, action: "accept", adult: true });
const roster = (data: unknown) => changeVolunteerRoster(f.db, owner, tenant, data);
const shiftFor = async (title: string, needed = 2) => (await roster({ action: "slot", roleId: team, title, startsAt, endsAt, needed })).id!;
const newTeam = async (name: string) => (await roster({ action: "role", name })).id!;
const records = async (role: string) => (await f.admin.query("select user_id, account_id, end_date::text as end from volunteers where tenant_id=$1 and role_id=$2 order by id", [tenant, role])).rows;
const dates = async (user: string) => (await f.admin.query("select unavailable_date from volunteer_availability where user_id=$1", [user])).rows;
const assignments = async (user: string) => (await f.admin.query("select slot_id from volunteer_assignments where user_id=$1", [user])).rows.map((row) => row.slot_id);
const direct = (user: string, ministry: string, table: string) => withUser(f.db, user, async (tx) => {
  await tx.execute(sql`select set_config('app.tenant_id',${ministry},true)`);
  return (await tx.execute(sql.raw(`select * from ${table}`))).rows;
});
const connection = () => {
  const pool = new Pool({ connectionString: f.appURL, max: 1 });
  pools.push(pool);
  return drizzle(pool, { schema });
};

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  for (const id of [owner, member, otherOwner, stranger]) await addUser(id);
  tenant = (await createWorkspace(f.db, owner, "Serving ministry", "church")).tenantId;
  other = (await createWorkspace(f.db, otherOwner, "Second ministry", "church")).tenantId;
  await putMember(f.db, owner, tenant, `${member}@example.invalid`, "member");
  team = await newTeam("Welcome team");
  otherTeam = (await changeVolunteerRoster(f.db, otherOwner, other, { action: "role", name: "Music team" })).id!;
}, 120_000);
/** As if the invitation's last day was long enough ago to send another. */
const waitPassed = (id: string) => f.admin.query("update volunteer_invitations set expires_at = now() - interval '31 days' where id=$1", [id]);
afterAll(async () => { await Promise.all(pools.map((pool) => pool.end())); await f?.close(); });

it("invites an address, shows it only to its verified owner, and opens only their own serving on accept", async () => {
  const person = await addUser("serve-ana", "Serve.Ana@example.invalid");
  const slotId = await shiftFor("Front door");
  const contactId = (await f.admin.query("insert into contacts(tenant_id,name) values($1,'Synthetic person') returning id", [tenant])).rows[0].id;
  await roster({ action: "volunteer", roleId: team, contactId, startDate: day, note: "Staff note" });
  await roster({ action: "assign", slotId, userId: member });
  const sent = mails.length;
  const { id } = await invite("  SERVE.ana@example.invalid ", { slotIds: [slotId] });
  expect(mails.slice(sent)).toEqual([{ to: person.email, url: expect.stringContaining("/account/serving#invitation=") }]);

  const mine = await servingMine(f.db, person.id);
  expect(mine).toEqual({ ministries: [], invitations: [{ id, ministryId: tenant, ministryName: "Serving ministry", timeZone: expect.any(String), team: "Welcome team",
    invitedBy: `Name ${owner}`, expiresAt: expect.any(String), shifts: [{ slotId, title: "Front door", startsAt: expect.any(String), endsAt: expect.any(String) }] }] });
  // Looking changes nothing, and a stranger holding the link sees and can do nothing.
  expect(await records(team)).toHaveLength(1);
  expect(await servingMine(f.db, stranger)).toEqual({ invitations: [], ministries: [] });
  await expect(accept(stranger, id)).rejects.toMatchObject(missing);
  await expect(accept(otherOwner, id)).rejects.toMatchObject(missing);
  await expect(respondToServing(f.db, person.id, { id, action: "accept" })).rejects.toMatchObject({ status: 400 });
  expect(await records(team)).toHaveLength(1);

  expect(await accept(person.id, id)).toEqual({ ministryId: tenant, roleId: team, slotIds: [slotId] });
  await expect(accept(person.id, id)).rejects.toMatchObject(missing);
  await expect(respondToServing(f.db, person.id, { id, action: "decline" })).rejects.toMatchObject(missing);
  const after = await servingMine(f.db, person.id);
  expect(after).toEqual({ invitations: [], ministries: [{ ministryId: tenant, ministryName: "Serving ministry", timeZone: expect.any(String), member: false, teams: [{ roleId: team, name: "Welcome team" }],
    shifts: [expect.objectContaining({ slotId, team: "Welcome team", title: "Front door", declineRequested: false })], unavailable: [] }] });
  expect(JSON.stringify(after)).not.toMatch(/Staff note|Synthetic person|serve-member/);
  // No membership and no way into the ministry's records.
  expect((await f.admin.query("select 1 from workspace_members where user_id=$1", [person.id])).rows).toEqual([]);
  await expect(getVolunteerRoster(f.db, person.id, tenant, range)).rejects.toMatchObject(missing);
  for (const table of ["contacts", "volunteers", "volunteer_roles", "volunteer_slots", "volunteer_assignments", "volunteer_invitations", "volunteer_availability"]) {
    expect(await direct(person.id, tenant, table), table).toEqual([]);
  }
  await expect(direct(person.id, tenant, "volunteer_invite_blocks")).rejects.toMatchObject({ cause: { code: "42501" } });
  expect((await f.admin.query("select email, accepted_by, status from volunteer_invitations where id=$1", [id])).rows).toEqual([{ email: null, accepted_by: person.id, status: "accepted" }]);
  // Their own download includes what they serve in and the invitation they accepted.
  const data = await exportMyData(f.db, { signedGet: async () => "" } as never, person.id) as unknown as Record<string, Record<string, unknown>[]>;
  expect(data.volunteerRoles).toEqual([expect.objectContaining({ roleId: team })]);
  expect(data.volunteerAssignments).toEqual([expect.objectContaining({ slotId })]);
  expect(data.servingInvitations).toEqual([expect.objectContaining({ id, status: "accepted" })]);
  // The leader sees who accepted, by name, and can assign them like anyone on the team.
  expect((await listServingInvitations(f.db, owner, tenant, team))[0]).toEqual({ id, createdAt: expect.any(String), state: "accepted", name: `Name ${person.id}` });
  const directory = (await getVolunteerRoster(f.db, owner, tenant, range)).volunteers;
  expect(directory).toContainEqual(expect.objectContaining({ userId: person.id, invited: true, displayName: `Name ${person.id}` }));
});

it("waits for someone without an account until they verify the same address", async () => {
  const { id } = await invite("serve-new@example.invalid");
  const person = await addUser("serve-new", "serve-new@example.invalid", false);
  expect(await servingMine(f.db, person.id)).toEqual({ invitations: [], ministries: [] });
  await expect(accept(person.id, id)).rejects.toMatchObject(missing);
  // Lower case is the only folding: a dotted or plus address is another address.
  const alike = await addUser("serve-alike", "serve.new+x@example.invalid");
  expect((await servingMine(f.db, alike.id)).invitations).toEqual([]);
  await f.admin.query("update users set email_verified=true where id=$1", [person.id]);
  expect((await servingMine(f.db, person.id)).invitations.map((invitation) => invitation.id)).toEqual([id]);
  await accept(person.id, id);
});

it("tells leaders nothing about accounts, and keeps everyone else out", async () => {
  const role = await newTeam("Quiet team");
  const known = await inviteToServe(f.db, owner, tenant, { roleId: role, email: `${stranger}@example.invalid` }, sender);
  const unknown = await inviteToServe(f.db, owner, tenant, { roleId: role, email: "serve-nobody@example.invalid" }, sender);
  const listed = await listServingInvitations(f.db, owner, tenant, role);
  const shape = (id: string) => Object.keys(listed.find((row) => row.id === id)!).sort();
  expect(shape(known.id)).toEqual(shape(unknown.id));
  for (const who of [member, stranger, otherOwner]) {
    await expect(inviteToServe(f.db, who, tenant, { roleId: role, email: "serve-x@example.invalid" }, sender)).rejects.toMatchObject({ status: expect.any(Number) });
    await expect(listServingInvitations(f.db, who, tenant, role)).rejects.toMatchObject({ status: expect.any(Number) });
    await expect(changeServingInvitation(f.db, who, tenant, { action: "withdraw", id: known.id }, sender)).rejects.toMatchObject({ status: expect.any(Number) });
    expect(await direct(who, tenant, "volunteer_invitations")).toEqual([]);
  }
  // Another ministry's leader cannot reach this team or invitation through their own ministry either.
  await expect(inviteToServe(f.db, otherOwner, other, { roleId: role, email: "serve-x@example.invalid" }, sender)).rejects.toMatchObject(missing);
  await expect(changeServingInvitation(f.db, otherOwner, other, { action: "withdraw", id: known.id }, sender)).rejects.toMatchObject(missing);
  expect(await listServingInvitations(f.db, otherOwner, other, role)).toEqual([]);
});

it("ends an invitation by withdrawal, expiry, decline or 'don't invite me again'", async () => {
  const person = await addUser("serve-bo");
  const role = await newTeam("Ended team");
  const send = () => inviteToServe(f.db, owner, tenant, { roleId: role, email: person.email }, sender);
  const withdrawn = await send();
  await changeServingInvitation(f.db, owner, tenant, { action: "withdraw", id: withdrawn.id }, sender);
  await expect(accept(person.id, withdrawn.id)).rejects.toMatchObject(missing);
  const expired = await send();
  await f.admin.query("update volunteer_invitations set expires_at = now() - interval '1 minute' where id=$1", [expired.id]);
  expect((await servingMine(f.db, person.id)).invitations).toEqual([]);
  await expect(accept(person.id, expired.id)).rejects.toMatchObject(missing);
  await expect(changeServingInvitation(f.db, owner, tenant, { action: "resend", id: expired.id }, sender)).rejects.toMatchObject(missing);
  await waitPassed(expired.id);
  const declined = await send();
  await respondToServing(f.db, person.id, { id: declined.id, action: "decline" });
  await waitPassed(declined.id);
  const blocked = await send();
  await respondToServing(f.db, person.id, { id: blocked.id, action: "block" });
  await waitPassed(blocked.id);
  // A later invitation looks like any other to the leader and never reaches them: no card and no mail.
  const sent = mails.length;
  const later = await send();
  await changeServingInvitation(f.db, owner, tenant, { action: "resend", id: later.id }, sender);
  expect(mails.length).toBe(sent);
  expect((await servingMine(f.db, person.id)).invitations).toEqual([]);
  await expect(accept(person.id, later.id)).rejects.toMatchObject(missing);
  const listed = await listServingInvitations(f.db, owner, tenant, role);
  expect(listed.map((row) => row.state).sort()).toEqual(["notAccepted", "notAccepted", "notAccepted", "notAccepted", "pending"]);
  for (const row of listed.filter((entry) => entry.state === "notAccepted")) expect(Object.keys(row).sort()).toEqual(["createdAt", "id", "state"]);
  expect((await f.admin.query("select count(*)::int as n from volunteer_invitations where role_id=$1 and status<>'pending' and email is not null", [role])).rows[0].n).toBe(0);
  expect(await records(role)).toEqual([]);
});

it("sends the same invitation again only 30 days later, saying nothing about declined or expired", async () => {
  const role = await newTeam("Waiting team");
  const person = await addUser("serve-wait");
  const send = (email: string) => inviteToServe(f.db, owner, tenant, { roleId: role, email }, sender);
  const declined = await send(person.email), quiet = await send("serve-wait-quiet@example.invalid"), withdrawn = await send("serve-wait-withdrawn@example.invalid");
  await respondToServing(f.db, person.id, { id: declined.id, action: "decline" });
  await f.admin.query("update volunteer_invitations set expires_at = now() - interval '1 minute' where id=$1", [quiet.id]);
  await changeServingInvitation(f.db, owner, tenant, { action: "withdraw", id: withdrawn.id }, sender);
  const listed = await listServingInvitations(f.db, owner, tenant, role);
  const row = (id: string) => listed.find((entry) => entry.id === id)!;
  for (const { id } of [declined, quiet]) expect(Object.keys(row(id)).sort()).toEqual(["againFrom", "createdAt", "id", "state"]);
  expect(Object.keys(row(withdrawn.id)).sort()).toEqual(["createdAt", "id", "state"]);
  const mail = mails.length;
  for (const email of [person.email, person.email.toUpperCase(), "serve-wait-quiet@example.invalid"]) {
    await expect(send(email)).rejects.toMatchObject({ status: 409, details: { againFrom: expect.any(String) } });
  }
  expect(mails.length).toBe(mail);
  // Never less than 30 days after the no.
  const { againFrom } = row(declined.id) as { againFrom: string };
  expect(new Date(againFrom).getTime()).toBeGreaterThan(Date.now() + 30 * 86_400_000);
  // Another address, another team and one the leader withdrew are not held back.
  await send("serve-wait-withdrawn@example.invalid");
  await send("serve-wait-other@example.invalid");
  await inviteToServe(f.db, owner, tenant, { roleId: await newTeam("Other waiting team"), email: person.email }, sender);
  await waitPassed(declined.id);
  await expect(send(person.email)).resolves.toEqual({ id: expect.any(String) });
  // The key that stood for the address goes with the wait.
  expect((await f.admin.query("select repeat_key from volunteer_invitations where id=$1", [declined.id])).rows).toEqual([{ repeat_key: null }]);
  expect((await f.admin.query("select count(*)::int as n from volunteer_invitations where repeat_key like '%@%'")).rows[0].n).toBe(0);
});

it("keeps one pending invitation, replaces the link on resend, and limits mail per address without saying so", async () => {
  const role = await newTeam("Limited team");
  const send = () => inviteToServe(f.db, owner, tenant, { roleId: role, email: "serve-limit@example.invalid" }, sender);
  const before = mails.length;
  const first = await send(), again = await send();
  expect(again.id).toBe(first.id);
  const hashes = () => f.admin.query("select token_hash from volunteer_invitations where id=$1", [first.id]).then((result) => result.rows[0].token_hash as string);
  const old = await hashes();
  await changeServingInvitation(f.db, owner, tenant, { action: "resend", id: first.id }, sender);
  expect(await hashes()).not.toBe(old);
  await changeServingInvitation(f.db, owner, tenant, { action: "resend", id: first.id }, sender);
  expect(mails.length - before).toBe(3);
  await expect(changeServingInvitation(f.db, owner, tenant, { action: "resend", id: first.id }, sender)).rejects.toMatchObject({ status: 429 });
  // A second ministry asking the same address is answered the same way; only the mail is held back.
  await expect(inviteToServe(f.db, otherOwner, other, { roleId: otherTeam, email: "serve-limit@example.invalid" }, sender)).resolves.toEqual({ id: expect.any(String) });
  expect(mails.length - before).toBe(3);
});

it("serves two ministries side by side, with dates kept in the ministry they were given to", async () => {
  const person = await addUser("serve-two");
  const one = await invite(person.email, {});
  const two = await inviteToServe(f.db, otherOwner, other, { roleId: otherTeam, email: person.email }, sender);
  expect((await servingMine(f.db, person.id)).invitations.map((invitation) => invitation.ministryName).sort()).toEqual(["Second ministry", "Serving ministry"]);
  await accept(person.id, one.id);
  await accept(person.id, two.id);
  await changeOwnServing(f.db, person.id, { action: "away", ministryId: tenant, date: day });
  const mine = await servingMine(f.db, person.id);
  expect(Object.fromEntries(mine.ministries.map((entry) => [entry.ministryName, entry.unavailable]))).toEqual({ "Serving ministry": [day], "Second ministry": [] });
  expect((await getVolunteerRoster(f.db, otherOwner, other, range)).availability).toEqual([]);
  await expect(changeOwnServing(f.db, stranger, { action: "away", ministryId: tenant, date: day })).rejects.toMatchObject(missing);
  await expect(changeOwnServing(f.db, person.id, { action: "leave", ministryId: other, roleId: team })).rejects.toMatchObject(missing);
});

it("leaves out a shift that filled up, lets the person ask off and leave a team, and frees coming shifts", async () => {
  const person = await addUser("serve-cy");
  const role = await newTeam("Door team");
  const open = (await roster({ action: "slot", roleId: role, title: "Open", startsAt, endsAt, needed: 2 })).id!;
  const full = (await roster({ action: "slot", roleId: role, title: "Full", startsAt, endsAt, needed: 1 })).id!;
  const { id } = await inviteToServe(f.db, owner, tenant, { roleId: role, email: person.email, slotIds: [open, full] }, sender);
  await roster({ action: "assign", slotId: full, userId: member });
  expect(await accept(person.id, id)).toMatchObject({ slotIds: [open] });
  await changeOwnServing(f.db, person.id, { action: "away", ministryId: tenant, date: day });
  await changeOwnServing(f.db, person.id, { action: "decline", ministryId: tenant, slotId: open });
  expect((await servingMine(f.db, person.id)).ministries[0].shifts[0].declineRequested).toBe(true);
  await changeOwnServing(f.db, person.id, { action: "withdraw", ministryId: tenant, slotId: open });
  await expect(changeOwnServing(f.db, person.id, { action: "decline", ministryId: tenant, slotId: full })).rejects.toMatchObject(missing);
  await changeOwnServing(f.db, person.id, { action: "leave", ministryId: tenant, roleId: role });
  expect(await servingMine(f.db, person.id)).toEqual({ invitations: [], ministries: [] });
  expect(await assignments(person.id)).toEqual([]);
  expect(await dates(person.id)).toEqual([]);
  // The manager heard that the person asked off, and then that leaving freed the shift.
  expect((await f.admin.query("select recipient_user_id, kind from crm_notifications where volunteer_slot_id=$1 and actor_user_id=$2 order by created_at, id", [open, person.id])).rows)
    .toEqual([{ recipient_user_id: owner, kind: "serving_unavailable" }, { recipient_user_id: owner, kind: "volunteer_changed" }]);
  await expect(changeOwnServing(f.db, person.id, { action: "away", ministryId: tenant, date: day })).rejects.toMatchObject(missing);
});

it("ends access at once when a leader stops an invited person, and only a new invitation brings them back", async () => {
  const person = await addUser("serve-di");
  const role = await newTeam("Stop team");
  const slotId = (await roster({ action: "slot", roleId: role, title: "Coming", startsAt, endsAt, needed: 2 })).id!;
  await accept(person.id, (await inviteToServe(f.db, owner, tenant, { roleId: role, email: person.email, slotIds: [slotId] }, sender)).id);
  const record = (await getVolunteerRoster(f.db, owner, tenant, range)).volunteers!.find((row) => row.userId === person.id && row.roleId === role)!;
  const today = new Date().toISOString().slice(0, 10), yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
  const edit = (endDate: string | null) => roster({ action: "volunteer", id: record.id, roleId: role, userId: person.id, startDate: today, endDate });
  await changeOwnServing(f.db, person.id, { action: "away", ministryId: tenant, date: day });
  await edit(yesterday);
  expect(await dates(person.id)).toEqual([]);
  expect(await servingMine(f.db, person.id)).toEqual({ invitations: [], ministries: [] });
  expect(await assignments(person.id)).toEqual([]);
  // A leader cannot quietly reopen it, nor add the account without an invitation.
  await expect(edit(null)).rejects.toMatchObject({ status: 409 });
  await expect(roster({ action: "volunteer", roleId: role, userId: person.id, startDate: today })).rejects.toMatchObject(missing);
  await accept(person.id, (await inviteToServe(f.db, owner, tenant, { roleId: role, email: person.email }, sender)).id);
  expect((await servingMine(f.db, person.id)).ministries.flatMap((entry) => entry.teams)).toEqual([{ roleId: role, name: "Stop team" }]);
});

it("keeps one record when an invited person joins the ministry, in either order, and ends it when they leave", async () => {
  const role = await newTeam("Joining team");
  const first = await addUser("serve-join");
  await accept(first.id, (await inviteToServe(f.db, owner, tenant, { roleId: role, email: first.email }, sender)).id);
  expect(await records(role)).toEqual([{ user_id: null, account_id: first.id, end: null }]);
  await putMember(f.db, owner, tenant, first.email, "member");
  expect(await records(role)).toEqual([{ user_id: first.id, account_id: null, end: null }]);
  // As a member they read the same serving, marked as a member's: one team, one shift.
  const shift = (await roster({ action: "slot", roleId: role, title: "Member shift", startsAt, endsAt, needed: 2 })).id!;
  await roster({ action: "assign", slotId: shift, userId: first.id });
  expect((await servingMine(f.db, first.id)).ministries).toEqual([expect.objectContaining({ member: true,
    teams: [{ roleId: role, name: "Joining team" }], shifts: [expect.objectContaining({ slotId: shift })] })]);
  const second = await addUser("serve-member-first");
  await putMember(f.db, owner, tenant, second.email, "member");
  await roster({ action: "volunteer", roleId: role, userId: second.id, startDate: day });
  await accept(second.id, (await inviteToServe(f.db, owner, tenant, { roleId: role, userId: second.id }, sender)).id);
  expect((await records(role)).filter((row) => row.user_id === second.id || row.account_id === second.id)).toEqual([{ user_id: second.id, account_id: null, end: null }]);
  await f.admin.query("delete from workspace_members where user_id=$1", [first.id]);
  expect(await servingMine(f.db, first.id)).toEqual({ invitations: [], ministries: [] });
});

it("ends invitations to a person's addresses when that person is erased", async () => {
  const person = await addUser("serve-erase");
  const contactId = (await createContact(f.db, owner, tenant, { name: "Erased person", email: person.email })).id;
  const { id } = await invite(person.email);
  await eraseContact(f.db, owner, tenant, contactId);
  expect((await servingMine(f.db, person.id)).invitations).toEqual([]);
  expect((await f.admin.query("select status, email from volunteer_invitations where id=$1", [id])).rows).toEqual([{ status: "revoked", email: null }]);
});

it("removes everything on account deletion, and a deletion racing an accept leaves nothing behind", async () => {
  const role = await newTeam("Deleting team");
  const person = await addUser("serve-delete");
  const slotId = (await roster({ action: "slot", roleId: role, title: "Going", startsAt, endsAt, needed: 2 })).id!;
  await accept(person.id, (await inviteToServe(f.db, owner, tenant, { roleId: role, email: person.email, slotIds: [slotId] }, sender)).id);
  await changeOwnServing(f.db, person.id, { action: "away", ministryId: tenant, date: day });
  const remove = (user: string) => deleteMyAccount(connection(), user, new Date(), { confirm: "DELETE" }, null);
  await remove(person.id);
  const left = async (user: string) => (await f.admin.query(`select (select count(*) from volunteers where account_id=$1 or user_id=$1)
    + (select count(*) from volunteer_assignments where user_id=$1) + (select count(*) from volunteer_availability where user_id=$1)
    + (select count(*) from volunteer_invitations where accepted_by=$1) as n`, [user])).rows[0].n;
  expect(await left(person.id)).toBe("0");
  expect((await listServingInvitations(f.db, owner, tenant, role)).map((row) => row.state)).toEqual(["accepted"]);

  // Someone whose only trace is "don't invite me again" leaves none behind.
  const blocker = await addUser("serve-only-blocked");
  await respondToServing(f.db, blocker.id, { id: (await inviteToServe(f.db, owner, tenant, { roleId: role, email: blocker.email }, sender)).id, action: "block" });
  const blocks = async () => (await f.admin.query("select 1 from volunteer_invite_blocks where account_id=$1", [blocker.id])).rows.length;
  expect(await blocks()).toBe(1);
  await remove(blocker.id);
  expect(await blocks()).toBe(0);

  for (const attempt of [1, 2, 3]) {
    const racer = await addUser(`serve-race-${attempt}`);
    const { id } = await inviteToServe(f.db, owner, tenant, { roleId: role, email: racer.email, slotIds: [slotId] }, sender);
    await Promise.allSettled([respondToServing(connection(), racer.id, { id, action: "accept", adult: true }), remove(racer.id)]);
    expect((await f.admin.query("select email like 'deleted-%' as gone from users where id=$1", [racer.id])).rows[0].gone).toBe(true);
    expect(await left(racer.id)).toBe("0");
    expect((await f.admin.query("select count(*)::int as n from volunteer_invitations where id=$1 and email is not null", [id])).rows[0].n).toBe(0);
  }
});

it("never accepts an invitation withdrawn at the same moment", async () => {
  const role = await newTeam("Withdraw race");
  for (const attempt of [1, 2, 3, 4]) {
    const person = await addUser(`serve-withdraw-${attempt}`);
    const { id } = await inviteToServe(f.db, owner, tenant, { roleId: role, email: person.email }, sender);
    const [accepted, withdrawn] = await Promise.allSettled([
      respondToServing(connection(), person.id, { id, action: "accept", adult: true }),
      changeServingInvitation(connection(), owner, tenant, { action: "withdraw", id }, sender),
    ]);
    expect([accepted.status, withdrawn.status].sort()).toEqual(["fulfilled", "rejected"]);
    const has = (await records(role)).some((row) => row.account_id === person.id);
    expect(has).toBe(accepted.status === "fulfilled");
  }
});

it("answers a made-up invitation id the same way as someone else's", async () => {
  await expect(accept(stranger, randomUUID())).rejects.toMatchObject(missing);
});

it("never shows a leader a member's address, and keeps a typed address and a picked member apart", async () => {
  const role = await newTeam("Member team");
  const person = await addUser("serve-picked");
  await putMember(f.db, owner, tenant, person.email, "member");
  const shift = (await roster({ action: "slot", roleId: role, title: "Picked", startsAt, endsAt, needed: 2 })).id!;
  const picked = await inviteToServe(f.db, owner, tenant, { roleId: role, userId: person.id, slotIds: [shift] }, sender);
  const listed = await listServingInvitations(f.db, owner, tenant, role);
  expect(listed).toEqual([{ id: picked.id, createdAt: expect.any(String), state: "pending", name: `Name ${person.id}`, expiresAt: expect.any(String), canResend: true }]);
  expect(JSON.stringify(listed)).not.toContain("@");
  // Typing the same address answers like any address: its own row, and the member's row is untouched.
  const typed = await inviteToServe(f.db, owner, tenant, { roleId: role, email: person.email }, sender);
  expect(typed.id).not.toBe(picked.id);
  const both = await listServingInvitations(f.db, owner, tenant, role);
  expect(both.find((row) => row.id === picked.id)).not.toHaveProperty("email");
  expect(both.find((row) => row.id === typed.id)).toMatchObject({ state: "pending", email: person.email });
  expect(both.find((row) => row.id === typed.id)).not.toHaveProperty("name");
  // The person sees one card, with the shifts of both, and answering ends both.
  const mine = await servingMine(f.db, person.id);
  expect(mine.invitations).toHaveLength(1);
  expect(mine.invitations[0].shifts.map((entry) => entry.slotId)).toEqual([shift]);
  expect(await accept(person.id, mine.invitations[0].id)).toMatchObject({ slotIds: [shift] });
  expect((await f.admin.query("select status, email, invited_member_id from volunteer_invitations where role_id=$1", [role])).rows)
    .toEqual([{ status: "accepted", email: null, invited_member_id: null }, { status: "accepted", email: null, invited_member_id: null }]);
});

it("removes the address of an expired invitation daily, even when no leader looks again", async () => {
  const role = await newTeam("Sweep team");
  const { id } = await inviteToServe(f.db, owner, tenant, { roleId: role, email: "serve-sweep@example.invalid" }, sender);
  const open = await inviteToServe(f.db, owner, tenant, { roleId: role, email: "serve-open@example.invalid" }, sender);
  await f.admin.query("update volunteer_invitations set expires_at = now() - interval '1 minute' where id=$1", [id]);
  await expect(f.pool.query("select public.retention_run_rule('serving_invitations')")).rejects.toMatchObject({ code: "42501" });
  const { rows: [{ result }] } = await f.workerPool.query("select public.retention_run_rule('serving_invitations') as result");
  expect(result).toMatchObject({ anonymised: 1, errorCode: null });
  expect((await f.admin.query("select id, status, email from volunteer_invitations where role_id=$1 order by status", [role])).rows)
    .toEqual([{ id, status: "expired", email: null }, { id: open.id, status: "pending", email: "serve-open@example.invalid" }]);
});

it("tells who sent an invitation the answer, and volunteer managers about 'I can't serve' (0321)", async () => {
  const person = await addUser("serve-notice", "serve-notice@example.invalid");
  const role = await newTeam("Notice team");
  const notices = async () => (await f.admin.query("select recipient_user_id as to, actor_user_id as by, kind from crm_notifications where tenant_id=$1 and kind like 'serving\\_%' order by created_at, id", [tenant])).rows;
  await f.admin.query("delete from crm_notifications where tenant_id=$1 and kind like 'serving\\_%'", [tenant]);
  const slotId = (await roster({ action: "slot", roleId: role, title: "Notice shift", startsAt, endsAt, needed: 2 })).id!;
  const yes = await inviteToServe(f.db, owner, tenant, { roleId: role, email: person.email, slotIds: [slotId] }, sender);
  await accept(person.id, yes.id);
  expect(await notices()).toEqual([{ to: owner, by: person.id, kind: "serving_accepted" }]);
  // They are not a member: the list names them from their volunteer record.
  const name = (await f.admin.query("select name from users where id=$1", [person.id])).rows[0].name;
  expect((await ministryFeed(f.db, owner, tenant)).items.find((item) => item.kind === "serving_accepted")?.actorName).toBe(name);
  await changeOwnServing(f.db, person.id, { action: "decline", ministryId: tenant, slotId });
  expect((await notices()).at(-1)).toEqual({ to: owner, by: person.id, kind: "serving_unavailable" });
  // Not accepted names nobody, as the invitations list does.
  const other = await addUser("serve-notice-no", "serve-notice-no@example.invalid");
  const no = await inviteToServe(f.db, owner, tenant, { roleId: role, email: other.email }, sender);
  await respondToServing(f.db, other.id, { id: no.id, action: "decline" });
  expect((await notices()).at(-1)).toEqual({ to: owner, by: null, kind: "serving_declined" });
  // The app role cannot write one itself.
  await expect(withUser(f.db, owner, async (tx) => {
    await tx.execute(sql`select set_config('app.tenant_id',${tenant},true)`);
    await tx.execute(sql`insert into crm_notifications(tenant_id,recipient_user_id,kind,volunteer_role_id) values(${tenant}::uuid,${owner},'serving_accepted',${role}::uuid)`);
  })).rejects.toThrow();
});

it("gives an accepted invitation the role on a project's team, and names the project to the person", async () => {
  const person = await addUser("serve-project-helper");
  const project = (await createCampaign(f.db, owner, tenant, { name: "Synthetic outreach", type: "local_outreach" }, randomUUID())).id;
  await f.admin.query("insert into volunteer_roles(tenant_id,campaign_id,department,name) values($1,$2,'volunteers','Volunteers')", [tenant, project]);
  const role = (await f.admin.query("select id from volunteer_roles where campaign_id=$1", [project])).rows[0].id;
  const { id } = await inviteToServe(f.db, owner, tenant, { roleId: role, email: person.email }, sender);
  expect((await servingMine(f.db, person.id)).invitations).toEqual([expect.objectContaining({ id, team: "Synthetic outreach · Volunteers" })]);
  const bare = (await createCampaign(f.db, owner, tenant, { name: "Synthetic bare project", type: "local_outreach" }, randomUUID())).id;
  const choices = await listServingTeams(f.db, owner, tenant);
  expect(choices.projects.map((row) => row.id)).toEqual(expect.arrayContaining([project, bare]));
  expect(choices.teams).toEqual(expect.arrayContaining([{ roleId: team, name: "Welcome team", projectId: null, project: null }, { roleId: role, name: "Volunteers", projectId: project, project: "Synthetic outreach" }]));
  // A project without a team gets its first one with the invitation, or neither.
  await expect(inviteToServe(f.db, owner, tenant, { newTeam: { projectId: bare, name: "Helpers" }, userId: "nobody" }, sender)).rejects.toMatchObject(missing);
  expect((await f.admin.query("select 1 from volunteer_roles where campaign_id=$1", [bare])).rows).toEqual([]);
  await inviteToServe(f.db, owner, tenant, { newTeam: { projectId: bare, name: "Helpers" }, email: person.email }, sender);
  expect((await f.admin.query("select name, department from volunteer_roles where campaign_id=$1", [bare])).rows).toEqual([{ name: "Helpers", department: "volunteers" }]);
  await expect(listServingTeams(f.db, member, tenant)).rejects.toMatchObject(missing);
  await accept(person.id, id);
  expect((await servingMine(f.db, person.id)).ministries[0].teams).toEqual([{ roleId: role, name: "Synthetic outreach · Volunteers" }]);
  const roster = await listCampaignTeam(f.db, owner, tenant, project);
  expect(roster.people).toContainEqual({ userId: person.id, name: `Name ${person.id}` });
  await changeCampaignTeam(f.db, owner, tenant, project, { action: "remove", department: "volunteers", userId: person.id });
  expect((await listCampaignTeam(f.db, owner, tenant, project)).people).toEqual([]);
});

it("takes no new people into a team of an archived project", async () => {
  await f.admin.query("delete from rate_limits where key like 'serving-invitation%'");
  const projectId = (await createCampaign(f.db, owner, tenant, { name: "Synthetic closed project", type: "conference" }, randomUUID())).id;
  await inviteToServe(f.db, owner, tenant, { newTeam: { projectId, name: "Closing crew" }, email: "serve-closed-a@example.invalid" }, sender);
  const roleId = (await f.admin.query("select id from volunteer_roles where tenant_id=$1 and campaign_id=$2", [tenant, projectId])).rows[0].id as string;
  await f.admin.query("update campaigns set archived_at=now() where tenant_id=$1 and id=$2", [tenant, projectId]);
  await expect(inviteToServe(f.db, owner, tenant, { roleId, email: "serve-closed-b@example.invalid" }, sender)).rejects.toMatchObject(missing);
});

it("never picks a project's archived team: the next first invitation makes a live one", async () => {
  const projectId = (await createCampaign(f.db, owner, tenant, { name: "Synthetic archived team project", type: "conference" }, randomUUID())).id;
  const first = (name: string, email: string) => inviteToServe(f.db, owner, tenant, { newTeam: { projectId, name }, email }, sender);
  await first("Old crew", "serve-archived-a@example.invalid");
  await f.admin.query("update volunteer_roles set archived=true where tenant_id=$1 and campaign_id=$2", [tenant, projectId]);
  await first("New crew", "serve-archived-b@example.invalid");
  const rows = (await f.admin.query("select name, archived from volunteer_roles where tenant_id=$1 and campaign_id=$2 order by name", [tenant, projectId])).rows;
  expect(rows).toEqual([{ name: "New crew", archived: false }, { name: "Old crew", archived: true }]);
});

it("lets the key that stands for an address go: on accept, with the account, and in the daily clean-up", async () => {
  const role = await newTeam("Forgetting team");
  const key = async (id: string) => (await f.admin.query("select repeat_key from volunteer_invitations where id=$1", [id])).rows[0].repeat_key as string | null;
  const send = (email: string) => inviteToServe(f.db, owner, tenant, { roleId: role, email }, sender);
  // This file has used up the day's invitations by now.
  await f.admin.query("delete from rate_limits where key like 'serving-invitation%'");
  // A yes keeps none, and clears the one an earlier no left.
  const person = await addUser("serve-forget");
  const no = await send(person.email);
  await respondToServing(f.db, person.id, { id: no.id, action: "decline" });
  expect(await key(no.id)).toEqual(expect.any(String));
  // Past the wait the same address is invited again, and this time says yes.
  await waitPassed(no.id);
  const yes = await send(person.email);
  await accept(person.id, yes.id);
  expect(await key(yes.id)).toBeNull();
  expect(await key(no.id)).toBeNull();
  // Deleting the account clears the keys of what it was sent: declined here, and a member pick.
  const leaving = await addUser("serve-forget-gone");
  const declined = await send(leaving.email);
  await respondToServing(f.db, leaving.id, { id: declined.id, action: "decline" });
  expect(await key(declined.id)).toEqual(expect.any(String));
  await deleteMyAccount(f.db, leaving.id, new Date(), { confirm: "DELETE" }, null);
  expect(await key(declined.id)).toBeNull();
  // The clean-up takes a key once the wait is over, and not before.
  const over = await send("serve-forget-over@example.invalid"), waiting = await send("serve-forget-waiting@example.invalid");
  await f.admin.query("update volunteer_invitations set expires_at = now() - interval '32 days', status='expired', email=null where id=$1", [over.id]);
  await f.admin.query("update volunteer_invitations set expires_at = now() - interval '20 days', status='expired', email=null where id=$1", [waiting.id]);
  await f.workerPool.query("select public.retention_run_rule('serving_invitations')");
  expect(await key(over.id)).toBeNull();
  expect(await key(waiting.id)).toEqual(expect.any(String));
  // serving_forget checks nobody; what bounds it is the key. A digest that was not made for a row touches none, and a row's own digest only that row's.
  const keyed = async () => (await f.admin.query("select id, repeat_key from volunteer_invitations where repeat_key is not null order by id")).rows;
  const beforeGuess = await keyed();
  await f.db.execute(sql`select public.serving_forget(array[${"f".repeat(64)}, ${""}])`);
  expect(await keyed()).toEqual(beforeGuess);
  await f.db.execute(sql`select public.serving_forget(array[${(await key(waiting.id))!}])`);
  expect(await keyed()).toEqual(beforeGuess.filter((row) => row.id !== waiting.id));
});

it("tells the person and the leader which invited shift was already full", async () => {
  await f.admin.query("delete from rate_limits where key like 'serving-invitation%'");
  const role = await newTeam("Full team");
  const person = await addUser("serve-full");
  const make = async (title: string, needed: number) => (await roster({ action: "slot", roleId: role, title, startsAt, endsAt, needed })).id!;
  const full = await make("Full shift", 1), free = await make("Free shift", 3), other = await make("Other shift", 2);
  await roster({ action: "volunteer", roleId: role, userId: member, startDate: day });
  await roster({ action: "assign", slotId: full, userId: member });
  const { id } = await inviteToServe(f.db, owner, tenant, { roleId: role, email: person.email, slotIds: [full, free] }, sender);
  const answer = await accept(person.id, id) as { slotIds: string[]; full: { slotId: string }[]; open: { slotId: string }[] };
  expect(answer.slotIds).toEqual([free]);
  expect(answer.full.map((slot) => slot.slotId)).toEqual([full]);
  expect(answer.open.map((slot) => slot.slotId)).toEqual([other]);
  const row = (await listServingInvitations(f.db, owner, tenant, role)).find((entry) => entry.id === id)!;
  expect(row).toMatchObject({ state: "accepted", full: [{ title: "Full shift", startsAt: expect.any(String) }] });
  // Nothing was full: the answer says nothing about it.
  const second = await addUser("serve-full-not");
  const clean = await inviteToServe(f.db, owner, tenant, { roleId: role, email: second.email, slotIds: [other] }, sender);
  expect(await accept(second.id, clean.id)).not.toHaveProperty("full");
});

it("tells someone who serves without a membership that their shift is off or coming, and nothing else", async () => {
  const [on, said] = [await addUser("serve-on"), await addUser("serve-said-no")];
  const role = await newTeam("Notice team");
  const slot = async (title: string) => (await roster({ action: "slot", roleId: role, title, startsAt, endsAt: `${day}T11:00:00Z`, needed: 3 })).id!;
  const off = await slot("Called off"), coming = await slot("Still on");
  for (const person of [on, said]) {
    await inviteToServe(f.db, owner, tenant, { roleId: role, email: person.email, slotIds: [off] }, sender);
    await accept(person.id, (await servingMine(f.db, person.id)).invitations[0].id);
  }
  await roster({ action: "assign", slotId: coming, userId: on.id });
  await changeOwnServing(f.db, said.id, { action: "decline", ministryId: tenant, slotId: off });
  expect(await roster({ action: "reminder", slotId: coming, dueAt: `${day}T07:00:00Z` })).toMatchObject({ sent: true });
  expect(await roster({ action: "reminder", slotId: coming, dueAt: `${day}T08:00:00Z` })).toMatchObject({ sent: false, already: true });
  // Only the person who said no is on it for this one: nobody can be told, and nobody is said to have been.
  expect(await roster({ action: "reminder", slotId: off, dueAt: `${day}T07:00:00Z` })).toMatchObject({ sent: true });
  await roster({ action: "cancel", slotId: off, message: "Closed" });

  const feed = await eventFeed(f.db, on.id);
  expect(feed.map((item) => [item.kind, item.subject, item.href]).sort()).toEqual([["volunteer_cancelled", "Called off", "/account/serving"], ["volunteer_reminder", "Still on", "/account/serving"]]);
  const stored = (await f.admin.query("select kind from crm_notifications where recipient_user_id=$1 order by kind", [on.id])).rows.map((row) => row.kind);
  // No "you were assigned" or "changed" notice reaches them; the reminder of the shift since called off stays stored and unshown.
  expect(stored).toEqual(["volunteer_cancelled", "volunteer_reminder", "volunteer_reminder"]);
  expect(await eventFeed(f.db, said.id)).toEqual([]);
  expect((await f.admin.query("select 1 from crm_notifications where recipient_user_id=$1", [said.id])).rows).toEqual([]);
  expect(await eventFeed(f.db, stranger)).toEqual([]);
  // Reading is theirs alone.
  await readEventNotices(f.db, stranger, feed.map((item) => item.id));
  expect((await eventFeed(f.db, on.id)).every((item) => item.unread)).toBe(true);
  await readEventNotices(f.db, on.id, [feed[0].id]);
  expect((await eventFeed(f.db, on.id)).filter((item) => item.unread)).toHaveLength(1);
  await readEventNotices(f.db, on.id, "all");
  expect((await eventFeed(f.db, on.id)).filter((item) => item.unread)).toEqual([]);
});

it("stops saying a shift was full once the person is on it or it is called off, and offers no called-off shift", async () => {
  const [late, filler] = [await addUser("serve-late"), await addUser("serve-filler")];
  const role = await newTeam("Full team");
  const slot = async (title: string) => (await roster({ action: "slot", roleId: role, title, startsAt, endsAt, needed: 1 })).id!;
  const one = await slot("One place"), gone = await slot("To be cancelled");
  for (const person of [filler, late]) await inviteToServe(f.db, owner, tenant, { roleId: role, email: person.email, slotIds: person === filler ? [one, gone] : [one, gone] }, sender);
  await accept(filler.id, (await servingMine(f.db, filler.id)).invitations[0].id);
  await accept(late.id, (await servingMine(f.db, late.id)).invitations[0].id);
  const full = async () => ((await listServingInvitations(f.db, owner, tenant, role)).flatMap((row) => "full" in row ? row.full ?? [] : [])).map((item) => item.title).sort();
  expect(await full()).toEqual(["One place", "To be cancelled"]);
  await roster({ action: "slot", id: one, roleId: role, title: "One place", startsAt, endsAt, needed: 2 });
  await roster({ action: "assign", slotId: one, userId: late.id });
  expect(await full()).toEqual(["To be cancelled"]);
  await roster({ action: "cancel", slotId: gone });
  expect(await full()).toEqual([]);
  await expect(inviteToServe(f.db, owner, tenant, { roleId: role, email: "serve-new@example.invalid", slotIds: [gone] }, sender)).rejects.toMatchObject({ status: 400 });
});
