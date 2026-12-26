import { afterAll, beforeAll, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
process.env.BETTER_AUTH_SECRET ||= "synthetic-serving-test-secret-0123456789";
import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { users } from "../../src/db/schema";
import { blankMinisterProfile, dayAfter, type MinisterProfileInput } from "../../src/lib/minister-profile";
import { setChurchDirectoryOptIn } from "../../src/server/church-directory";
import { saveMinistryProfile } from "../../src/server/ministry-profile";
import { saveMinisterProfile } from "../../src/server/minister-profile";
import { staffVerifyChurch } from "../../src/server/platform/church-directory";
import { withUser } from "../../src/server/tenancy";
import { createWorkspace, putMember } from "../../src/server/workspaces";
import { changeMemberAccess } from "../../src/server/access";
import { testDatabase } from "../database";
import { inviteToServe, listServingInvitations, respondToServing, servingMine } from "../../src/server/serving";
import { changeVolunteerRoster } from "../../src/server/volunteer-roster";
import { actOnChurchInquiry, actOnInvitation, churchInquiryCount } from "../../src/server/inquiries";
import { passSecondCheck } from "../staff-check";

const staff = "iq-staff", pastor = "iq-pastor", member = "iq-member", other = "iq-other", asker = "iq-asker", listed = "iq-listed", quiet = "iq-quiet";
const today = new Date().toISOString().slice(0, 10);
let f: Awaited<ReturnType<typeof testDatabase>>;
let church: string, unverified: string, minister: string, silent: string;
const run = async <T>(user: string, query: ReturnType<typeof sql>) => (await withUser(f.db, user, (tx) => tx.execute<{ v: T }>(query))).rows[0]?.v;
const invite = (user: string, tenant: string, id: string, message = "Please preach") => run<string>(user, sql`select public.inquiry_invite(${tenant}::uuid, ${id}::uuid, ${JSON.stringify({ role: "Preacher", message })}::jsonb) as v`);
const invitations = (user: string, tenant: string) => run<Record<string, unknown>[] | null>(user, sql`select public.inquiry_invitations(${tenant}::uuid) as v`);
const mine = (user: string) => run<{ received: Record<string, unknown>[]; sent: Record<string, unknown>[] }>(user, sql`select public.inquiry_mine() as v`);
const act = (user: string, id: unknown, action: string, reply = "", reason: string | null = null) => run<boolean>(user, sql`select public.inquiry_mine_act(${id}::uuid, ${action}, ${reply}, ${reason}) as v`);
const contact = (user: string, tenant: string, email = false) => run<string>(user, sql`select public.inquiry_church_send(${tenant}::uuid, 'visit', 'May I visit?', ${email}, '2027-01-10') as v`);
const inbox = (user: string, tenant: string) => run<Record<string, unknown>[] | null>(user, sql`select public.inquiry_church_list(${tenant}::uuid) as v`);

async function ministry(owner: string, verified: boolean) {
  const tenant = (await createWorkspace(f.db, owner, `Fixture ${owner}`, "church")).tenantId;
  await saveMinistryProfile(f.db, owner, tenant, { version: 0, published: true, fields: { name: { value: `Fixture ${owner}`, visibility: "public" } } });
  await setChurchDirectoryOptIn(f.db, owner, tenant, { optedIn: true });
  if (verified) await staffVerifyChurch(f.db, staff, tenant, { verified: true });
  return tenant;
}
const listing = (name: string, extra: Partial<MinisterProfileInput> = {}): MinisterProfileInput => ({ ...blankMinisterProfile(name), roles: ["teacher"], adult: true,
  visibility: "churches", availability: "available", availableUntil: dayAfter(today, 30), ...extra });

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  await passSecondCheck(f.admin);
  await f.db.insert(users).values([staff, pastor, member, other, asker, listed, quiet].map((id) => ({ id, name: id, email: `${id}@example.invalid` })));
  await f.admin.query("select public.platform_staff_grant($1, 'admin', 'ops@harvest')", [staff]);
  church = await ministry(pastor, true);
  unverified = await ministry(other, false);
  await putMember(f.db, pastor, church, `${member}@example.invalid`, "member");
  minister = (await saveMinisterProfile(f.db, listed, listing("Listed Person"))).profile.id;
  silent = (await saveMinisterProfile(f.db, quiet, listing("Quiet Person", { availability: "not_accepting" }))).profile.id;
}, 240_000);
afterAll(async () => { await f?.close(); });

