import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { testDatabase } from "../database";
import { users } from "../../src/db/schema";
import { createWorkspace } from "../../src/server/workspaces";
import { createCommunity, getCommunity, publishCommunity, updateCommunity } from "../../src/server/communities";
import { enterCommunity, leaveCommunity } from "../../src/server/community-joining";
import { arrangeCommunityShelf, createCatalogItem, setCatalogState, setCommunityProductLink } from "../../src/server/free-catalog";
import { saveEvent, transitionEvent } from "../../src/server/events";
import { communityWelcome } from "../../src/server/community-welcome";

// HC-12: a new member's welcome journey is assembled only from the community's own canonical reads and writes nothing.
const people = ["welcome-owner", "welcome-member", "welcome-outsider", "welcome-other"];
const [owner, member, outsider, other] = people;
let f: Awaited<ReturnType<typeof testDatabase>>;
let tenant: string, foreign: string, circle: string, quiet: string, starter: string, extra: string;
const body = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Lesson" }] }] };
const later = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();

async function open(workspace: string, id: string, user: string, patch: object = {}) {
  const { version } = await getCommunity(f.db, user, workspace, id);
  const updated = await updateCommunity(f.db, user, workspace, id, { version, visibility: "listed", allowOpen: true, ...patch });
  await publishCommunity(f.db, user, workspace, id, { version: updated.version, published: true });
}
async function course(slug: string, title: string) {
  const id = (await createCatalogItem(f.db, owner, tenant, { kind: "course", slug, title, visibility: "unlisted", lessons: [{ title: "One", body, published: true }] })).id;
  await setCatalogState(f.db, owner, tenant, id, { version: 1, state: "published" });
  return id;
}
async function event(title: string, startDay: number, community: string, publish = true) {
  const id = randomUUID();
  await saveEvent(f.db, owner, tenant, id, { version: 0, title, description: "", timeZone: "Europe/Berlin", startsAt: later(startDay), endsAt: later(startDay + 0.1) });
  await f.admin.query("insert into community_event_links(tenant_id,event_id,community_id) values ($1,$2,$3)", [tenant, id, community]);
  if (publish) await transitionEvent(f.db, owner, tenant, id, { action: "publish", version: 1 });
  return id;
}

beforeAll(async () => {
  vi.stubEnv("HARVEST_COMMUNITIES", "enabled");
  f = await testDatabase({ migrationOwner: true });
  await f.db.insert(users).values(people.map((id) => ({ id, name: id, email: `${id}@example.invalid`, emailVerified: true })));
  tenant = (await createWorkspace(f.db, owner, "Welcome Ministry", "church")).tenantId;
  foreign = (await createWorkspace(f.db, other, "Other Ministry", "church")).tenantId;
  circle = (await createCommunity(f.db, owner, tenant, { name: "Welcome circle", slug: "welcome-circle" })).id;
  quiet = (await createCommunity(f.db, owner, tenant, { name: "Quiet welcome", slug: "quiet-welcome" })).id;
  await open(tenant, circle, owner, { welcomeMessage: "Glad you are here.", rulesList: ["Be kind"] });
  await open(tenant, quiet, owner);
  const foreignCircle = (await createCommunity(f.db, other, foreign, { name: "Foreign welcome", slug: "foreign-welcome" })).id;
  await open(foreign, foreignCircle, other);
  starter = await course("new-here-course", "New here");
  extra = await course("second-course", "Second course");
  await setCommunityProductLink(f.db, owner, tenant, circle, extra, { position: 0 });
  await setCommunityProductLink(f.db, owner, tenant, circle, starter, { position: 1 });
});
afterAll(async () => { vi.unstubAllEnvs(); await f?.close(); });

it("answers nothing to people who are not active members", async () => {
  await expect(communityWelcome(f.db, outsider, "welcome-circle")).resolves.toBeNull();
  await expect(communityWelcome(f.db, outsider, "foreign-welcome")).resolves.toBeNull();
  await expect(communityWelcome(f.db, outsider, "Not a slug!")).resolves.toBeNull();
});

