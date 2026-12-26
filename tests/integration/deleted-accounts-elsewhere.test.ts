import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";
import { users } from "@/db/schema";
import { acceptInvitation, inviteMember } from "@/server/access";
import { deleteMyAccount } from "@/server/account-deletion";
import { createDraft } from "@/server/campaign-wizard";
import { acceptInvitation as acceptCampaignInvitation, inviteToDraft } from "@/server/campaign-wizard-invitations";
import { createCampaign } from "@/server/campaigns";
import { saveChatChannel, setChatChannelMembers } from "@/server/community-chat";
import { publishIntakeForm, readIntakeManifest, submitIntake } from "@/server/connect-intake";
import { consumeInvitation, dispatchInvitation, prepareInvitation } from "@/server/connect-invitations";
import { createConnectLink, transitionConnectLink } from "@/server/connect-links";
import { createCommunity, grantCommunityAccess } from "@/server/communities";
import { rsvpEvent, saveEvent, setEventPlacement, transitionEvent } from "@/server/events";
import { createCatalogItem, enrolInCatalogItem, setCatalogState } from "@/server/free-catalog";
import { getBioPage, saveBioDraft, transitionBioPage } from "@/server/link-in-bio";
import { rsvpPublicEvent, setEventPublicPage } from "@/server/public-events";
import { withUser } from "@/server/tenancy";
import { createWorkspace, putMember } from "@/server/workspaces";
import { emptyBioDefinition } from "@/lib/link-in-bio";
import { testDatabase } from "../database";
import { passSecondCheck } from "../staff-check";

// 0273. Accepting a ministry or campaign invitation, a staff grant, a channel membership, enrolling and answering an event could each wait for the person's account deletion and then write their row
// again. Restricted migration owner, separate connections. Synthetic data only.
vi.mock("server-only", () => ({}));

const owner = "elsewhere-owner", handle = "synthetic-elsewhere", course = "synthetic-elsewhere-course";
let f: Awaited<ReturnType<typeof testDatabase>>;
let ownerPool: Pool, campaign: string, channel: string;
let pool: Pool, many: Awaited<ReturnType<typeof testDatabase>>["db"];
let tenant: string, community: string, eventId: string, eventSlug: string, draftId: string, department: string;

beforeAll(async () => {
  vi.stubEnv("HARVEST_COMMUNITIES", "enabled");
  vi.stubEnv("BETTER_AUTH_URL", "https://app.example.invalid");
  f = await testDatabase({ migrationOwner: true });
  await passSecondCheck(f.admin);
  vi.stubEnv("NODE_ENV", "test");
  vi.stubEnv("HARVEST_CONNECT_INTAKE", "synthetic");
  vi.stubEnv("HARVEST_CONNECT_TEST_KEY", "a".repeat(64));
  vi.stubEnv("DATABASE_URL", f.appURL);
  // The operator's own connection for the staff grant: the shared admin client is busy holding the deletion's lock.
  ownerPool = new Pool({ connectionString: f.admin.options.connectionString, max: 2 });
  pool = new Pool({ connectionString: f.appURL, max: 8 });
  many = drizzle(pool, { schema }) as typeof many;
  await f.db.insert(users).values({ id: owner, name: "Synthetic owner", email: owner + "@example.invalid", emailVerified: true });
  tenant = (await createWorkspace(f.db, owner, "Synthetic elsewhere ministry", "church")).tenantId;
  community = (await createCommunity(f.db, owner, tenant, { name: "Synthetic elsewhere", slug: "synthetic-elsewhere-circle" })).id;
  await f.admin.query("update communities set status = 'published' where id = $1", [community]);

  const body = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Synthetic lesson" }] }] };
  const item = await createCatalogItem(f.db, owner, tenant, { kind: "course", slug: course, title: "Synthetic course", visibility: "unlisted", lessons: [{ title: "Lesson", body, published: true }] });
  await setCatalogState(f.db, owner, tenant, item.id, { version: 1, state: "published" });

  eventId = randomUUID();
  await saveEvent(f.db, owner, tenant, eventId, { version: 0, title: "Synthetic gathering", description: "Synthetic.", timeZone: "UTC",
    startsAt: new Date(Date.now() + 36_000_000).toISOString(), endsAt: new Date(Date.now() + 39_600_000).toISOString(), capacity: 500, joinUrl: null, location: "Synthetic hall" });
  await transitionEvent(f.db, owner, tenant, eventId, { action: "publish", version: 1 });
  await setEventPlacement(f.db, owner, tenant, eventId, community, true);
  const page = await getBioPage(f.db, owner, tenant), file = randomUUID();
  const saved = await saveBioDraft(f.db, owner, tenant, { version: page.version, handle, definition: { ...emptyBioDefinition("Synthetic elsewhere"),
    blocks: [{ type: "link", id: "link0001", hidden: false, tab: "home", label: "Watch", url: "https://example.org/watch", icon: null }] } });
  await f.admin.query("insert into bio_files(id,tenant_id,page_id,key,kind,name,mime,size,checksum,status) values($1,$2,$3,$4,'photo','p.png','image/png',10,$5,'ready')",
    [file, tenant, page.id, `workspaces/${tenant}/bio/${page.id}/files/${file}`, "c".repeat(64)]);
  await withUser(f.db, owner, (tx) => tx.execute(sql`select public.bio_photo_operate(${tenant}::uuid, 'set', ${file}::uuid, ${JSON.stringify({ version: saved.version, kind: "photo" })}::jsonb)`));
  const fresh = await getBioPage(f.db, owner, tenant);
  await transitionBioPage(f.db, owner, tenant, { action: "publish", version: fresh.version });
  eventSlug = (await setEventPublicPage(f.db, owner, tenant, eventId, { listed: true, online: false, showLocation: true })).slug!;
  const draft = (await createDraft(f.db, owner, tenant, { type: "conference" }, "synthetic-elsewhere-draft")).draft;
  draftId = draft.id;
  department = draft.departments[0];
  campaign = (await createCampaign(f.db, owner, tenant, { name: "Synthetic campaign", type: "conference" }, "synthetic-elsewhere-campaign")).id;
  await f.admin.query("update communities set chat_enabled = true where id = $1", [community]);
  await saveChatChannel(f.db, owner, "synthetic-elsewhere-circle", null, { name: "Synthetic room" });
  channel = (await f.admin.query("select id from community_channels where community_id = $1 and name = 'Synthetic room'", [community])).rows[0].id;
}, 240_000);
afterAll(async () => {
  await pool?.end();
  await ownerPool?.end();
  vi.unstubAllEnvs();
  await f?.close();
});

