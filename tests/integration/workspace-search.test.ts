import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { testDatabase } from "../database";
import { users } from "../../src/db/schema";
import { createWorkspace, putMember, updateWorkspacePeopleFeatures } from "../../src/server/workspaces";
import { createCampaign } from "../../src/server/campaigns";
import { createContact } from "../../src/server/contacts";
import { createDeal, listPipelines } from "../../src/server/crm-deals";
import { createCrmForm } from "../../src/server/crm-forms";
import { saveEvent, searchEvents, transitionEvent } from "../../src/server/events";
import { createCommunity } from "../../src/server/communities";
import { searchWorkspaceRecords } from "../../src/server/phone-search";

// Global search: projects, events, deals and forms join people and docs, each only for someone who may open it.
vi.mock("server-only", () => ({}));
let f: Awaited<ReturnType<typeof testDatabase>>, tenant: string, other: string;
const ids = ["ws-owner", "ws-viewer", "ws-outsider"];
const found = async (user: string, where = tenant) => (await searchWorkspaceRecords(f.db, user, where, "Summer")).map((hit) => hit.kind).sort();
beforeAll(async () => {
  vi.stubEnv("HARVEST_COMMUNITIES", "enabled");
  f = await testDatabase({ migrationOwner: true });
  await f.db.insert(users).values(ids.map((id) => ({ id, name: id, email: `${id}@example.invalid`, emailVerified: true })));
  tenant = (await createWorkspace(f.db, "ws-owner", "Grace Fellowship", "ministry_nonprofit")).tenantId;
  other = (await createWorkspace(f.db, "ws-outsider", "Hope Chapel", "church")).tenantId;
  await putMember(f.db, "ws-owner", tenant, "ws-viewer@example.invalid", "viewer");
}, 120000);
afterAll(async () => { await f?.close(); });

it("finds a project, an event, a deal and a form by name, and keeps the form from a viewer and everything from another ministry", async () => {
  await createCampaign(f.db, "ws-owner", tenant, { name: "Summer mission", type: "custom_project" }, crypto.randomUUID());
  await updateWorkspacePeopleFeatures(f.db, "ws-owner", tenant, { pipelines: true });
  const [pipeline] = await listPipelines(f.db, "ws-owner", tenant);
  const person = await createContact(f.db, "ws-owner", tenant, { name: "Daniel Grant" }) as { id: string };
  await createDeal(f.db, "ws-owner", tenant, { name: "Summer partner", pipelineId: pipeline.id, stageId: pipeline.stages[0].id, contactId: person.id });
  const form = await createCrmForm(f.db, "ws-owner", tenant, { template: "visitor" });
  await f.admin.query("update form_versions set definition = jsonb_set(definition, '{title}', '\"Summer sign-up\"') where form_id = $1", [form.id]);
  const event = crypto.randomUUID(), day = 86_400_000, at = (days: number) => new Date(Date.now() + days * day).toISOString();
  await saveEvent(f.db, "ws-owner", tenant, event, { version: 0, title: "Summer picnic", timeZone: "Europe/Bucharest", startsAt: at(20), endsAt: at(20.1) });
  expect(await found("ws-owner")).toEqual(["deal", "event", "form", "project"]);
  // A draft event and a form are for those who manage them.
  expect(await found("ws-viewer")).toEqual(["deal", "project"]);
  await transitionEvent(f.db, "ws-owner", tenant, event, { action: "publish", version: 1 });
  // Published with no community, it still is not the viewer's to open.
  expect(await found("ws-viewer")).toEqual(["deal", "project"]);
  await expect(found("ws-outsider")).rejects.toMatchObject({ status: expect.any(Number) });
  expect(await found("ws-outsider", other)).toEqual([]);
  // Deals follow the Pipelines switch, as their menus do.
  await updateWorkspacePeopleFeatures(f.db, "ws-owner", tenant, { pipelines: false });
  expect(await found("ws-owner")).toEqual(["event", "form", "project"]);
});

