import { createHash } from "node:crypto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { POST as accept } from "../../src/app/api/workspace-invitations/accept/route";
import { POST as decline } from "../../src/app/api/workspace-invitations/decline/route";
import { POST as preview } from "../../src/app/api/workspace-invitations/preview/route";
import { GET as list, POST as create } from "../../src/app/api/workspaces/[tenantId]/invitations/route";
import { DELETE as revoke, POST as reissue } from "../../src/app/api/workspaces/[tenantId]/invitations/[invitationId]/route";
import { users } from "../../src/db/schema";
import { createWorkspace, putMember } from "../../src/server/workspaces";
import { testDatabase } from "../database";

const origin = "https://app.example.invalid";
const owner = "link-owner", admin = "link-admin", member = "link-member", outsider = "link-outsider";
const recipient = "link-recipient", decliner = "link-decliner", rotatedRecipient = "link-rotated", rateActor = "link-rate-actor";
const email = (id: string) => `${id}@example.invalid`;
let fixture: Awaited<ReturnType<typeof testDatabase>>, tenantId: string, otherTenant: string;
vi.mock("server-only", () => ({}));
vi.mock("@/db/client", () => ({ getDb: () => fixture.db }));
vi.mock("@/server/http", async (actual) => ({
  ...await actual<typeof import("../../src/server/http")>(),
  verifiedUser: async (request: Request) => request.headers.get("x-test-user"),
}));

beforeAll(async () => {
  vi.stubEnv("BETTER_AUTH_URL", origin);
  fixture = await testDatabase({ migrationOwner: true });
  await fixture.db.insert(users).values([owner, admin, member, outsider, recipient, decliner, rotatedRecipient, rateActor]
    .map(id => ({ id, name: id, email: email(id), emailVerified: true })));
  tenantId = (await createWorkspace(fixture.db, owner, "Synthetic ministry", "church")).tenantId;
  otherTenant = (await createWorkspace(fixture.db, outsider, "Other synthetic ministry", "church")).tenantId;
  await putMember(fixture.db, owner, tenantId, email(member), "member");
  await putMember(fixture.db, owner, tenantId, email(admin), "admin");
  await putMember(fixture.db, owner, tenantId, email(rateActor), "admin");
  await putMember(fixture.db, outsider, otherTenant, email(rateActor), "admin");
}, 120_000);
afterAll(async () => { vi.unstubAllEnvs(); await fixture?.close(); });