it("lets only an owner or admin of a verified church invite, once while unanswered, and not someone who accepts none", async () => {
  expect(await invite(member, church, minister)).toBe("missing");
  expect(await invite(other, unverified, minister)).toBe("missing");
  expect(await invite(other, church, minister)).toBe("missing");
  expect(await invite(pastor, church, silent)).toBe("unavailable");
  expect(await invite(pastor, church, minister)).toBe("sent");
  expect(await invite(pastor, church, minister)).toBe("pending");
  expect(await invitations(member, church)).toBeNull();
  const rows = await invitations(pastor, church);
  expect(rows).toHaveLength(1);
  expect(rows![0]).toMatchObject({ name: "Listed Person", status: "sent" });
  expect(JSON.stringify(rows)).not.toMatch(/iq-|example\.invalid/);
});

it("shows it to that minister alone, who accepts with a reply that creates nothing else", async () => {
  expect((await mine(asker)).received).toEqual([]);
  const [received] = (await mine(listed)).received;
  expect(received).toMatchObject({ name: `Fixture ${pastor}`, role: "Preacher", status: "sent" });
  expect(await act(asker, received.id, "accept")).toBe(false);
  expect(await act(listed, received.id, "accept", "Gladly")).toBe(true);
  expect(await act(listed, received.id, "decline")).toBe(false);
  expect((await invitations(pastor, church))![0]).toMatchObject({ status: "accepted", reply: "Gladly" });
  const counts = await f.admin.query("select (select count(*) from workspace_members where user_id = $1)::int as members, (select count(*) from contacts where tenant_id = $2)::int as contacts", [listed, church]);
  expect(counts.rows[0]).toEqual({ members: 0, contacts: 0 });
});

it("invites a minister who accepted onto a team by account, and only an invitation of their own puts them there", async () => {
  const [accepted] = (await invitations(pastor, church))!;
  // A serving invitation is shown only to a confirmed address, as for every invited person.
  await f.admin.query("update users set email_verified = true where id = $1", [listed]);
  const team = (await changeVolunteerRoster(f.db, pastor, church, { action: "role", name: "Teaching team" })).id!;
  const invite = (user: string, inquiryId: unknown) => inviteToServe(f.db, user, church, { roleId: team, inquiryId }, async () => undefined);
  await expect(invite(pastor, randomUUID())).rejects.toMatchObject({ status: 404 });
  await expect(invite(member, accepted.id)).rejects.toMatchObject({ status: 404 });
  const { id } = await invite(pastor, accepted.id);
  const list = await listServingInvitations(f.db, pastor, church, team);
  expect(list).toEqual([expect.objectContaining({ state: "pending", name: "Listed Person" })]);
  expect(JSON.stringify(list)).not.toContain("example.invalid");
  // Someone who runs the teams without being an owner or admin sees the same name.
  await changeMemberAccess(f.db, pastor, church, { userId: member, role: "collaborator", grants: { volunteers: "manage" } });
  expect(await listServingInvitations(f.db, member, church, team)).toEqual([expect.objectContaining({ name: "Listed Person" })]);
  await changeMemberAccess(f.db, pastor, church, { userId: member, role: "member", grants: {} });
  expect((await servingMine(f.db, listed)).invitations).toEqual([expect.objectContaining({ id, team: "Teaching team" })]);
  expect((await f.admin.query("select count(*)::int as n from volunteers where tenant_id = $1", [church])).rows[0].n).toBe(0);
  await respondToServing(f.db, listed, { id, action: "accept", adult: true });
  expect((await f.admin.query("select account_id from volunteers where tenant_id = $1", [church])).rows).toEqual([{ account_id: listed }]);
});