it("finds events of any date for those who may open them, and nothing for anyone else", async () => {
  const day = 86_400_000, at = (days: number) => new Date(Date.now() + days * day).toISOString();
  for (const [title, days] of [["Harvest supper long ago", -500], ["Harvest supper far ahead", 500]] as const)
    await saveEvent(f.db, "ws-owner", tenant, crypto.randomUUID(), { version: 0, title, timeZone: "Europe/Bucharest", startsAt: at(days), endsAt: at(days + 0.1) });
  // Upcoming first, then past.
  expect((await searchEvents(f.db, "ws-owner", tenant, "harvest supper")).map((event) => event.title)).toEqual(["Harvest supper far ahead", "Harvest supper long ago"]);
  expect(await searchEvents(f.db, "ws-viewer", tenant, "harvest supper")).toEqual([]);
  expect(await searchEvents(f.db, "ws-outsider", tenant, "harvest supper")).toEqual([]);
  expect(await searchEvents(f.db, "ws-outsider", other, "harvest supper")).toEqual([]);
});

it("opens an event for a community member on their community's page, coming events first, and never offers one they cannot open", async () => {
  const day = 86_400_000, at = (days: number) => new Date(Date.now() + days * day).toISOString();
  const community = (await createCommunity(f.db, "ws-owner", tenant, { name: "Choir", slug: "choir" })).id;
  await f.admin.query("update communities set status = 'published' where id = $1", [community]);
  const make = async (title: string, days: number) => {
    const id = crypto.randomUUID();
    // An ended event cannot be published, so every one is published ahead of time and then moved to its day.
    await saveEvent(f.db, "ws-owner", tenant, id, { version: 0, title, timeZone: "Europe/Bucharest", startsAt: at(1), endsAt: at(1.05) });
    await f.admin.query("insert into community_event_links (tenant_id, event_id, community_id) values ($1, $2, $3)", [tenant, id, community]);
    await transitionEvent(f.db, "ws-owner", tenant, id, { action: "publish", version: 1 });
    await f.admin.query("update events set starts_at = $2, ends_at = $3 where id = $1", [id, at(days), at(days + 0.05)]);
    return id;
  };
  // Six weekly services already over and one coming: the coming one leads, and the oldest falls off the five.
  for (let week = 6; week >= 1; week--) await make(`Choir night ${week} weeks ago`, -7 * week);
  const next = await make("Choir night next week", 7);
  const events = async (user: string) => (await searchWorkspaceRecords(f.db, user, tenant, "Choir night")).filter((hit) => hit.kind === "event");
  expect((await events("ws-owner")).map((hit) => hit.title)).toEqual(["Choir night next week", ...[1, 2, 3, 4].map((week) => `Choir night ${week} weeks ago`)]);
  expect((await events("ws-owner"))[0].href).toBe(`/workspaces/${tenant}/events/${next}`);
  // A viewer outside the community gets nothing; as its member, the community's event page.
  expect(await events("ws-viewer")).toEqual([]);
  await f.admin.query("insert into community_memberships (tenant_id, community_id, user_id, status) values ($1, $2, 'ws-viewer', 'active')", [tenant, community]);
  await f.admin.query("insert into entitlements (tenant_id, id, user_id, resource_type, resource_id, source) values ($1, gen_random_uuid(), 'ws-viewer', 'community', $2, 'admin_grant')", [tenant, community]);
  expect((await events("ws-viewer"))[0]).toEqual({ id: next, kind: "event", title: "Choir night next week", href: `/communities/choir/events/${next}` });
});

it("opens an event only in a community that admits the person, not in one whose access has lapsed", async () => {
  const day = 86_400_000, at = (days: number) => new Date(Date.now() + days * day).toISOString();
  const join = async (name: string, lapsed: boolean) => {
    const id = (await createCommunity(f.db, "ws-owner", tenant, { name, slug: name.toLowerCase() })).id;
    await f.admin.query("update communities set status = 'published' where id = $1", [id]);
    await f.admin.query("insert into community_memberships (tenant_id, community_id, user_id, status) values ($1, $2, 'ws-viewer', 'active')", [tenant, id]);
    await f.admin.query(`insert into entitlements (tenant_id, id, user_id, resource_type, resource_id, source, valid_from, valid_until)
      values ($1, gen_random_uuid(), 'ws-viewer', 'community', $2, 'admin_grant', now() - interval '2 days', ${lapsed ? "now() - interval '1 day'" : "null"})`, [tenant, id]);
    return id;
  };
  // The lapsed one sorts first by name.
  const alpha = await join("Alpha", true), beta = await join("Beta", false);
  const make = async (title: string, communitiesOf: string[]) => {
    const id = crypto.randomUUID();
    await saveEvent(f.db, "ws-owner", tenant, id, { version: 0, title, timeZone: "Europe/Bucharest", startsAt: at(3), endsAt: at(3.05) });
    for (const community of communitiesOf) await f.admin.query("insert into community_event_links (tenant_id, event_id, community_id) values ($1, $2, $3)", [tenant, id, community]);
    await transitionEvent(f.db, "ws-owner", tenant, id, { action: "publish", version: 1 });
    return id;
  };
  const both = await make("Retreat for both", [alpha, beta]), only = await make("Retreat for the lapsed", [alpha]), other = await make("Retreat for Beta", [beta]);
  const hrefs = (await searchWorkspaceRecords(f.db, "ws-viewer", tenant, "Retreat for")).filter((hit) => hit.kind === "event").map((hit) => hit.href).sort();
  expect(hrefs).toEqual([`/communities/beta/events/${both}`, `/communities/beta/events/${other}`].sort());
  expect(hrefs.join()).not.toContain(only);
});