function request(path: string | URL, actor: string, body?: unknown, method = body === undefined ? "GET" : "POST") {
  return new Request(new URL(path, origin), {
    method, headers: { origin, "content-type": "application/json", "x-test-user": actor },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
const base = (workspace: string) => `/api/workspaces/${workspace}/invitations`;
function item(workspace: string, invitationId: string) {
  return { path: `${base(workspace)}/${invitationId}`, context: { params: Promise.resolve({ tenantId: workspace, invitationId }) } };
}
const reissueLink = (actor: string, id: string, workspace = tenantId) => {
  const { path, context } = item(workspace, id);
  return reissue(request(path, actor, { action: "reissue_link" }), context);
};

async function invite(address: string, role = "member") {
  const response = await create(request(base(tenantId), owner, { email: address, role }), { params: Promise.resolve({ tenantId }) });
  expect(response.status).toBe(201);
  expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  const created: { id: string; acceptUrl: string; delivered: boolean } = await response.json();
  expect(created.delivered).toBe(false);
  return created;
}
function acceptLink(actor: string, acceptUrl: string) {
  const url = new URL(acceptUrl);
  expect(url.origin).toBe(origin);
  // The link opens the acceptance page; the token is only in the fragment, which the page posts to the route.
  expect(url.pathname).toBe("/invitations/accept");
  expect(url.search).toBe("");
  const token = new URLSearchParams(url.hash.slice(1)).get("token");
  expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
  return { token: token!, response: () => accept(request("/api/workspace-invitations/accept", actor, { token })) };
}

it("returns a dedicated acceptance link once and persists only its digest", async () => {
  const created = await invite(email(recipient));
  const { token, response } = acceptLink(recipient, created.acceptUrl);
  expect((await acceptLink(member, created.acceptUrl).response()).status).toBe(404);
  const results = await Promise.all([response(), response()]);
  expect(results.map(result => result.status).sort()).toEqual([200, 404]);
  expect(await results.find(result => result.ok)!.json()).toEqual({ tenantId, role: "member", joined: true });

  const invitations = await list(request(base(tenantId), owner), { params: Promise.resolve({ tenantId }) });
  const payload = await invitations.text();
  expect(payload).not.toContain(token);
  expect(payload).not.toContain("acceptUrl");
  expect(payload).not.toContain("tokenHash");
  const { rows: [stored] } = await fixture.admin.query("select to_jsonb(i) as invite from workspace_invitations i where tenant_id=$1 and id=$2", [tenantId, created.id]);
  expect(stored.invite.token_hash).toBe(createHash("sha256").update(token).digest("hex"));
  expect(JSON.stringify(stored.invite)).not.toContain(token);
  const audit = await fixture.admin.query("select action, metadata from audit_logs where tenant_id=$1 and target_id=$2", [tenantId, created.id]);
  expect(audit.rows.filter(row => row.action === "invitation.accept")).toHaveLength(1);
  expect(JSON.stringify(audit.rows)).not.toContain(token);
});

it("rotates the token within the original invitation's lifetime and tenant", async () => {
  const created = await invite(email(rotatedRecipient));
  const statusBefore = await fixture.admin.query("select expires_at, created_by from workspace_invitations where id=$1", [created.id]);
  const refusal = await reissueLink(member, created.id);
  expect(refusal.status).toBe(404);
  const other = await reissueLink(outsider, created.id, otherTenant);
  expect(other.status).toBe(404);
  expect(await other.json()).toEqual(await refusal.json());
  expect((await reissueLink(outsider, created.id)).status).toBe(404);

  const rotated = await reissueLink(admin, created.id);
  expect(rotated.status).toBe(200);
  expect(rotated.headers.get("Cache-Control")).toBe("private, no-store");
  const { id, acceptUrl } = await rotated.json();
  expect(id).toBe(created.id);
  expect(acceptUrl).not.toBe(created.acceptUrl);
  const old = acceptLink(rotatedRecipient, created.acceptUrl);
  const fresh = acceptLink(rotatedRecipient, acceptUrl);
  expect((await old.response()).status).toBe(404);
  const statusAfter = await fixture.admin.query("select expires_at, created_by, token_hash from workspace_invitations where id=$1", [id]);
  expect(statusAfter.rows[0]).toEqual({
    ...statusBefore.rows[0],
    token_hash: createHash("sha256").update(fresh.token).digest("hex"),
  });
  const audit = await fixture.admin.query("select action, metadata from audit_logs where tenant_id=$1 and target_id=$2", [tenantId, id]);
  expect(audit.rows).toContainEqual({ action: "invitation.reissue", metadata: {} });
  expect(JSON.stringify(audit.rows)).not.toContain(fresh.token);
  expect((await fresh.response()).status).toBe(200);
  expect((await reissueLink(admin, id)).status).toBe(404);
});

it("uses neutral not-found for revoked, expired and out-of-permission invites", async () => {
  const revoked = await invite(email("revoked"));
  const { path, context } = item(tenantId, revoked.id);
  expect((await revoke(request(path, owner, undefined, "DELETE"), context)).status).toBe(200);
  expect((await reissueLink(owner, revoked.id)).status).toBe(404);

  const expired = await invite(email("expired"));
  await fixture.admin.query("update workspace_invitations set created_at = created_at - interval '15 days', expires_at = expires_at - interval '15 days' where id=$1", [expired.id]);
  expect((await reissueLink(owner, expired.id)).status).toBe(404);

  const restricted = await invite(email("restricted"), "admin");
  expect((await reissueLink(admin, restricted.id)).status).toBe(404);
  expect((await reissueLink(owner, restricted.id)).status).toBe(200);
});

it("validates reissue input and rate-limits the account across ministries", async () => {
  const created = await invite(email("rate-limit"));
  const { path, context } = item(tenantId, created.id);
  expect((await reissue(request(path, rateActor, { action: "reissue_link", extra: true }), context)).status).toBe(400);
  for (let attempt = 0; attempt < 6; attempt++) expect((await reissueLink(rateActor, created.id)).status).toBe(200);
  const limited = await reissueLink(rateActor, created.id, otherTenant);
  expect(limited.status).toBe(429);
  expect(Number(limited.headers.get("Retry-After"))).toBeGreaterThan(0);
});

const ask = async (route: typeof preview, actor: string, token: string) => route(request("/api/workspace-invitations/preview", actor, { token }));

it("previews the invitation for the invited account only, and names no ministry once the link stops working", async () => {
  const created = await invite(email(decliner));
  const { token, response } = acceptLink(decliner, created.acceptUrl);
  const mine = await (await ask(preview, decliner, token)).json();
  expect(mine).toMatchObject({ state: "ready", ministry: "Synthetic ministry", role: "member", email: "l•••@example.invalid" });
  const other = await (await ask(preview, member, token)).json();
  expect(other).toEqual({ state: "other", email: "l•••@example.invalid" });
  expect((await (await ask(preview, decliner, "B".repeat(43))).json())).toEqual({ state: "closed" });

  // Only the invited account can decline; after that the link says nothing about the ministry and cannot be used.
  expect((await ask(decline, member, token)).status).toBe(404);
  expect((await ask(decline, decliner, token)).status).toBe(200);
  // Pressing it twice is fine; the team sees "declined", not "revoked".
  expect((await ask(decline, decliner, token)).status).toBe(200);
  expect(await (await ask(preview, decliner, token)).json()).toEqual({ state: "closed" });
  expect((await fixture.admin.query("select status from workspace_invitations where id=$1", [created.id])).rows[0].status).toBe("declined");
  expect(await (await response()).json()).toMatchObject({ details: { reason: "closed" } });
  const audit = await fixture.admin.query("select action, actor_id from audit_logs where tenant_id=$1 and target_id=$2 and action='invitation.decline'", [tenantId, created.id]);
  expect(audit.rows).toEqual([{ action: "invitation.decline", actor_id: decliner }]);
});

it("gives one neutral answer for used and expired links, and may invite again after a no", async () => {
  const late = await invite(email("late"));
  const lateToken = acceptLink(member, late.acceptUrl).token;
  await fixture.admin.query("update workspace_invitations set created_at = created_at - interval '15 days', expires_at = expires_at - interval '15 days' where id=$1", [late.id]);
  expect(await (await ask(preview, member, lateToken)).json()).toEqual({ state: "closed" });
  const used = await invite(email(rotatedRecipient), "member");
  const link = acceptLink(rotatedRecipient, used.acceptUrl);
  await link.response();
  for (const person of [rotatedRecipient, member]) expect(await (await ask(preview, person, link.token)).json()).toEqual({ state: "closed" });
  const again = await invite(email(decliner));
  expect(await (await ask(preview, decliner, acceptLink(decliner, again.acceptUrl).token)).json()).toMatchObject({ state: "ready" });
});