it("reports and blocks without telling the church it was blocked", async () => {
  expect(await invite(pastor, church, minister, "Second")).toBe("sent");
  const received = (await mine(listed)).received.find((row) => row.status === "sent")!;
  expect(await act(listed, received.id, "report", "", "safety")).toBe(true);
  expect(await run<unknown[]>(staff, sql`select public.platform_inquiry_reports(null, null) as v`)).toHaveLength(1);
  await expect(run(pastor, sql`select public.platform_inquiry_resolve(${received.id}::uuid) as v`)).rejects.toThrow();
  expect(await run<boolean>(staff, sql`select public.platform_inquiry_resolve(${received.id}::uuid) as v`)).toBe(true);
  expect(await run<unknown[]>(staff, sql`select public.platform_inquiry_reports(null, null) as v`)).toHaveLength(0);
  await expect(run(pastor, sql`select public.platform_inquiry_reports(null, null) as v`)).rejects.toThrow();
  expect(await act(listed, received.id, "block")).toBe(true);
  expect((await mine(listed)).received).toEqual([]);
  expect(await invite(pastor, church, minister, "Third")).toBe("unavailable");
});

it("lets a person ask a listed church, sharing the address only on request, and lets the church answer or block", async () => {
  expect(await contact(asker, unverified)).toBe("missing");
  expect(await contact(asker, church)).toBe("sent");
  expect(await contact(asker, church)).toBe("pending");
  expect(await inbox(member, church)).toBeNull();
  expect(await inbox(other, church)).toBeNull();
  const [first] = (await inbox(pastor, church))!;
  expect(first).toMatchObject({ name: asker, email: null, purpose: "visit", visitOn: "2027-01-10" });
  expect(await run<boolean>(pastor, sql`select public.inquiry_church_answer(${church}::uuid, ${first.id}::uuid, 'accepted', 'Sunday at ten') as v`)).toBe(true);
  expect((await mine(asker)).sent[0]).toMatchObject({ status: "accepted", reply: "Sunday at ten" });
  expect(await contact(asker, church, true)).toBe("sent");
  const second = (await inbox(pastor, church))!.find((row) => row.status === "sent")!;
  expect(second.email).toBe(`${asker}@example.invalid`);
  expect(await run<boolean>(pastor, sql`select public.inquiry_church_block(${church}::uuid, ${second.id}::uuid) as v`)).toBe(true);
  // Blocked: the same answer as a church that cannot receive anything.
  expect(await contact(asker, church)).toBe("missing");
});

it("lets only the writer take a request back, with its words and address gone at once", async () => {
  const late = "iq-late";
  await f.db.insert(users).values({ id: late, name: late, email: `${late}@example.invalid` });
  expect(await contact(late, church, true)).toBe("sent");
  const [row] = (await mine(late)).sent as { id: string }[];
  const withdraw = (user: string) => run<boolean>(user, sql`select public.inquiry_mine_withdraw(${row.id}::uuid) as v`);
  expect(await withdraw(asker)).toBe(false);
  expect(await withdraw(late)).toBe(true);
  expect((await mine(late)).sent).toEqual([]);
  expect((await inbox(pastor, church))!.some((item) => item.id === row.id)).toBe(false);
  expect((await f.admin.query("select message, sender_email, status from inquiries where id = $1", [row.id])).rows[0]).toEqual({ message: "", sender_email: "", status: "withdrawn" });
});