it("U03-08: finds open communities and visible posts only for active members of that ministry, never closed, paused, hidden, deleted or held-back ones", async () => {
  const makeCommunity = async (owner: string, where: string, name: string, slug: string, opts: { status?: string; archived?: boolean; paused?: boolean; tagline?: string } = {}) => {
    const id = (await createCommunity(f.db, owner, where, { name, slug, tagline: opts.tagline })).id;
    await f.admin.query("update communities set status = $2, archived_at = $3 where id = $1", [id, opts.status ?? "published", opts.archived ? new Date() : null]);
    if (opts.paused)
      await f.admin.query("insert into community_takedowns (target_type, target_id, tenant_id, community_id, hidden, reason, changed_by) values ('community', $1, $2, $1, true, 'Synthetic pause', $3)", [id, where, owner]);
    const category = (await f.admin.query("select id from community_categories where community_id = $1 limit 1", [id])).rows[0].id as string;
    return { id, category };
  };
  const joinMember = async (where: string, communityId: string, userId: string, opts: { lapsed?: boolean } = {}) => {
    await f.admin.query("insert into community_memberships (tenant_id, community_id, user_id, status) values ($1, $2, $3, 'active') on conflict (tenant_id, community_id, user_id) do update set status = 'active'", [where, communityId, userId]);
    await f.admin.query(`insert into entitlements (tenant_id, id, user_id, resource_type, resource_id, source, valid_from, valid_until)
      values ($1, gen_random_uuid(), $3, 'community', $2, 'admin_grant', now() - interval '2 days', ${opts.lapsed ? "now() - interval '1 day'" : "null"})`, [where, communityId, userId]);
  };
  const makePost = async (where: string, communityId: string, categoryId: string, authorId: string, title: string, opts: { removed?: boolean; held?: boolean; hidden?: boolean; body?: string } = {}) => {
    const id = (await f.admin.query(
      "insert into community_posts (tenant_id, community_id, category_id, author_id, title, body, body_text, removed_at, held_at, held_reason) values ($1, $2, $3, $4, $5, '{}'::jsonb, $6, $7, $8, $9) returning id",
      [where, communityId, categoryId, authorId, title, opts.body ?? "", opts.removed ? new Date() : null, opts.held ? new Date() : null, opts.held ? "first_post" : null],
    )).rows[0].id as string;
    if (opts.hidden)
      await f.admin.query("insert into community_takedowns (target_type, target_id, tenant_id, community_id, hidden, reason, changed_by) values ('post', $1, $2, $3, true, 'Synthetic hide', 'ws-owner')", [id, where, communityId]);
    return id;
  };

  // Ministry A: create all published first so the membership trigger admits ws-viewer before pausing/closing/archiving.
  const open = await makeCommunity("ws-owner", tenant, "Lantern Circle", "lantern-circle");
  const paused = await makeCommunity("ws-owner", tenant, "Lantern Paused", "lantern-paused");
  const closed = await makeCommunity("ws-owner", tenant, "Lantern Closed", "lantern-closed");
  const archivedStatus = await makeCommunity("ws-owner", tenant, "Lantern Archived", "lantern-archived");
  const draft = await makeCommunity("ws-owner", tenant, "Lantern Draft", "lantern-draft");
  const unjoined = await makeCommunity("ws-owner", tenant, "Lantern Private", "lantern-private");
  const lapsed = await makeCommunity("ws-owner", tenant, "Lantern Lapsed", "lantern-lapsed");

  for (const c of [open, paused, closed, archivedStatus, draft]) await joinMember(tenant, c.id, "ws-viewer");
  await joinMember(tenant, lapsed.id, "ws-viewer", { lapsed: true });

  // Posts in open: one visible, one hidden (by viewer as author!), one held back (by viewer as author!), one deleted.
  const visiblePost = await makePost(tenant, open.id, open.category, "ws-owner", "Lantern welcome note");
  const bodyMatchPost = await makePost(tenant, open.id, open.category, "ws-owner", "Opening prayer", { body: "Bring a lantern this Friday." });
  const hiddenPost = await makePost(tenant, open.id, open.category, "ws-viewer", "Lantern hidden post");
  const heldPost = await makePost(tenant, open.id, open.category, "ws-viewer", "Lantern held post", { held: true });
  const deletedPost = await makePost(tenant, open.id, open.category, "ws-owner", "Lantern deleted post", { removed: true });
  await makePost(tenant, paused.id, paused.category, "ws-owner", "Lantern paused post");
  await makePost(tenant, closed.id, closed.category, "ws-owner", "Lantern closed post");
  await makePost(tenant, unjoined.id, unjoined.category, "ws-owner", "Lantern private post");
  await makePost(tenant, lapsed.id, lapsed.category, "ws-owner", "Lantern lapsed post");

  // Apply post-join state changes: hidden post, paused community, closed community, archived status, draft status.
  await f.admin.query("insert into community_takedowns (target_type, target_id, tenant_id, community_id, hidden, reason, changed_by) values ('post', $1, $2, $3, true, 'Synthetic hide', 'ws-owner')", [hiddenPost, tenant, open.id]);
  await f.admin.query("insert into community_takedowns (target_type, target_id, tenant_id, community_id, hidden, reason, changed_by) values ('community', $1, $2, $1, true, 'Synthetic pause', 'ws-owner')", [paused.id, tenant]);
  await f.admin.query("update communities set archived_at = now() where id = $1", [closed.id]);
  await f.admin.query("update communities set status = 'archived' where id = $1", [archivedStatus.id]);
  await f.admin.query("update communities set status = 'draft' where id = $1", [draft.id]);

  // Ministry B: viewer is also a member here, but searching inside ministry A must not return ministry B.
  await putMember(f.db, "ws-outsider", other, "ws-viewer@example.invalid", "viewer");
  const otherComm = await makeCommunity("ws-outsider", other, "Lantern Hope", "lantern-hope");
  await joinMember(other, otherComm.id, "ws-viewer");
  const otherPost = await makePost(other, otherComm.id, otherComm.category, "ws-outsider", "Lantern other ministry post");

  const viewerHits = await searchWorkspaceRecords(f.db, "ws-viewer", tenant, "Lantern");
  const viewerCommunities = viewerHits.filter((hit) => hit.kind === "community");
  const viewerPosts = viewerHits.filter((hit) => hit.kind === "communityPost");

  expect(viewerCommunities).toEqual([{ id: open.id, kind: "community", title: "Lantern Circle", href: "/communities/lantern-circle" }]);
  expect(viewerPosts.map((hit) => hit.id).sort()).toEqual([bodyMatchPost, visiblePost].sort());
  expect(viewerPosts.find((hit) => hit.id === visiblePost)).toEqual({
    id: visiblePost,
    kind: "communityPost",
    title: "Lantern welcome note",
    href: `/communities/lantern-circle/posts/${visiblePost}`,
  });
  const viewerTitles = viewerHits.map((hit) => hit.title).join(" | ");
  for (const forbidden of ["hidden", "held", "deleted", "paused", "closed", "archived", "draft", "private", "lapsed", "other ministry"])
    expect(viewerTitles.toLowerCase()).not.toContain(forbidden);
  expect(viewerHits.map((hit) => hit.id)).not.toContain(heldPost);
  expect(viewerHits.map((hit) => hit.id)).not.toContain(hiddenPost);
  expect(viewerHits.map((hit) => hit.id)).not.toContain(deletedPost);
  expect(viewerHits.map((hit) => hit.id)).not.toContain(otherPost);

  // Searching inside ministry B returns only ministry B's community and post.
  const otherHits = await searchWorkspaceRecords(f.db, "ws-viewer", other, "Lantern");
  expect(otherHits.filter((hit) => hit.kind === "community")).toEqual([{ id: otherComm.id, kind: "community", title: "Lantern Hope", href: "/communities/lantern-hope" }]);
  expect(otherHits.filter((hit) => hit.kind === "communityPost")).toEqual([{ id: otherPost, kind: "communityPost", title: "Lantern other ministry post", href: `/communities/lantern-hope/posts/${otherPost}` }]);

  // Community owner (staff) also must never see paused, closed, hidden, deleted, or held-back items in global search (lapsed is only lapsed for ws-viewer).
  const ownerHits = await searchWorkspaceRecords(f.db, "ws-owner", tenant, "Lantern");
  expect(ownerHits.filter((hit) => hit.kind === "community").map((hit) => hit.id).sort()).toEqual([open.id, unjoined.id, lapsed.id].sort());
  expect(ownerHits.filter((hit) => hit.kind === "communityPost").map((hit) => hit.title)).not.toContain("Lantern hidden post");
  expect(ownerHits.filter((hit) => hit.kind === "communityPost").map((hit) => hit.title)).not.toContain("Lantern held post");
  expect(ownerHits.filter((hit) => hit.kind === "communityPost").map((hit) => hit.title)).not.toContain("Lantern deleted post");

  // Non-member of ministry A is refused.
  await expect(searchWorkspaceRecords(f.db, "ws-outsider", tenant, "Lantern")).rejects.toMatchObject({ status: expect.any(Number) });
});