const kinds = ["ministry invitation", "campaign invitation", "staff grant", "channel membership", "account claim", "verified claim", "course enrolment", "public RSVP", "member RSVP"] as const;
let serial = 0;
const refused = (outcome: unknown) => { throw Object.assign(new Error(String(outcome)), { status: 409 }); };
/** A verified guest with a sent account invitation, ready to claim it. The service already locks the account here; these cases keep it that way. Version 3 also links the response to a CRM person. */
async function claim(person: string, email: string, version: "connect-intake-v2" | "connect-intake-v3") {
  const form = await publishIntakeForm(f.db, owner, tenant, campaign, { name: "Synthetic form", notice: "Synthetic account invitation notice", retentionDays: 1,
    purposes: ["account_communications"], definition: { kind: version, syntheticOnly: true, preferredName: false, followUpChannel: "email" } });
  const link = await createConnectLink(f.db, owner, tenant, campaign, { formVersionId: form.id });
  await transitionConnectLink(f.db, owner, tenant, campaign, link.id, { action: "publish" });
  const manifest = (await readIntakeManifest(f.db, "qr", link.publicCode))!;
  await f.admin.query("update connect_invitations set available_at = now() + interval '1 day' where status = 'queued'");
  await submitIntake(f.db, "qr", link.publicCode, { submissionId: randomUUID(), receiptToken: manifest.receiptToken, stamp: manifest.stamp,
    capability: manifest.capability, purposes: ["account_communications"], email });
  let token = "";
  await dispatchInvitation(f.db, async (mail) => { token = mail.token; });
  const flow = await prepareInvitation(f.db, { token });
  return { person, start: () => consumeInvitation(many, flow, { id: person, email, emailVerified: true }, { action: "confirm" }) };
}
/** A new person and the request of the given kind for them, ready to start. */
async function prepare(kind: typeof kinds[number]): Promise<{ person: string; start: () => Promise<unknown> }> {
  const person = `elsewhere-person-${++serial}`, email = person + "@example.invalid";
  await f.db.insert(users).values({ id: person, name: "Synthetic " + person, email, emailVerified: true });
  if (kind === "ministry invitation") {
    const invite = await inviteMember(f.db, owner, tenant, { email, role: "member" });
    const token = new URLSearchParams(new URL(invite.acceptUrl).hash.slice(1)).get("token")!;
    return { person, start: () => acceptInvitation(many, person, token) };
  }
  if (kind === "campaign invitation") {
    let link = "";
    await inviteToDraft(f.db, owner, tenant, draftId, { department, role: "member", email }, async (mail) => { link = mail.url; });
    return { person, start: () => acceptCampaignInvitation(many, person, { token: link.split("/").pop() }) };
  }
  if (kind === "staff grant") return { person, start: async () => {
    const { rows } = await ownerPool.query("select public.platform_staff_grant($1, 'helper', 'synthetic') as done", [person]);
    if (!rows[0].done) refused("no account");
  } };
  if (kind === "channel membership") {
    await grantCommunityAccess(f.db, owner, tenant, community, { userId: person });
    return { person, start: async () => {
      const result = await setChatChannelMembers(many, owner, "synthetic-elsewhere-circle", channel, { userIds: [person] });
      if (result.outcome !== "ok") refused(result.outcome);
    } };
  }
  if (kind === "account claim" || kind === "verified claim") return claim(person, email, kind === "account claim" ? "connect-intake-v2" : "connect-intake-v3");
  if (kind === "course enrolment") return { person, start: () => enrolInCatalogItem(many, person, course) };
  if (kind === "public RSVP") return { person, start: () => rsvpPublicEvent(many, person, handle, eventSlug, { state: "going" }) };
  await grantCommunityAccess(f.db, owner, tenant, community, { userId: person });
  return { person, start: () => rsvpEvent(many, person, tenant, eventId, { state: "going", expectedVersion: 0 }) };
}