it("does not treat a collaborator's grants as an owner or admin, and keeps an invitation's answer out of its writer's export", async () => {
  const helper = "iq-helper";
  await f.db.insert(users).values({ id: helper, name: helper, email: `${helper}@example.invalid` });
  await f.admin.query("insert into workspace_members(tenant_id, user_id, role_id) values ($1, $2, 'collaborator')", [church, helper]);
  await f.admin.query("insert into workspace_member_access(tenant_id, user_id, area, level, granted_by) values ($1,$2,'settings','manage',$3), ($1,$2,'crm','view',$3)", [church, helper, pastor]);
  expect(await inbox(helper, church)).toBeNull();
  expect(await invitations(helper, church)).toBeNull();
  expect(await invite(helper, church, minister)).toBe("missing");
  const written = JSON.stringify(await run(pastor, sql`select public.account_export() as v`));
  expect(written).toContain("Please preach");
  expect(written).not.toContain("Gladly");
});

it("answers the menu with the open number alone, to the same owner or admin only", async () => {
  const counted = "iq-counted";
  await f.db.insert(users).values({ id: counted, name: counted, email: `${counted}@example.invalid` });
  const before = (await churchInquiryCount(f.db, pastor, church)).open!;
  expect(await contact(counted, church, true)).toBe("sent");
  const answer = await churchInquiryCount(f.db, pastor, church);
  expect(answer).toEqual({ open: before + 1 });
  expect(JSON.stringify(answer)).not.toMatch(/iq-|example\.invalid|May I visit/);
  // A member and a church with no listing get the same "no list", not an error; another ministry's owner is refused by the workspace check.
  expect(await churchInquiryCount(f.db, member, church)).toEqual({ open: null });
  expect(await churchInquiryCount(f.db, other, unverified)).toEqual({ open: null });
  await expect(churchInquiryCount(f.db, other, church)).rejects.toMatchObject({ status: 403 });
  await run(counted, sql`select public.account_delete('DELETE') as v`);
});

it("lets the minister decline, once, and tells the church", async () => {
  const declining = "iq-declining";
  await f.db.insert(users).values({ id: declining, name: declining, email: `${declining}@example.invalid` });
  const profile = (await saveMinisterProfile(f.db, declining, listing("Declining Person"))).profile.id;
  expect(await invite(pastor, church, profile)).toBe("sent");
  const [received] = (await mine(declining)).received;
  expect(await act(declining, received.id, "decline", "Not this year")).toBe(true);
  expect(await act(declining, received.id, "accept")).toBe(false);
  expect((await invitations(pastor, church))!.find((row) => row.ministerId === profile)).toMatchObject({ status: "declined", reply: "Not this year" });
  // The same ministry may ask them again only 30 days after the no, and is told from when.
  expect(await invite(pastor, church, profile, "At once")).toBe("wait");
  const { againFrom } = (await invitations(pastor, church))!.find((row) => row.ministerId === profile) as unknown as { againFrom: string };
  expect(new Date(againFrom).getTime()).toBeGreaterThan(Date.now() + 29 * 86_400_000);
  await f.admin.query("update inquiries set answered_at = now() - interval '31 days' where sender_tenant_id = $1 and minister_id = $2", [church, profile]);
  expect((await invitations(pastor, church))!.find((row) => row.ministerId === profile)).toMatchObject({ againFrom: null });
  expect(await invite(pastor, church, profile, "A month on")).toBe("sent");
  await run(declining, sql`select public.account_delete('DELETE') as v`);
});

