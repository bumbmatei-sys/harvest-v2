import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { testDatabase } from "../database";
import { communities, communityMemberships, communityPictureFiles, crmTasks, recentItems, users } from "../../src/db/schema";
import { changeMemberAccess } from "../../src/server/access";
import { createCampaign } from "../../src/server/campaigns";
import { setCommunityPicture } from "../../src/server/community-pictures";
import { createContact, eraseContact } from "../../src/server/contacts";
import { createDoc } from "../../src/server/docs";
import { createBlogPost } from "../../src/server/blog";
import { createCrmForm } from "../../src/server/crm-forms";
import { createCatalogItem, setCatalogState } from "../../src/server/free-catalog";
import { ministryActivity } from "../../src/server/home-activity";
import { ministryHomeOverview } from "../../src/server/home-overview";
import { listRecentItems, recordRecentItem, recentKeep } from "../../src/server/recent-items";
import { withTenant } from "../../src/server/tenancy";
import { createWorkspace, putMember } from "../../src/server/workspaces";

// Harvest Mobile M3b against a real database with row security: the Activity feed, Recently opened, the figure trends and the community
// picture. Synthetic data and @example.invalid addresses only.
let f: Awaited<ReturnType<typeof testDatabase>>;
let tenant: string, otherTenant: string, community: string, doc: string, contact: string, campaign: string;
const owner = "act-owner", viewer = "act-viewer", crmGuest = "act-crm", other = "act-other", joiner = "act-joiner", leaver = "act-leaver";
const now = new Date();
const ago = (minutes: number) => new Date(now.getTime() - minutes * 60_000);

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  vi.stubEnv("DATABASE_URL", f.appURL);
  await f.db.insert(users).values([owner, viewer, crmGuest, other, joiner, leaver].map((id) => ({ id, name: id === joiner ? "Maria Synthetic" : id, email: `${id}@example.invalid` })));
  tenant = (await createWorkspace(f.db, owner, "Activity ministry")).tenantId;
  otherTenant = (await createWorkspace(f.db, other, "Other activity ministry")).tenantId;
  await putMember(f.db, owner, tenant, `${viewer}@example.invalid`, "viewer");
  await putMember(f.db, owner, tenant, `${crmGuest}@example.invalid`, "member");
  await putMember(f.db, owner, tenant, `${leaver}@example.invalid`, "member");
  await changeMemberAccess(f.db, owner, tenant, { userId: crmGuest, role: "collaborator", grants: { crm: "view", tasks: "view" } });
  community = await withTenant(f.db, owner, tenant, "communities:manage", async (tx) => {
    const [row] = await tx.insert(communities).values({ tenantId: tenant, slug: `act-${randomUUID().slice(0, 8)}`, name: "Harvest Community", createdBy: owner }).returning();
    // The owner's own membership (created with the community) is not "a new member"; Maria's is.
    await tx.insert(communityMemberships).values([{ tenantId: tenant, communityId: row.id, userId: owner, role: "owner", status: "active", joinedAt: ago(90) },
      { tenantId: tenant, communityId: row.id, userId: joiner, role: "member", status: "active", joinedAt: ago(30) }]);
    return row.id;
  });
  await withTenant(f.db, other, otherTenant, "communities:manage", async (tx) => {
    const [row] = await tx.insert(communities).values({ tenantId: otherTenant, slug: `act-o-${randomUUID().slice(0, 8)}`, name: "Other community", createdBy: other }).returning();
    await tx.insert(communityMemberships).values({ tenantId: otherTenant, communityId: row.id, userId: joiner, role: "member", status: "active", joinedAt: ago(5) });
  });
  doc = (await createDoc(f.db, owner, tenant, { title: "Preparing our hearts for Advent" })).id;
  contact = (await createContact(f.db, owner, tenant, { name: "Synthetic Recent Person", email: `recent-${randomUUID().slice(0, 6)}@example.invalid` } as never) as { id: string }).id;
  campaign = (await createCampaign(f.db, owner, tenant, { name: "Christmas outreach", type: "conference" }, randomUUID())).id;
  await withTenant(f.db, owner, tenant, "tasks:write", (tx) => tx.insert(crmTasks).values([
    { tenantId: tenant, title: "Call the new family", createdBy: owner, status: "done", completedAt: ago(60) },
    { tenantId: tenant, title: "Still open", createdBy: owner },
  ]));
  const client = await f.admin.connect();
  try {
    await client.query("begin");
    // The ledger's fundraising and pledge links and the newsletter's revision rows are not under test here.
    await client.query("set local session_replication_role = replica");
    const fund = randomUUID();
    await client.query(`insert into fundraising_campaigns(tenant_id,id,title,goal_cents,currency,created_by,idempotency_key,fingerprint) values ($1,$2,'General fund',100000,'EUR',$3,'fund1','fund1')`, [tenant, fund, owner]);
    await client.query(`insert into giving_ledger_entries(tenant_id,fundraising_id,amount_cents,currency,kind,gift_date,confirmed_by,confirmed_at,idempotency_key,fingerprint) values
      ($1,$2,2500,'EUR','gift',current_date,$3,$4,'a1','f1'),($1,$2,9900,'EUR','gift',current_date - 14,$3,$5,'a2','f2'),($1,$2,700,'EUR','gift',current_date,$3,$4,'a3','f3')`,
    [tenant, fund, owner, ago(10), ago(20)]);
    await client.query(`insert into giving_ledger_entries(tenant_id,fundraising_id,amount_cents,currency,kind,correction_of,reason,gift_date,confirmed_by,idempotency_key,fingerprint)
      values ($1,$2,-700,'EUR','reversal',(select id from giving_ledger_entries where tenant_id=$1 and idempotency_key='a3'),'entered_in_error',current_date,$3,'a4','f4')`, [tenant, fund, owner]);
    await client.query(`insert into newsletter_campaigns(tenant_id,name,created_by,state,frozen_at) values ($1,'Welcome to Harvest',$2,'sent',$3),($1,'Draft only',$2,'draft',null)`,
      [tenant, owner, ago(26 * 60)]);
    await client.query(`insert into contacts(tenant_id,name,created_at) values ($1,'Two weeks ago',now() - interval '14 days'),($1,'Erased',now())`, [tenant]);
    await client.query(`update contacts set erased_at = now() where tenant_id=$1 and name='Erased'`, [tenant]);
  } finally {
    await client.query("commit");
    client.release();
  }
}, 180_000);
afterAll(async () => { vi.unstubAllEnvs(); await f?.close(); });