async function nothingLeft(person: string) {
  const row = (await f.admin.query(`select
    (select count(*)::int from workspace_members where user_id = $1) as members,
    (select count(*)::int from campaign_draft_assignments where user_id = $1) as assignments,
    (select count(*)::int from catalog_enrolments where user_id = $1) as enrolments,
    (select count(*)::int from event_rsvps where user_id = $1) as rsvps,
    (select count(*)::int from platform_staff where user_id = $1 and revoked_at is null) as staff,
    (select count(*)::int from community_channel_members where user_id = $1) as channels,
    (select count(*)::int from response_account_claims where user_id = $1) + (select count(*)::int from connect_response_subjects where user_id = $1)
      + (select count(*)::int from connect_claim_completions where user_id = $1) as claims,
    (select count(*)::int from entitlements where user_id = $1 and revoked_at is null) as entitlements`, [person])).rows[0];
  expect(row).toEqual({ members: 0, assignments: 0, enrolments: 0, rsvps: 0, staff: 0, channels: 0, claims: 0, entitlements: 0 });
}
const faults = (results: PromiseSettledResult<unknown>[]) => results.flatMap((result) => {
  if (result.status === "fulfilled") return [];
  let error = result.reason as { status?: number; code?: string; message?: string; cause?: unknown };
  const status = error.status;
  while (error.cause) error = error.cause as typeof error;
  return status && status < 500 ? [] : [`${error.code ?? ""} ${error.message ?? ""}`];
});

it.each(kinds)("refuses a %s that waited for the person's account deletion", async (kind) => {
  const { person, start } = await prepare(kind);
  const deletion = await f.admin.connect();
  try {
    // What account deletion holds, then what it leaves behind.
    await deletion.query("begin");
    await deletion.query("select 1 from users where id = $1 for update", [person]);
    const request = Promise.allSettled([start()]);
    await new Promise((resolve) => setTimeout(resolve, 700));
    await deletion.query("delete from entitlements where user_id = $1", [person]);
    await deletion.query("delete from community_memberships where user_id = $1", [person]);
    await deletion.query("update users set name = '', email = 'deleted-' || gen_random_uuid() || '@deleted.invalid', email_verified = false where id = $1", [person]);
    await deletion.query("insert into account_deletions (user_id, reference) values ($1, gen_random_uuid())", [person]);
    await deletion.query("commit");
    const [result] = await request;
    expect(result.status).toBe("rejected");
    expect(faults([result])).toEqual([]);
  } finally {
    await deletion.query("rollback").catch(() => undefined);
    deletion.release();
  }
  await nothingLeft(person);
});

const offsets = [0, 0, 2, 4, 6, 9, 12, 20];
const after = <T>(milliseconds: number, run: () => Promise<T>) => new Promise((resolve) => setTimeout(resolve, milliseconds)).then(run);
it.each(kinds)("survives an account deletion at the same time as a %s", async (kind) => {
  for (let round = 0; round < offsets.length * 2; round++) {
    const { person, start } = await prepare(kind);
    const erase = () => deleteMyAccount(many, person, new Date(), { confirm: "DELETE" }, null);
    const offset = offsets[round % offsets.length];
    const results = await Promise.allSettled(round < offsets.length ? [erase(), after(offset, start)] : [after(offset, erase), start()]);
    expect(faults(results), `round ${round}`).toEqual([]);
    await nothingLeft(person);
  }
});

// The other person in an invitation: the inviter, whose account the acceptance's rows name.
it("survives the inviter deleting their account while the invitation is accepted", async () => {
  for (let round = 0; round < offsets.length * 2; round++) {
    const inviter = `elsewhere-inviter-${++serial}`, person = `elsewhere-invitee-${serial}`;
    await f.db.insert(users).values([inviter, person].map((id) => ({ id, name: "Synthetic " + id, email: id + "@example.invalid", emailVerified: true })));
    await putMember(f.db, owner, tenant, inviter + "@example.invalid", "admin");
    const invite = await inviteMember(f.db, inviter, tenant, { email: person + "@example.invalid", role: "collaborator", grants: { crm: "view" } });
    const token = new URLSearchParams(new URL(invite.acceptUrl).hash.slice(1)).get("token")!;
    const erase = () => deleteMyAccount(many, inviter, new Date(), { confirm: "DELETE" }, null);
    const accept = () => acceptInvitation(many, person, token);
    const offset = offsets[round % offsets.length];
    const results = await Promise.allSettled(round < offsets.length ? [erase(), after(offset, accept)] : [after(offset, erase), accept()]);
    expect(faults(results), `round ${round}`).toEqual([]);
    expect(results[0].status, `round ${round}`).toBe("fulfilled");
    await nothingLeft(inviter);
  }
});