it("closes what had no answer for 30 days: dropped for the receiver, \"No answer\" for the sender, and it can be sent again", async () => {
  const late = "iq-silent", minute = "iq-unhurried";
  await f.db.insert(users).values([late, minute].map((id) => ({ id, name: id, email: `${id}@example.invalid` })));
  const profile = (await saveMinisterProfile(f.db, minute, listing("Unhurried Person"))).profile.id;
  await expect(run(pastor, sql`select public.inquiry_invite(${church}::uuid, ${profile}::uuid, ${JSON.stringify({ message: "Come", pay: "500 euro" })}::jsonb) as v`)).rejects.toThrow();
  expect(await run<string>(pastor, sql`select public.inquiry_invite(${church}::uuid, ${profile}::uuid, ${JSON.stringify({ message: "Come", travel: "covered", pay: "honorarium" })}::jsonb) as v`)).toBe("sent");
  expect((await mine(minute)).received[0]).toMatchObject({ travel: "covered", pay: "honorarium", status: "sent" });
  expect(await contact(late, church)).toBe("sent");
  const open = (await churchInquiryCount(f.db, pastor, church)).open!;
  const [received] = (await mine(minute)).received, [asked] = (await mine(late)).sent as { id: string }[];

  await f.admin.query("update inquiries set created_at = now() - interval '29 days' where id in ($1,$2)", [received.id, asked.id]);
  expect((await mine(minute)).received).toHaveLength(1);
  await f.admin.query("update inquiries set created_at = now() - interval '31 days' where id in ($1,$2)", [received.id, asked.id]);
  expect((await mine(minute)).received).toEqual([]);
  expect((await inbox(pastor, church))!.some((row) => row.id === asked.id)).toBe(false);
  expect((await churchInquiryCount(f.db, pastor, church)).open).toBe(open - 1);
  expect((await mine(late)).sent[0]).toMatchObject({ status: "expired" });
  expect((await invitations(pastor, church))!.find((row) => row.ministerId === profile)).toMatchObject({ status: "expired", travel: "covered" });

  await expect(actOnInvitation(f.db, minute, String(received.id), { action: "accept" })).rejects.toMatchObject({ status: 409, message: "This had no answer for 30 days, so it is closed" });
  await expect(actOnChurchInquiry(f.db, pastor, church, asked.id, { action: "accept" })).rejects.toMatchObject({ status: 409 });
  expect((await f.admin.query("select status from inquiries where id in ($1,$2)", [received.id, asked.id])).rows.map((row) => row.status)).toEqual(["sent", "sent"]);

  expect(await invite(pastor, church, profile, "Again")).toBe("sent");
  expect(await contact(late, church)).toBe("sent");
  expect((await mine(minute)).received).toHaveLength(1);
  expect((await f.admin.query("select status from inquiries where id in ($1,$2)", [received.id, asked.id])).rows.map((row) => row.status)).toEqual(["expired", "expired"]);
  await run(minute, sql`select public.account_delete('DELETE') as v`);
  await run(late, sql`select public.account_delete('DELETE') as v`);
});

it("gives the app role no direct way to the tables", async () => {
  await expect(run(asker, sql`select count(*) as v from inquiries`)).rejects.toThrow();
  await expect(run(asker, sql`select count(*) as v from inquiry_blocks`)).rejects.toThrow();
});

it("exports and deletes with the account, and ages out", async () => {
  const data = JSON.stringify(await run(asker, sql`select public.account_export() as v`));
  expect(data.match(/"kind":"sent"/g)).toHaveLength(2);
  await run(asker, sql`select public.account_delete('DELETE') as v`);
  await run(listed, sql`select public.account_delete('DELETE') as v`);
  await run("iq-late", sql`select public.account_delete('DELETE') as v`);
  expect((await f.admin.query("select count(*)::int as n from inquiries")).rows[0].n).toBe(0);
  expect((await f.admin.query("select count(*)::int as n from inquiry_blocks")).rows[0].n).toBe(0);
  expect(await invite(pastor, church, silent)).toBe("unavailable");
  await f.admin.query("insert into inquiries (church_id, sender_id, sender_name, purpose, message, created_at) values ($1, $2, 'Old', 'contact', 'Old', now() - interval '366 days')", [church, staff]);
  await f.workerPool.query("select public.retention_run_rule('inquiries')");
  expect((await f.admin.query("select count(*)::int as n from inquiries")).rows[0].n).toBe(0);
});
