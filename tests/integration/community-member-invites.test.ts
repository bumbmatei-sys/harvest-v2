import { sql } from "drizzle-orm";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { users } from "@/db/schema";
import { message } from "@/i18n/messages";
import { decideApplication } from "@/server/community-applications";
import { enterCommunity, getPublicCommunity } from "@/server/community-joining";
import { memberInvitation } from "@/server/community-member-invites";
import { createCommunity } from "@/server/communities";
import { withUser } from "@/server/tenancy";
import { createWorkspace } from "@/server/workspaces";
import { testDatabase } from "../database";

vi.mock("server-only", () => ({}));

const owner = "invite-link-owner", other = "invite-link-other", joiner = "invite-link-joiner";
const applicant = "invite-link-applicant", banned = "invite-link-banned", member = "invite-link-member";
const returning = "invite-link-returning", newcomer = "invite-link-newcomer", late = "invite-link-late";
const slug = "synthetic-invite-link", otherSlug = "synthetic-invite-other";
let f: Awaited<ReturnType<typeof testDatabase>>;
let tenant: string, id: string;
const fetchSpy = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Outbound calls are disabled"));

const join = (user: string, status = "active") => f.admin.query(`
  with m as (insert into community_memberships (tenant_id, community_id, user_id, status) values ($1,$2,$3,$4)
    on conflict (tenant_id, community_id, user_id) do update set status = excluded.status returning tenant_id)
  insert into entitlements (tenant_id, user_id, resource_type, resource_id, source) select $1, $3, 'community', $2, 'admin_grant' from m
    where $4 = 'active' on conflict do nothing`, [tenant, id, user, status]);
const setCommunity = (assignments: string) => f.admin.query(`update communities set ${assignments} where id = $1`, [id]);

beforeAll(async () => {
  vi.stubEnv("BETTER_AUTH_URL", "https://invites.example.invalid");
  vi.stubEnv("BETTER_AUTH_SECRET", "synthetic-member-invites-test-key-1234567");
  f = await testDatabase({ migrationOwner: true });
  await f.db.insert(users).values([owner, other, joiner, applicant, banned, member, returning, newcomer, late].map((id) =>
    ({ id, name: "Synthetic " + id, email: id + "@example.invalid", emailVerified: true })));
  tenant = (await createWorkspace(f.db, owner, "Synthetic invite ministry")).tenantId;
  const foreign = (await createWorkspace(f.db, other, "Synthetic other ministry")).tenantId;
  id = (await createCommunity(f.db, owner, tenant, { name: "Synthetic invites", slug })).id;
  await createCommunity(f.db, other, foreign, { name: "Synthetic other", slug: otherSlug });
  await f.admin.query("update communities set status = 'published', visibility = 'listed', allow_open = true");
  await f.admin.query("insert into community_memberships (tenant_id, community_id, user_id, status) values ($1,$2,$3,'banned')", [tenant, id, banned]);
  await join(member);
}, 120_000);
afterAll(async () => {
  expect(fetchSpy).not.toHaveBeenCalled();
  fetchSpy.mockRestore();
  vi.unstubAllEnvs();
  await f?.close();
});

async function link(action: "get" | "reset" = "get", inviter = owner) {
  const result = await memberInvitation(f.db, inviter, slug, action);
  if (!("url" in result)) throw new Error("Missing invite URL");
  return { ...result, token: new URL(result.url).searchParams.get("invite")! };
}
const enter = (user: string, token: string, address = slug, extra: Record<string, unknown> = {}) =>
  enterCommunity(f.db, user, address, { invite: token, rulesVersion: 0, adult: true, ...extra });
const refusal = (key: Parameters<typeof message>[0], status: number) => ({ status, message: message(key) });

it("stays off until an owner or admin switches member links on", async () => {
  expect((await f.admin.query("select member_invites_enabled from communities where id = $1", [id])).rows).toEqual([{ member_invites_enabled: false }]);
  await expect(link()).rejects.toMatchObject({ status: 409 });
  await expect(memberInvitation(f.db, member, slug, "settings", { enabled: true })).rejects.toMatchObject({ status: 403 });
  expect(await memberInvitation(f.db, owner, slug, "settings", { enabled: true })).toEqual({ enabled: true });
});

