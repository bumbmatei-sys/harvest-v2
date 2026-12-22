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
import { createCommunity, grantCommunityAccess } from "@/server/communities";
import { rsvpEvent, saveEvent, setEventPlacement, transitionEvent } from "@/server/events";
import { createCatalogItem, enrolInCatalogItem, setCatalogState } from "@/server/free-catalog";
import { getBioPage, saveBioDraft, transitionBioPage } from "@/server/link-in-bio";
import { rsvpPublicEvent, setEventPublicPage } from "@/server/public-events";
import { withUser } from "@/server/tenancy";
import { createWorkspace } from "@/server/workspaces";
import { emptyBioDefinition } from "@/lib/link-in-bio";
import { testDatabase } from "../database";

// 0292. Accepting a ministry or campaign invitation, enrolling and answering an event could each wait for the person's account deletion and then write their row
// again. Restricted migration owner, separate connections. Synthetic data only.
vi.mock("server-only", () => ({}));

const owner = "elsewhere-owner", handle = "synthetic-elsewhere", course = "synthetic-elsewhere-course";
let f: Awaited<ReturnType<typeof testDatabase>>;
let pool: Pool, many: Awaited<ReturnType<typeof testDatabase>>["db"];
let tenant: string, community: string, eventId: string, eventSlug: string, draftId: string, department: string;

beforeAll(async () => {
  vi.stubEnv("HARVEST_COMMUNITIES", "enabled");
  vi.stubEnv("BETTER_AUTH_URL", "https://app.example.invalid");
  f = await testDatabase({ migrationOwner: true });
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
}, 240_000);
afterAll(async () => {
  await pool?.end();
  vi.unstubAllEnvs();
  await f?.close();
});

const kinds = ["ministry invitation", "campaign invitation", "course enrolment", "public RSVP", "member RSVP"] as const;
let serial = 0;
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
    (select count(*)::int from entitlements where user_id = $1 and revoked_at is null) as entitlements`, [person])).rows[0];
  expect(row).toEqual({ members: 0, assignments: 0, enrolments: 0, rsvps: 0, entitlements: 0 });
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