const kinds = async (user: string) => (await ministryActivity(f.db, user, tenant, { now })).rows.map((row) => row.kind);

describe("activity feed", () => {
  it("refuses a member of another ministry", async () => {
    await expect(ministryActivity(f.db, other, tenant)).rejects.toMatchObject({ status: 403 });
  });

  it("gives the owner every kind from this ministry only, newest first", async () => {
    const page = await ministryActivity(f.db, owner, tenant, { now });
    const rows = page.rows.map((row) => [row.kind, row.subject]);
    expect(rows).toEqual(expect.arrayContaining([["member_joined", "Harvest Community"], ["gift_recorded", "General fund"], ["newsletter_sent", "Welcome to Harvest"],
      ["doc_updated", "Preparing our hearts for Advent"], ["task_completed", "Call the new family"]]));
    expect(rows).not.toContainEqual(["member_joined", "Other community"]);
    expect(rows.filter(([kind]) => kind === "newsletter_sent")).toHaveLength(1);
    // The reversed gift is not "a gift recorded"; the owner's own founding membership is not "a new member".
    expect(page.rows.filter((row) => row.kind === "gift_recorded").map((row) => row.amount?.cents).sort()).toEqual(["2500", "9900"]);
    expect(page.rows.filter((row) => row.kind === "member_joined")).toHaveLength(1);
    expect(page.rows.find((row) => row.kind === "member_joined")?.person).toBe("Maria Synthetic");
    expect(page.rows.map((row) => row.at)).toEqual([...page.rows.map((row) => row.at)].sort().reverse());
    expect(page.today).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("shows a viewer no gifts, newsletters or member names, and not the owner's private document", async () => {
    const page = await ministryActivity(f.db, viewer, tenant, { now });
    const seen = page.rows.map((row) => row.kind);
    expect(seen).not.toContain("gift_recorded");
    expect(seen).not.toContain("newsletter_sent");
    expect(seen).not.toContain("doc_updated");
    expect(page.rows.find((row) => row.kind === "member_joined")?.person).toBeNull();
    expect(seen).toContain("task_completed");
  });

  it("follows a collaborator's CRM view grant: completed tasks only", async () => {
    expect(new Set(await kinds(crmGuest))).toEqual(new Set(["task_completed"]));
  });

  it("pages with a cursor without repeating or skipping a row", async () => {
    const all = (await ministryActivity(f.db, owner, tenant, { now })).rows.map((row) => row.key);
    const first = await ministryActivity(f.db, owner, tenant, { now, limit: 2 });
    expect(first.rows.map((row) => row.key)).toEqual(all.slice(0, 2));
    const second = await ministryActivity(f.db, owner, tenant, { now, limit: 50, cursor: first.next });
    expect(second.rows.map((row) => row.key)).toEqual(all.slice(2));
    expect(second.next).toBeNull();
    await expect(ministryActivity(f.db, owner, tenant, { cursor: "forged" })).rejects.toThrow();
  });
});

describe("figure trends", () => {
  it("counts contacts added each week without erased ones, and nets giving of reversals", async () => {
    const home = await ministryHomeOverview(f.db, owner, tenant, now);
    expect(home.contactsTrend).toHaveLength(12);
    // This week: the recent person only (the erased contact is left out); two weeks ago: one. The ministry is new, so empty earlier weeks are gaps.
    expect(home.contactsTrend!.at(-1)!.value).toBe(1);
    expect(home.contactsTrend!.filter((point) => point.value === null).length).toBeGreaterThan(0);
    expect(home.giving?.trend.at(-1)?.value).toBe(2500);
    expect(home.giving?.trend.reduce((sum, point) => sum + (point.value ?? 0), 0)).toBe(12400);
    // A back-dated gift (before the ministry's first week) starts the giving series there: no interior gaps for the line to bridge.
    for (const trend of [home.contactsTrend!, home.giving!.trend]) {
      const first = trend.findIndex((point) => point.value !== null);
      expect(trend.slice(first).every((point) => point.value !== null)).toBe(true);
    }
  });
  it("gives a viewer neither trend", async () => {
    const home = await ministryHomeOverview(f.db, viewer, tenant, now);
    expect(home).not.toHaveProperty("contactsTrend");
    expect(home).not.toHaveProperty("giving");
  });
});

describe("recently opened", () => {
  const titles = async (user: string) => (await listRecentItems(f.db, user, tenant, 20)).map((item) => [item.kind, item.title]);

  it("records only what the member can read and lists it newest first", async () => {
    expect(await recordRecentItem(f.db, owner, tenant, "doc", doc, ago(4))).toBe(true);
    expect(await recordRecentItem(f.db, owner, tenant, "contact", contact, ago(3))).toBe(true);
    expect(await recordRecentItem(f.db, owner, tenant, "campaign", campaign, ago(2))).toBe(true);
    expect(await recordRecentItem(f.db, owner, tenant, "community", community, ago(1))).toBe(true);
    expect(await titles(owner)).toEqual([["community", "Harvest Community"], ["campaign", "Christmas outreach"], ["contact", "Synthetic Recent Person"], ["doc", "Preparing our hearts for Advent"]]);
    // Opening it again moves it up instead of adding a row.
    await recordRecentItem(f.db, owner, tenant, "doc", doc, now);
    expect((await titles(owner))[0]).toEqual(["doc", "Preparing our hearts for Advent"]);
    // A viewer cannot read people or the owner's private document, so nothing is recorded for them.
    expect(await recordRecentItem(f.db, viewer, tenant, "contact", contact)).toBe(false);
    expect(await recordRecentItem(f.db, viewer, tenant, "doc", doc)).toBe(false);
    expect(await recordRecentItem(f.db, viewer, tenant, "community", community)).toBe(true);
    expect(await titles(viewer)).toEqual([["community", "Harvest Community"]]);
    // An item of another ministry is never recorded here, and another ministry's member cannot write here.
    await expect(recordRecentItem(f.db, other, tenant, "community", community)).rejects.toMatchObject({ status: 403 });
  });

  it("keeps each member's rows private, also at the database", async () => {
    const seen = await withTenant(f.db, viewer, tenant, "workspace:read", (tx) => tx.select().from(recentItems));
    expect(seen.every((row) => row.userId === viewer)).toBe(true);
    await expect(withTenant(f.db, viewer, tenant, "workspace:read", (tx) => tx.insert(recentItems).values({ tenantId: tenant, userId: owner, kind: "community", itemId: community })))
      .rejects.toThrow();
  });

  it("keeps only the latest twenty", async () => {
    for (let i = 0; i < recentKeep + 3; i++) {
      const id = await withTenant(f.db, owner, tenant, "communities:manage", async (tx) =>
        (await tx.insert(communities).values({ tenantId: tenant, slug: `act-many-${i}-${randomUUID().slice(0, 6)}`, name: `Group ${i}`, createdBy: owner }).returning())[0].id);
      await recordRecentItem(f.db, owner, tenant, "community", id, new Date(now.getTime() + (i + 1) * 1000));
    }
    const [{ n }] = (await f.admin.query(`select count(*)::int as n from recent_items where tenant_id=$1 and user_id=$2`, [tenant, owner])).rows;
    expect(n).toBe(recentKeep);
  });

  it("drops an erased contact for everyone at once, in the database", async () => {
    await recordRecentItem(f.db, crmGuest, tenant, "contact", contact, new Date(now.getTime() + 60_000));
    await recordRecentItem(f.db, owner, tenant, "contact", contact, new Date(now.getTime() + 60_000));
    await eraseContact(f.db, owner, tenant, contact);
    const { rows } = await f.admin.query(`select user_id from recent_items where tenant_id=$1 and kind='contact'`, [tenant]);
    expect(rows).toEqual([]);
  });

  it("has every definer entry reset blank the erase flag", async () => {
    for (const reset of ["blog_scope_clear()", "account_self_reset()", "community_definer_reset()"]) {
      const { rows: [{ def }] } = await f.admin.query(`select pg_get_functiondef('public.${reset}'::regprocedure) def`);
      expect(def, reset).toContain("'app.recent_items_erase'");
    }
  });

  it("removes rows the member can no longer read when access narrows", async () => {
    await recordRecentItem(f.db, leaver, tenant, "campaign", campaign);
    await recordRecentItem(f.db, leaver, tenant, "community", community);
    await changeMemberAccess(f.db, owner, tenant, { userId: leaver, role: "collaborator", grants: { crm: "view" } });
    expect(await titles(leaver)).toEqual([]);
    const { rows } = await f.admin.query(`select kind from recent_items where tenant_id=$1 and user_id=$2`, [tenant, leaver]);
    expect(rows).toEqual([]);
  });

  it("records articles, forms and products under their editors' permissions, and drops them once removed", async () => {
    const article = (await createBlogPost(f.db, owner, tenant)).id;
    await f.admin.query(`update blog_posts set title = 'Advent reflections', version = version + 1 where id = $1`, [article]);
    const form = (await createCrmForm(f.db, owner, tenant, { destination: { type: "people" } })).id;
    const product = (await createCatalogItem(f.db, owner, tenant, { kind: "download", slug: `recent-${randomUUID().slice(0, 6)}`, title: "Prayer guide", summary: "A guide", visibility: "listed" })).id;
    const course = await createCatalogItem(f.db, owner, tenant, { kind: "course", slug: `recent-c-${randomUUID().slice(0, 6)}`, title: "Bible basics", summary: "Learn", visibility: "listed",
      lessons: [{ title: "One", body: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Lesson" }] }] }, published: true }] });
    const later = (s: number) => new Date(now.getTime() + 600_000 + s * 1000);
    expect(await recordRecentItem(f.db, owner, tenant, "article", article, later(1))).toBe(true);
    expect(await recordRecentItem(f.db, owner, tenant, "form", form, later(2))).toBe(true);
    expect(await recordRecentItem(f.db, owner, tenant, "product", product, later(3))).toBe(true);
    const top = (await listRecentItems(f.db, owner, tenant, 3)).map((item) => [item.kind, item.title, item.href]);
    expect(top).toEqual([["product", "Prayer guide", `/workspaces/${tenant}/products/${product}`], ["form", expect.any(String), `/workspaces/${tenant}/crm/forms/${form}`],
      ["article", "Advent reflections", `/workspaces/${tenant}/blog/${article}`]]);
    // A viewer edits neither articles nor forms, and row security keeps a draft product from a member who is not an author.
    expect(await recordRecentItem(f.db, viewer, tenant, "article", article)).toBe(false);
    expect(await recordRecentItem(f.db, viewer, tenant, "form", form)).toBe(false);
    expect(await recordRecentItem(f.db, viewer, tenant, "product", product)).toBe(false);
    // Once published, the viewer may open it; an item of another ministry is never recorded.
    await setCatalogState(f.db, owner, tenant, course.id, { version: course.version, state: "published" });
    expect(await recordRecentItem(f.db, viewer, tenant, "product", course.id)).toBe(true);
    const otherForm = (await createCrmForm(f.db, other, otherTenant, { destination: { type: "people" } })).id;
    expect(await recordRecentItem(f.db, owner, tenant, "form", otherForm)).toBe(false);
    // A collaborator with CRM view only loses nothing they could not open; a hidden (archived, deleted) item leaves the list for everyone.
    expect(await recordRecentItem(f.db, crmGuest, tenant, "product", course.id)).toBe(false);
    await f.admin.query(`update forms set archived_at = now() where id = $1`, [form]);
    await f.admin.query(`update catalog_items set state = 'archived' where id = $1`, [course.id]);
    await f.admin.query(`delete from blog_posts where id = $1`, [article]);
    const kinds = (await listRecentItems(f.db, owner, tenant, 20)).map((item) => `${item.kind}:${item.id}`);
    expect(kinds).toContain(`product:${product}`);
    expect(kinds).not.toContain(`form:${form}`);
    expect(kinds).not.toContain(`article:${article}`);
    expect((await listRecentItems(f.db, viewer, tenant, 20)).map((item) => item.id)).not.toContain(course.id);
    const { rows } = await f.admin.query(`select item_id from recent_items where tenant_id = $1 and item_id = any($2::uuid[])`, [tenant, [form, article, course.id]]);
    expect(rows).toEqual([]);
  });

  it("goes with the membership", async () => {
    await recordRecentItem(f.db, viewer, tenant, "campaign", campaign);
    await f.admin.query(`delete from workspace_members where tenant_id=$1 and user_id=$2`, [tenant, viewer]);
    const { rows } = await f.admin.query(`select kind from recent_items where tenant_id=$1 and user_id=$2`, [tenant, viewer]);
    expect(rows).toEqual([]);
  });
});

describe("community picture", () => {
  const readyFile = async (status: "ready" | "pending" = "ready") => withTenant(f.db, owner, tenant, "communities:manage", async (tx) => {
    const id = randomUUID();
    await tx.insert(communityPictureFiles).values({ id, tenantId: tenant, communityId: community, uploaderId: owner, key: `workspaces/${tenant}/communities/${community}/picture/${id}`,
      name: "picture.png", mime: "image/png", size: 10, checksum: "a".repeat(64), status });
    return id;
  });
  const version = async () => (await f.admin.query(`select version from communities where id=$1`, [community])).rows[0].version as number;

  it("is chosen by owners only, from a ready upload of this community, and shows on Home", async () => {
    const pending = await readyFile("pending");
    await expect(setCommunityPicture(f.db, owner, { tenantId: tenant, communityId: community }, { fileId: pending, version: await version() })).rejects.toMatchObject({ status: 409 });
    const ready = await readyFile();
    await expect(setCommunityPicture(f.db, crmGuest, { tenantId: tenant, communityId: community }, { fileId: ready, version: await version() })).rejects.toMatchObject({ status: 403 });
    const set = await setCommunityPicture(f.db, owner, { tenantId: tenant, communityId: community }, { fileId: ready, version: await version() });
    expect(set.coverFileId).toBe(ready);
    const home = await ministryHomeOverview(f.db, owner, tenant, now);
    expect(home.communities?.find((row) => row.id === community)?.picture).toBe(`/api/workspaces/${tenant}/communities/${community}/picture?v=${ready}`);
    expect(home.communities?.find((row) => row.id !== community)?.picture).toBeNull();
  });

  it("is refused by the database for a file of another community or one not ready", async () => {
    const pending = await readyFile("pending");
    await expect(f.admin.query(`update communities set picture_file_id=$1 where id=$2`, [pending, community])).rejects.toThrow(/ready upload/);
    // On insert too: a new community cannot borrow another community's ready picture.
    const ready = await readyFile();
    await expect(f.admin.query(`insert into communities (tenant_id, slug, name, created_by, picture_file_id) values ($1, $2, 'Borrowed', $3, $4)`,
      [tenant, `borrowed-${randomUUID().slice(0, 6)}`, owner, ready])).rejects.toThrow(/ready upload/);
  });

  it("keeps another ministry from reading the files", async () => {
    const seen = await withTenant(f.db, other, otherTenant, "workspace:read", (tx) => tx.select().from(communityPictureFiles));
    expect(seen).toEqual([]);
  });
});