it("shows the welcome card and rules, with no starter course until the hosts feature one", async () => {
  const { rows: [{ rules_version }] } = await f.admin.query("select rules_version from communities where id=$1", [circle]);
  await enterCommunity(f.db, member, "welcome-circle", { rulesVersion: rules_version, adult: true });
  const welcome = await communityWelcome(f.db, member, "welcome-circle");
  expect(welcome).toMatchObject({ slug: "welcome-circle", name: "Welcome circle", message: "Glad you are here.", dismissed: false,
    rules: ["Be kind"], starterCourse: null, upcomingEvents: [] });
});

it("offers the featured course as the starter course without enrolling anyone", async () => {
  await arrangeCommunityShelf(f.db, owner, tenant, circle, { kind: "course", order: [extra, starter], featured: starter });
  const welcome = await communityWelcome(f.db, member, "welcome-circle");
  expect(welcome?.starterCourse).toMatchObject({ id: starter, slug: "new-here-course", title: "New here", featured: true, enrolled: false });
  const { rowCount } = await f.admin.query("select 1 from catalog_enrolments where item_id=$1 union all select 1 from entitlements where catalog_item_id=$1", [starter]);
  expect(rowCount).toBe(0);
  // An unpublished starter course disappears from the welcome; nothing else stands in for it.
  await setCatalogState(f.db, owner, tenant, starter, { version: 2, state: "draft" });
  expect((await communityWelcome(f.db, member, "welcome-circle"))?.starterCourse).toBeNull();
  await setCatalogState(f.db, owner, tenant, starter, { version: 3, state: "published" });
});

it("lists only this community's next three published events, never drafts, other communities' or unlinked events", async () => {
  await event("Fourth", 9, circle);
  await event("First", 1, circle);
  await event("Draft", 2, circle, false);
  await event("Third", 5, circle);
  await event("Second", 3, quiet);
  const unlinked = randomUUID();
  await saveEvent(f.db, owner, tenant, unlinked, { version: 0, title: "Unlinked", description: "", timeZone: "Europe/Berlin", startsAt: later(0.5), endsAt: later(0.6) });
  await transitionEvent(f.db, owner, tenant, unlinked, { action: "publish", version: 1 });
  const titles = async (user: string, slug: string) => (await communityWelcome(f.db, user, slug))?.upcomingEvents.map((e) => e.title);
  expect(await titles(member, "welcome-circle")).toEqual(["First", "Third", "Fourth"]);
  const welcome = await communityWelcome(f.db, member, "welcome-circle");
  expect(Object.keys(welcome!.upcomingEvents[0]).sort()).toEqual(["endsAt", "id", "location", "startsAt", "timeZone", "title"]);
  // A member of two communities still sees only the asked community's events in each welcome.
  await enterCommunity(f.db, member, "quiet-welcome", { rulesVersion: 0, adult: true });
  expect(await titles(member, "welcome-circle")).toEqual(["First", "Third", "Fourth"]);
  expect(await titles(member, "quiet-welcome")).toEqual(["Second"]);
  // The ministry owner (who sees every event in the Events list) also gets only the community's own.
  expect(await titles(owner, "quiet-welcome")).toEqual(["Second"]);
  expect(await titles(owner, "welcome-circle")).toEqual(["First", "Third", "Fourth"]);
  // The definer leaves no scope behind and answers nothing for a non-member.
  const { rows } = await f.pool.query(`select public.community_welcome_events($1,$2,now(),3) as events,
    current_setting('app.events_tenant',true) as e, current_setting('app.community_definer_tenant',true) as c`, [tenant, circle]);
  expect(rows[0]).toEqual({ events: null, e: "", c: "" });
});

it("stops answering once the member leaves", async () => {
  await leaveCommunity(f.db, member, "welcome-circle", {});
  await expect(communityWelcome(f.db, member, "welcome-circle")).resolves.toBeNull();
});
