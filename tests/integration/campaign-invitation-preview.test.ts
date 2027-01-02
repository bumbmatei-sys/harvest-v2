// What a project invitation shows before it is answered. Runs under a restricted migration owner, as production does. Synthetic data only.
import { createHash, randomBytes } from "node:crypto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { sql } from "drizzle-orm";
import { testDatabase } from "../database";
import { users } from "../../src/db/schema";
import { createWorkspace, putMember } from "../../src/server/workspaces";
import { createDraft, getDraft, saveDraftStep } from "../../src/server/campaign-wizard";
import { acceptInvitation, inviteToDraft, previewCampaignInvitation, revokeInvitation } from "../../src/server/campaign-wizard-invitations";
import { removeMember } from "../../src/server/access";
import { withTenant } from "../../src/server/tenancy";

vi.mock("server-only", () => ({}));

let f: Awaited<ReturnType<typeof testDatabase>>, tenant: string, draft: string;
let first = "";
beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  await f.db.insert(users).values(["p-owner", "p-invited", "p-other", "p-second", "p-member"].map((id) => ({ id, name: id === "p-owner" ? "Daniel Park" : id, email: `${id}@example.invalid`, emailVerified: true })));
  tenant = (await createWorkspace(f.db, "p-owner", "Grace Hill Church", "church")).tenantId;
  const made = await createDraft(f.db, "p-owner", tenant, { type: "evangelistic_crusade" }, "preview-1");
  draft = made.draft.id;
  const basics = await saveDraftStep(f.db, "p-owner", tenant, draft, { version: made.draft.version, step: "basics", data: { name: "Autumn outreach", description: null, mission: null } });
  await saveDraftStep(f.db, "p-owner", tenant, draft, { version: basics.version, step: "leaders", data: { departments: ["volunteers"] } });
}, 240_000);
afterAll(async () => { await f?.close(); });

const hashed = (token: string) => createHash("sha256").update(token).digest("hex");
/** An invitation whose link this test holds: the server keeps only the hash, so the test sets one it knows. */
const invite = async (email: string) => {
  const { id } = await inviteToDraft(f.db, "p-owner", tenant, draft, { department: "volunteers", role: "leader", email });
  const token = randomBytes(32).toString("base64url");
  await f.admin.query("update campaign_draft_invitations set token_hash = $2 where id = $1", [id, hashed(token)]);
  return { id, token };
};

it("tells the invited account the project, the ministry and who invites, and anyone else only the masked address", async () => {
  const { token } = await invite("p-invited@example.invalid");
  first = token;
  expect(await previewCampaignInvitation(f.db, "p-invited", token)).toMatchObject({ state: "ready", ministry: "Grace Hill Church", inviter: "Daniel Park", project: "Autumn outreach",
    department: "volunteers", role: "leader", member: false });
  const other = await previewCampaignInvitation(f.db, "p-other", token);
  expect(other).toEqual({ state: "other", email: "p•••@example.invalid" });
  expect(await previewCampaignInvitation(f.db, "p-invited", randomBytes(32).toString("base64url"))).toEqual({ state: "closed" });
});

it("names nothing for a withdrawn, expired or closing ministry's invitation, and leaves no setting behind", async () => {
  const withdrawn = await invite("p-other@example.invalid");
  await revokeInvitation(f.db, "p-owner", tenant, draft, withdrawn.id);
  expect(await previewCampaignInvitation(f.db, "p-other", withdrawn.token)).toEqual({ state: "closed" });
  const expired = await invite("p-other@example.invalid");
  await f.admin.query("update campaign_draft_invitations set created_at = now() - interval '40 days', expires_at = now() - interval '26 days' where id = $1", [expired.id]);
  expect(await previewCampaignInvitation(f.db, "p-other", expired.token)).toEqual({ state: "closed" });
  const close = (on: boolean) => withTenant(f.db, "p-owner", tenant, "workspace:read", async (tx) => (await tx.execute<{ v: string }>(sql`select public.ministry_set_closing(${tenant}::uuid, 'Grace Hill Church', ${on}) as v`)).rows[0]!.v, { allowClosing: true });
  expect(await close(true)).toBe("done");
  expect(await previewCampaignInvitation(f.db, "p-invited", first)).toEqual({ state: "closed" });
  expect(await close(false)).toBe("done");
  const settings = await f.db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.user_id', 'p-invited', true)`);
    await tx.execute(sql`select public.campaign_invitation_preview(${hashed(first)})`);
    return (await tx.execute<{ v: string | null }>(sql`select string_agg(coalesce(current_setting(n, true), ''), '') as v from unnest(array['app.campaign_invite_token','app.campaign_invite_tenant','app.tenant_id','app.public_page']) n`)).rows[0]!.v;
  });
  expect(settings ?? "").toBe("");
  const fn = "public.campaign_invitation_preview(text)";
  for (const [role, ok] of [["harvest_app", true], ["harvest_worker", false]] as const) expect((await f.admin.query("select has_function_privilege($1, $2, 'execute') ok", [role, fn])).rows[0].ok, role).toBe(ok);
});

it("tells the person who accepted that they joined, and nobody else, and not once they have left", async () => {
  const closed = { state: "closed" };
  // What the database says.
  const said = (user: string, token: string) => f.db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.user_id', ${user}, true)`);
    return (await tx.execute<{ r: unknown }>(sql`select public.campaign_invitation_preview(${hashed(token)}) as r`)).rows[0]!.r;
  });
  await acceptInvitation(f.db, "p-invited", { token: first });
  const joined = { state: "joined", tenantId: tenant, draftId: draft, department: "volunteers", role: "leader", member: false };
  expect(await said("p-invited", first)).toEqual(joined);
  // Someone who joined by this invitation only cannot read the project: no way there is offered.
  expect(await previewCampaignInvitation(f.db, "p-invited", first)).toEqual({ ...joined, open: false });
  // The same link in other hands says nothing: no project, no name, no address.
  for (const user of ["p-other", "p-owner"]) expect(await said(user, first), user).toEqual(closed);
  const close = (on: boolean) => withTenant(f.db, "p-owner", tenant, "workspace:read", async (tx) => (await tx.execute(sql`select public.ministry_set_closing(${tenant}::uuid, 'Grace Hill Church', ${on})`)), { allowClosing: true });
  await close(true);
  expect(await said("p-invited", first)).toEqual(closed);
  await close(false);
  // Out of the ministry.
  await removeMember(f.db, "p-owner", tenant, "p-invited");
  expect(await said("p-invited", first)).toEqual(closed);
  // Still in the ministry, but the department has left the project.
  const second = (await invite("p-second@example.invalid")).token;
  await acceptInvitation(f.db, "p-second", { token: second });
  expect(await said("p-second", second)).toMatchObject({ state: "joined", member: false });
  // A member of the ministry can read it, and is offered the way.
  await putMember(f.db, "p-owner", tenant, "p-member@example.invalid", "member");
  const third = (await invite("p-member@example.invalid")).token;
  expect(await acceptInvitation(f.db, "p-member", { token: third })).toMatchObject({ joined: false, open: true });
  expect(await previewCampaignInvitation(f.db, "p-member", third)).toMatchObject({ state: "joined", open: true });
  const current = await getDraft(f.db, "p-owner", tenant, draft);
  await saveDraftStep(f.db, "p-owner", tenant, draft, { version: current.version, step: "leaders", data: { departments: [] } });
  expect(await said("p-second", second)).toEqual(closed);
});