it("keeps the existing link, rotates it, and records the one successful join", async () => {
  const first = await link();
  expect(await link()).toEqual(first);
  expect(await getPublicCommunity(f.db, slug, first.token)).toMatchObject({ invited: true });
  const next = await link("reset");
  expect(next.token).not.toBe(first.token);
  expect(await getPublicCommunity(f.db, slug, first.token)).toMatchObject({ invited: false });
  await expect(enter(joiner, first.token)).rejects.toMatchObject({ status: 404 });
  expect(await enter(joiner, next.token)).toEqual({ outcome: "joined" });
  expect(await enter(joiner, next.token)).toEqual({ outcome: "already_member" });
  expect((await link()).count).toBe(1);
  expect((await f.admin.query("select inviter_id, invitee_id from community_member_invite_referrals")).rows)
    .toEqual([{ inviter_id: owner, invitee_id: joiner }]);
  expect((await f.admin.query("select action, metadata from audit_logs where actor_id = $1 and target_id = $2", [joiner, id])).rows)
    .toEqual([{ action: "community.member_invite_join", metadata: { inviter: owner } }]);
  const { rows } = await f.admin.query("select token_hash from community_member_invite_links");
  expect(rows[0].token_hash).toMatch(/^[a-f0-9]{64}$/);
  expect(rows[0].token_hash).not.toBe(next.token.slice(2));
});

it("lets a plain member invite, and replaces a link made under an earlier signing key", async () => {
  const before = await link("get", member);
  vi.stubEnv("BETTER_AUTH_SECRET", "synthetic-member-invites-rotated-key-7654321");
  try {
    const after = await link("get", member);
    expect(after.token).not.toBe(before.token);
    expect(await link("get", member)).toEqual(after);
    await expect(enter(newcomer, before.token)).rejects.toMatchObject({ status: 404 });
    expect(await enter(newcomer, after.token)).toEqual({ outcome: "joined" });
    expect((await f.admin.query("select inviter_id from community_member_invite_referrals where invitee_id = $1", [newcomer])).rows)
      .toEqual([{ inviter_id: member }]);
  } finally {
    vi.stubEnv("BETTER_AUTH_SECRET", "synthetic-member-invites-test-key-1234567");
  }
});

it("never bypasses admission: invite-only and hidden communities, rules, questions and the adult flag", async () => {
  const { token } = await link();
  await setCommunity("allow_open = false, allow_apply = false");
  await expect(enter(applicant, token)).rejects.toMatchObject(refusal("Errors.communityJoinUnavailable", 409));
  await setCommunity("allow_open = true, visibility = 'hidden'");
  await expect(enter(applicant, token)).rejects.toMatchObject(refusal("Errors.communityNotFound", 404));
  expect(await getPublicCommunity(f.db, slug, token)).toBeNull();
  await setCommunity("visibility = 'listed', rules_version = 2");
  await expect(enter(applicant, token)).rejects.toMatchObject(refusal("Errors.communityRulesChanged", 409));
  await setCommunity("rules_version = 0, questions_version = 3");
  await expect(enter(applicant, token)).rejects.toMatchObject(refusal("Errors.communityQuestionsChanged", 409));
  await setCommunity("questions_version = 0");
  await expect(enter(applicant, token, slug, { adult: false })).rejects.toMatchObject(refusal("Errors.adultConfirmationRequired", 409));
  expect((await f.admin.query("select count(*)::int n from community_memberships where user_id = $1", [applicant])).rows[0].n).toBe(0);
  expect((await f.admin.query("select count(*)::int n from community_member_invite_referrals where invitee_id = $1", [applicant])).rows[0].n).toBe(0);
});

it("refuses other tenants, bans and paid access, and enforces the admin switch", async () => {
  const current = await link();
  await expect(enter(joiner, current.token, otherSlug)).rejects.toMatchObject({ status: 404 });
  await expect(enter(banned, current.token)).rejects.toMatchObject({ status: 409 });
  await expect(memberInvitation(f.db, other, slug, "get")).rejects.toMatchObject({ status: 404 });
  await expect(memberInvitation(f.db, joiner, slug, "settings", { enabled: false })).rejects.toMatchObject({ status: 403 });
  await setCommunity("pricing = 'paid'");
  await expect(enter(applicant, current.token)).rejects.toMatchObject({ status: 409 });
  await setCommunity("pricing = 'free'");
  await memberInvitation(f.db, owner, slug, "settings", { enabled: false });
  await expect(enter(applicant, current.token)).rejects.toMatchObject({ status: 404 });
  await expect(link()).rejects.toMatchObject({ status: 409 });
  await memberInvitation(f.db, owner, slug, "settings", { enabled: true });
  expect((await link()).token).not.toBe(current.token);
  for (const table of ["community_member_invite_links", "community_member_invite_referrals"]) {
    await expect(f.pool.query(`select * from ${table}`)).rejects.toMatchObject({ code: "42501" });
    expect((await f.admin.query("select relrowsecurity, relforcerowsecurity from pg_class where oid=$1::regclass", [table])).rows)
      .toEqual([{ relrowsecurity: true, relforcerowsecurity: true }]);
  }
});