it("U03-08: caps communities and community posts at 5 each", async () => {
  const created: string[] = [];
  let firstCategory = "", firstId = "";
  for (let i = 1; i <= 7; i++) {
    const id = (await createCommunity(f.db, "ws-owner", tenant, { name: `Cedar Group ${i}`, slug: `cedar-group-${i}` })).id;
    await f.admin.query("update communities set status = 'published' where id = $1", [id]);
    if (i === 1) {
      firstId = id;
      firstCategory = (await f.admin.query("select id from community_categories where community_id = $1 limit 1", [id])).rows[0].id as string;
    }
    created.push(id);
  }
  for (let i = 1; i <= 7; i++) {
    await f.admin.query(
      "insert into community_posts (tenant_id, community_id, category_id, author_id, title, body, body_text) values ($1, $2, $3, 'ws-owner', $4, '{}'::jsonb, '')",
      [tenant, firstId, firstCategory, `Cedar Post ${i}`],
    );
  }
  const hits = await searchWorkspaceRecords(f.db, "ws-owner", tenant, "Cedar");
  expect(hits.filter((hit) => hit.kind === "community")).toHaveLength(5);
  expect(hits.filter((hit) => hit.kind === "communityPost")).toHaveLength(5);
});

it("U03-08: finds a matching visible post older than 50 newer posts in the same community", async () => {
  const communityId = (await createCommunity(f.db, "ws-owner", tenant, { name: "Archive Test", slug: "archive-test" })).id;
  await f.admin.query("update communities set status = 'published' where id = $1", [communityId]);
  const category = (await f.admin.query("select id from community_categories where community_id = $1 limit 1", [communityId])).rows[0].id as string;
  const oldTime = new Date(Date.now() - 100 * 86_400_000);
  const oldPost = (await f.admin.query(
    "insert into community_posts (tenant_id, community_id, category_id, author_id, title, body, body_text, created_at) values ($1, $2, $3, 'ws-owner', 'Olive branch legacy', '{}'::jsonb, '', $4) returning id",
    [tenant, communityId, category, oldTime],
  )).rows[0].id as string;
  // Insert 55 newer matching held-back posts: page 1 of listPosts (50 rows) would miss the older visible post.
  for (let i = 1; i <= 55; i++) {
    await f.admin.query(
      "insert into community_posts (tenant_id, community_id, category_id, author_id, title, body, body_text, held_at, held_reason, created_at) values ($1, $2, $3, 'ws-owner', $4, '{}'::jsonb, '', $5, 'first_post', $5)",
      [tenant, communityId, category, `Olive newer held ${i}`, new Date(Date.now() - (60 - i) * 60_000)],
    );
  }
  const hits = await searchWorkspaceRecords(f.db, "ws-owner", tenant, "Olive");
  expect(hits.filter((hit) => hit.kind === "communityPost")).toEqual([
    { id: oldPost, kind: "communityPost", title: "Olive branch legacy", href: `/communities/archive-test/posts/${oldPost}` },
  ]);
});

