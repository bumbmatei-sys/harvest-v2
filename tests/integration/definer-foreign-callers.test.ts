import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
process.env.BETTER_AUTH_SECRET ||= "synthetic-definer-test-secret-0123456789";
import { createHash, randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { users } from "../../src/db/schema";
import { blankMinisterProfile, dayAfter } from "../../src/lib/minister-profile";
import { setChurchDirectoryOptIn } from "../../src/server/church-directory";
import { createCommunity } from "../../src/server/communities";
import { saveEvent, setEventPlacement, transitionEvent } from "../../src/server/events";
import { saveMinisterProfile } from "../../src/server/minister-profile";
import { declineInvitation, inviteMember, previewInvitation } from "../../src/server/access";
import { saveMinistryProfile } from "../../src/server/ministry-profile";
import { staffVerifyChurch } from "../../src/server/platform/church-directory";
import { withUser } from "../../src/server/tenancy";
import { createWorkspace, putMember } from "../../src/server/workspaces";
import { testDatabase } from "../database";
import { passSecondCheck } from "../staff-check";

// U01-01: functions that run with the owner's rights, called straight as the app role by someone who is not of the ministry (or not the person), each beside
// the rightful caller so a refusal cannot pass because nothing was there. Synthetic rows.
const staff = "df-staff", owner = "df-owner", member = "df-member", other = "df-other", stranger = "df-stranger", listed = "df-listed";
const when = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();
let f: Awaited<ReturnType<typeof testDatabase>>;
let church: string, theirs: string, community: string, event: string, live: string;
const call = async <T>(user: string, query: ReturnType<typeof sql>) => (await withUser(f.db, user, (tx) => tx.execute<{ v: T }>(query))).rows[0].v;

/** As `call`, with the current-ministry setting pointed at the ministry attacked: the worst a server mistake could hand the function. */
const within = async <T>(user: string, tenant: string, query: ReturnType<typeof sql>) => (await withUser(f.db, user, async (tx) => {
  await tx.execute(sql`select set_config('app.tenant_id', ${tenant}, true)`);
  return tx.execute<{ v: T }>(query);
})).rows[0].v;

async function ministry(person: string) {
  const tenant = (await createWorkspace(f.db, person, `Fixture ${person}`, "church")).tenantId;
  await saveMinistryProfile(f.db, person, tenant, { version: 0, published: true, fields: { name: { value: `Fixture ${person}`, visibility: "public" } } });
  await setChurchDirectoryOptIn(f.db, person, tenant, { optedIn: true });
  await staffVerifyChurch(f.db, staff, tenant, { verified: true });
  return tenant;
}

beforeAll(async () => {
  vi.stubEnv("HARVEST_COMMUNITIES", "enabled");
  vi.stubEnv("BETTER_AUTH_URL", "http://localhost:3000");
  f = await testDatabase({ migrationOwner: true });
  await passSecondCheck(f.admin);
  await f.db.insert(users).values([staff, owner, member, other, stranger, listed].map((id) => ({ id, name: id, email: `${id}@example.invalid`, emailVerified: true })));
  await f.admin.query("select public.platform_staff_grant($1, 'admin', 'ops@harvest')", [staff]);
  church = await ministry(owner);
  theirs = await ministry(other);
  await putMember(f.db, owner, church, `${member}@example.invalid`, "member");
  community = (await createCommunity(f.db, owner, church, { name: "Fixture circle", slug: "fixture-circle" })).id;
  await f.admin.query("update communities set status = 'published', visibility = 'listed' where id = $1", [community]);
  await f.admin.query("insert into community_memberships (tenant_id, community_id, user_id, status) values ($1, $2, $3, 'active')", [church, community, member]);
  await f.admin.query("insert into entitlements (tenant_id, id, user_id, resource_type, resource_id, source) values ($1, $2, $3, 'community', $4, 'admin_grant')", [church, randomUUID(), member, community]);
  event = randomUUID();
  await saveEvent(f.db, owner, church, event, { version: 0, title: "Fixture evening", description: "Synthetic.", timeZone: "UTC", startsAt: when(600), endsAt: when(700), capacity: null, joinUrl: null, location: null, reminderMinutes: null });
  await transitionEvent(f.db, owner, church, event, { action: "publish", version: 1 });
  await setEventPlacement(f.db, owner, church, event, community, true);
  const cover = randomUUID(); live = randomUUID();
  await f.admin.query(`insert into community_picture_files (id, tenant_id, community_id, uploader_id, key, name, mime, size, checksum, status)
    values ($1, $2, $3, $4, 'workspaces/'||$2::uuid::text||'/communities/'||$3::uuid::text||'/picture/'||$1::uuid::text, 'cover.jpg', 'image/jpeg', 8, repeat('a', 64), 'ready')`, [cover, church, community, owner]);
  await f.admin.query(`insert into community_live_events (tenant_id, community_id, id, title, provider_video_id, scheduled_start, state, reminder_minutes, cover_file_id, created_by)
    values ($1, $2, $3, 'Fixture stream', 'abcdefghijk', now() + interval '30 minutes', 'scheduled', 60, $4, $5)`, [church, community, live, cover, owner]);
}, 240_000);
afterAll(async () => { vi.unstubAllEnvs(); await f?.close(); });

describe("functions with the owner's rights, called by someone they are not for", () => {
  it("church_listing_owner: reads and claims for the ministry's own owner only", async () => {
    const read = (user: string, action: string) => call<Record<string, unknown> | null>(user, sql`select public.church_listing_owner(${church}::uuid, ${action}, 'website', 'x') as v`);
    for (const person of [other, member, stranger]) for (const action of ["read", "claim", "confirm"]) expect(await read(person, action), `${person} ${action}`).toBeNull();
    expect(await read(owner, "read")).toMatchObject({ optedIn: true, state: "listed" });
  });
  it("serving_mail_blocked: tells nobody else whether an address is blocked", async () => {
    const ask = (user: string) => within<boolean>(user, church, sql`select public.serving_mail_blocked(${church}::uuid, ${`${stranger}@example.invalid`}) as v`);
    // "Blocked" is the refusal: it says nothing about the address.
    for (const person of [other, member, stranger]) expect(await ask(person), person).toBe(true);
    expect(await ask(owner)).toBe(false);
  });
  it("event_community_ids: gives another ministry's event to no one", async () => {
    const ask = (user: string, tenant = church) => call<{ outcome: string; data?: string[] }>(user, sql`select public.event_community_ids(${tenant}::uuid, ${event}::uuid) as v`);
    for (const person of [other, member, stranger]) expect(await ask(person), person).toEqual({ outcome: "not_found" });
    expect(await ask(other, theirs)).toEqual({ outcome: "not_found" });
    expect(await ask(owner)).toEqual({ outcome: "ok", data: [community] });
  });
  it("events_series_operate: answers nothing about another ministry's event", async () => {
    const ask = (user: string, tenant = church, action = "info") => call<{ outcome: string }>(user, sql`select public.events_series_operate(${tenant}::uuid, ${event}::uuid, ${action}, '{}'::jsonb) as v`);
    for (const person of [other, stranger]) for (const action of ["info", "cancel", "publish"]) expect((await ask(person, church, action)).outcome, `${person} ${action}`).toBe("not_found");
    expect((await ask(other, theirs)).outcome).toBe("not_found");
    expect((await ask(owner)).outcome).toBe("ok");
    expect((await f.admin.query("select status from events where id = $1", [event])).rows[0].status).toBe("published");
  });
  it("community_live_cover: hands the picture's address to readers of the community only", async () => {
    const ask = (user: string) => call<{ name: string } | null>(user, sql`select public.community_live_cover('fixture-circle', ${live}::uuid) as v`);
    for (const person of [other, stranger]) expect(await ask(person), person).toBeNull();
    expect(await ask(member)).toMatchObject({ name: "cover.jpg" });
    expect(await ask(owner)).toMatchObject({ name: "cover.jpg" });
  });
  it("community_live_reminders: makes and returns reminders for the caller's own communities only", async () => {
    const ask = (user: string) => call<{ title: string }[]>(user, sql`select public.community_live_reminders(array['fixture-circle', 'no-such-place']) as v`);
    const made = async () => (await f.admin.query("select recipient_user_id from event_notices where live_event_id = $1 order by 1", [live])).rows.map((row) => row.recipient_user_id);
    for (const person of [other, stranger]) expect(await ask(person), person).toEqual([]);
    expect(await made()).toEqual([]);
    expect(await ask(member)).toMatchObject([{ title: "Fixture stream" }]);
    expect(await made()).toEqual([member]);
  });
  it("community_invite_decline: only the invited, verified address can turn an invitation down", async () => {
    const id = randomUUID(), hash = (value: string) => createHash("sha256").update(value).digest("hex");
    await f.admin.query("insert into community_invites (id, tenant_id, community_id, email_hash, email_hint, token_hash, expires_at, created_by) values ($1, $2, $3, $4, 's***', $5, now() + interval '1 day', $6)",
      [id, church, community, hash(`${stranger}@example.invalid`), hash("token"), owner]);
    const decline = (user: string) => call<string>(user, sql`select public.community_invite_decline(${id}::uuid) as v`);
    const declined = async () => (await f.admin.query("select declined_at from community_invites where id = $1", [id])).rows[0].declined_at as Date | null;
    for (const person of [other, owner, member]) expect(await decline(person), person).toBe("not_found");
    expect(await declined()).toBeNull();
    expect(await decline(stranger)).toBe("declined");
    expect(await declined()).not.toBeNull();
  });
  it("inquiry_withdraw: only the sending church takes its invitation back", async () => {
    const minister = (await saveMinisterProfile(f.db, listed, { ...blankMinisterProfile("Listed Person"), roles: ["teacher"], adult: true, visibility: "churches", availability: "available",
      availableUntil: dayAfter(new Date().toISOString().slice(0, 10), 30) })).profile.id;
    expect(await call<string>(owner, sql`select public.inquiry_invite(${church}::uuid, ${minister}::uuid, ${JSON.stringify({ role: "Preacher", message: "Please preach" })}::jsonb) as v`)).toBe("sent");
    const row = async () => (await f.admin.query("select id, status from inquiries where sender_tenant_id = $1", [church])).rows[0] as { id: string; status: string };
    const withdraw = async (user: string, tenant: string) => call<boolean>(user, sql`select public.inquiry_withdraw(${tenant}::uuid, ${(await row()).id}::uuid) as v`);
    for (const [person, tenant] of [[other, church], [member, church], [stranger, church], [other, theirs]]) expect(await withdraw(person, tenant), person).toBe(false);
    expect((await row()).status).toBe("sent");
    expect(await withdraw(owner, church)).toBe(true);
    expect((await row()).status).toBe("withdrawn");
  });
  it("workspace_invitation_preview and workspace_invitation_decline: only the invited account learns who invites, or turns it down", async () => {
    const { acceptUrl } = await inviteMember(f.db, owner, church, { email: `${stranger}@example.invalid`, role: "member" });
    const token = /[A-Za-z0-9_-]{43}/.exec(acceptUrl)![0];
    const status = async () => (await f.admin.query("select status from workspace_invitations where tenant_id = $1 and email = $2", [church, `${stranger}@example.invalid`])).rows[0].status as string;
    for (const person of [other, owner, member]) {
      // Another account is told whose invitation it is (it holds the link), never the ministry or the inviter.
      expect(await previewInvitation(f.db, person, token), person).toEqual({ state: "other", email: "d•••@example.invalid" });
      await expect(declineInvitation(f.db, person, token), person).rejects.toMatchObject({ status: 404 });
    }
    expect(await status()).toBe("pending");
    expect(await previewInvitation(f.db, stranger, token)).toMatchObject({ state: "ready", ministry: expect.any(String) });
    await declineInvitation(f.db, stranger, token);
    expect(await status()).toBe("declined");
  });
  it("catalog_ministry: names the ministry only of a product that is published and may be opened", async () => {
    await f.admin.query("insert into catalog_items(tenant_id,id,kind,slug,title,state,visibility) values($1,$2,'download','fixture-open','Open','published','listed'),($1,$3,'download','fixture-held','Held','draft','listed')",
      [church, randomUUID(), randomUUID()]);
    const ask = (slug: string) => call<string | null>(other, sql`select public.catalog_ministry(${slug}) as v`);
    expect(await ask("fixture-held")).toBeNull();
    expect(await ask("no-such-product")).toBeNull();
    expect(await ask("fixture-open")).toBe(church);
  });
});