it("lets a removed member come back through a link", async () => {
  await join(returning);
  await f.admin.query("update community_memberships set status = 'removed' where community_id = $1 and user_id = $2", [id, returning]);
  const { token } = await link();
  expect(await enter(returning, token)).toEqual({ outcome: "joined" });
  expect((await f.admin.query("select status, role from community_memberships where community_id = $1 and user_id = $2", [id, returning])).rows)
    .toEqual([{ status: "active", role: "member" }]);
});

it("turns an open-to-apply community's link into an application, counted only after approval", async () => {
  await setCommunity("allow_open = false, allow_apply = true");
  const { token, count } = await link();
  expect(await enter(applicant, token)).toEqual({ outcome: "applied" });
  expect((await link()).count).toBe(count);
  expect((await f.admin.query("select action, metadata from audit_logs where actor_id = $1 and target_id = $2", [applicant, id])).rows)
    .toEqual([{ action: "community.member_invite_apply", metadata: { inviter: owner } }]);
  const { rows: [application] } = await f.admin.query("select id from community_applications where user_id=$1", [applicant]);
  expect((await f.admin.query("select status from community_memberships where user_id=$1 and community_id=$2", [applicant, id])).rows).toEqual([]);
  const exportOf = async (actor: string) => (await withUser(f.db, actor, (tx) =>
    tx.execute<{ v: { data: Record<string, Record<string, unknown>[]> } }>(sql`select public.account_export() as v`))).rows[0].v.data;
  // The inviter sees only referrals that became members; the invitee sees their own, pending or not.
  expect((await exportOf(owner)).communityMemberInviteReferrals.filter((row) => row.joined === false)).toEqual([]);
  expect((await exportOf(applicant)).communityMemberInviteReferrals).toEqual([expect.objectContaining({ direction: "received", joined: false })]);
  await decideApplication(f.db, owner, tenant, id, application.id, { action: "approve" });
  expect((await link()).count).toBe(count + 1);
  const data = await exportOf(owner);
  expect(data.communityMemberInviteLinks).toEqual([{ ministryId: tenant, communityId: id, updatedAt: expect.any(String) }]);
  expect(data.communityMemberInviteReferrals).toHaveLength(count + 1);
  for (const row of data.communityMemberInviteReferrals) {
    expect(Object.keys(row).toSorted()).toEqual(["communityId", "createdAt", "direction", "joined", "ministryId"]);
    expect(row).toMatchObject({ direction: "sent", joined: true });
  }
  expect(JSON.stringify(data.communityMemberInviteReferrals)).not.toMatch(/invite-link-|[0-9a-f]{64}/);
  await setCommunity("allow_open = true, allow_apply = false");
});

it("removes the link and the referrals when the inviter leaves, is banned or is removed", async () => {
  for (const status of ["left", "banned", "removed"]) {
    const inviter = `invite-link-${status}-inviter`, invitee = `invite-link-${status}-invitee`;
    await f.db.insert(users).values([inviter, invitee].map((id) => ({ id, name: "Synthetic " + id, email: id + "@example.invalid", emailVerified: true })));
    await join(inviter);
    const { token } = await link("get", inviter);
    expect(await enter(invitee, token)).toEqual({ outcome: "joined" });
    await f.admin.query("update community_memberships set status = $1 where community_id = $2 and user_id = $3", [status, id, inviter]);
    const left = async (table: string, column: string) =>
      (await f.admin.query(`select count(*)::int n from ${table} where ${column} = $1`, [inviter])).rows[0].n;
    expect(await left("community_member_invite_links", "user_id")).toBe(0);
    expect(await left("community_member_invite_referrals", "inviter_id")).toBe(0);
    await expect(enter(late, token)).rejects.toMatchObject({ status: 404 });
  }
});
