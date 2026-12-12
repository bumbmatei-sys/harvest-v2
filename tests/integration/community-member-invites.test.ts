import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { users } from "@/db/schema";
import { decideApplication } from "@/server/community-applications";
import { enterCommunity, getPublicCommunity } from "@/server/community-joining";
import { memberInvitation } from "@/server/community-member-invites";
import { createCommunity } from "@/server/communities";
import { createWorkspace } from "@/server/workspaces";
import { testDatabase } from "../database";

vi.mock("server-only", () => ({}));

const owner = "invite-link-owner", other = "invite-link-other", joiner = "invite-link-joiner";
const applicant = "invite-link-applicant", banned = "invite-link-banned";
const slug = "synthetic-invite-link", otherSlug = "synthetic-invite-other";
let f: Awaited<ReturnType<typeof testDatabase>>;
let tenant: string, id: string;
const fetchSpy = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Outbound calls are disabled"));

beforeAll(async () => {
  vi.stubEnv("BETTER_AUTH_URL", "https://invites.example.invalid");
  vi.stubEnv("BETTER_AUTH_SECRET", "synthetic-member-invites-test-key-1234567");
  f = await testDatabase({ migrationOwner: true });
  await f.db.insert(users).values([owner, other, joiner, applicant, banned].map((id) =>
    ({ id, name: "Synthetic " + id, email: id + "@example.invalid", emailVerified: true })));
  tenant = (await createWorkspace(f.db, owner, "Synthetic invite ministry")).tenantId;
  const foreign = (await createWorkspace(f.db, other, "Synthetic other ministry")).tenantId;
  id = (await createCommunity(f.db, owner, tenant, { name: "Synthetic invites", slug })).id;
  await createCommunity(f.db, other, foreign, { name: "Synthetic other", slug: otherSlug });
  await f.admin.query("update communities set status = 'published'");
  await f.admin.query("insert into community_memberships (tenant_id, community_id, user_id, status) values ($1,$2,$3,'banned')", [tenant, id, banned]);
}, 120_000);
afterAll(async () => {
  expect(fetchSpy).not.toHaveBeenCalled();
  fetchSpy.mockRestore();
  vi.unstubAllEnvs();
  await f?.close();
});

async function link(action: "get" | "reset" = "get") {
  const result = await memberInvitation(f.db, owner, slug, action);
  if (!("url" in result)) throw new Error("Missing invite URL");
  return { ...result, token: new URL(result.url).searchParams.get("invite")! };
}
const enter = (user: string, token: string, address = slug) =>
  enterCommunity(f.db, user, address, { invite: token, rulesVersion: 0, adult: true });

it("keeps the existing link, rotates it, and records the one successful join", async () => {
  const first = await link();
  expect(await link()).toEqual(first);
  expect(await getPublicCommunity(f.db, slug, first.token)).toMatchObject({ invited: true });
  const next = await link("reset");
  expect(next.token).not.toBe(first.token);
  expect(await getPublicCommunity(f.db, slug, first.token)).toBeNull();
  await expect(enter(joiner, first.token)).rejects.toMatchObject({ status: 404 });
  expect(await enter(joiner, next.token)).toEqual({ outcome: "joined" });
  expect(await enter(joiner, next.token)).toEqual({ outcome: "already_member" });
  expect((await link()).count).toBe(1);
  expect((await f.admin.query("select inviter_id, invitee_id from community_member_invite_referrals")).rows)
    .toEqual([{ inviter_id: owner, invitee_id: joiner }]);
  const { rows } = await f.admin.query("select token_hash from community_member_invite_links");
  expect(rows[0].token_hash).toMatch(/^[a-f0-9]{64}$/);
  expect(rows[0].token_hash).not.toBe(next.token.slice(2));
});

it("refuses other tenants, bans and paid access, and enforces the admin switch", async () => {
  const current = await link();
  await expect(enter(joiner, current.token, otherSlug)).rejects.toMatchObject({ status: 404 });
  await expect(enter(banned, current.token)).rejects.toMatchObject({ status: 409 });
  await expect(memberInvitation(f.db, other, slug, "get")).rejects.toMatchObject({ status: 404 });
  await expect(memberInvitation(f.db, joiner, slug, "settings", { enabled: false })).rejects.toMatchObject({ status: 403 });
  await f.admin.query("update communities set pricing = 'paid' where id=$1", [id]);
  await expect(enter(applicant, current.token)).rejects.toMatchObject({ status: 409 });
  await f.admin.query("update communities set pricing = 'free' where id=$1", [id]);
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

it("records an application and counts it only after approval", async () => {
  await f.admin.query("update communities set allow_apply=true where id=$1", [id]);
  const { token, count } = await link();
  expect(await enter(applicant, token)).toEqual({ outcome: "applied" });
  expect((await link()).count).toBe(count);
  const { rows: [application] } = await f.admin.query("select id from community_applications where user_id=$1", [applicant]);
  expect((await f.admin.query("select status from community_memberships where user_id=$1 and community_id=$2", [applicant, id])).rows).toEqual([]);
  await decideApplication(f.db, owner, tenant, id, application.id, { action: "approve" });
  expect((await link()).count).toBe(count + 1);
});
