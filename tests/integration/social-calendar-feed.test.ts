import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { sql } from "drizzle-orm";
import { testDatabase } from "../database";
import { depsFor, linkFixtureAccount, newFake, noNetwork, seedPeople, useTestKeys } from "./social-layer-fixture";
import { useKeyProvider } from "../../src/server/connect-key-provider";
import { changeDraft, saveDraft } from "../../src/server/social/drafts";
import { createSocialCalendarFeed, revokeSocialCalendarFeed, socialCalendarFeedResponse, socialCalendarFeedState } from "../../src/server/social/calendar-feed";
import { withTenant } from "../../src/server/tenancy";

const origin = "https://app.example.invalid";
const fake = newFake();
const deps = depsFor(fake);
let f: Awaited<ReturnType<typeof testDatabase>>;
let p: Awaited<ReturnType<typeof seedPeople>>;
let facebook: string;
let fetchSpy: ReturnType<typeof noNetwork>;
const fileOf = (url: string) => new URL(url).pathname.split("/").at(-1)!;
const feed = async (url: string, options = deps) => socialCalendarFeedResponse(f.db, fileOf(url), options);

async function schedule(content: string, minutes: number, options: Record<string, unknown> = {}) {
  const { draft } = await saveDraft(f.db, p.owner, p.tenant, { type: "post", content, connectionIds: [facebook], ...options }, deps);
  const at = new Date(Date.now() + minutes * 60_000).toISOString();
  return (await changeDraft(f.db, p.owner, p.tenant, draft.id, { action: "schedule", version: draft.version, target: { kind: "time", scheduledFor: at, timezone: "UTC" } }, deps)).draft;
}

beforeAll(async () => {
  vi.stubEnv("BETTER_AUTH_URL", origin);
  f = await testDatabase({ migrationOwner: true }); p = await seedPeople(f, "scf");
  useTestKeys(); fetchSpy = noNetwork();
  facebook = await linkFixtureAccount(f.db, p.owner, p.tenant, fake.accounts[1], fake);
}, 60_000);
afterEach(() => expect(fetchSpy).not.toHaveBeenCalled());
afterAll(async () => { fetchSpy?.mockRestore(); useKeyProvider(null); vi.unstubAllEnvs(); await f?.close(); });

it("is opt-in, shows the address once and keeps only the secret's hash", async () => {
  expect(await socialCalendarFeedState(f.db, p.admin, p.tenant, deps)).toEqual({ active: false, createdAt: null });
  const created = await createSocialCalendarFeed(f.db, p.admin, p.tenant, deps);
  expect(created.url).toMatch(new RegExp(`^${origin}/api/feeds/social/[A-Za-z0-9_-]{43}\\.ics$`));
  const state = await socialCalendarFeedState(f.db, p.admin, p.tenant, deps);
  expect(state).toEqual({ active: true, createdAt: created.createdAt });
  expect(JSON.stringify(state)).not.toContain(fileOf(created.url).slice(0, 43));
  const { rows } = await f.admin.query("select token_hash from social_calendar_feeds where user_id=$1", [p.admin]);
  expect(rows[0].token_hash).toMatch(/^[0-9a-f]{64}$/);
  expect(rows[0].token_hash).not.toContain(fileOf(created.url).slice(0, 43));
  const audit = await f.admin.query("select action, metadata from audit_logs where actor_id=$1 and action like 'social.calendar_feed.%'", [p.admin]);
  expect(audit.rows).toEqual([{ action: "social.calendar_feed.create", metadata: {} }]);
  await revokeSocialCalendarFeed(f.db, p.admin, p.tenant, deps);
});

it("lists scheduled posts with title and time only, and drops them once they are no longer scheduled", async () => {
  const later = await schedule("Sunday gathering at 10\nBring a friend and the kids.", 120);
  await schedule("  \n  Prayer   night  ", 240);
  const { url } = await createSocialCalendarFeed(f.db, p.owner, p.tenant, deps);
  const response = await feed(url);
  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toBe("text/calendar; charset=utf-8");
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  const raw = await response.text();
  expect(raw.split("\r\n").every(line => Buffer.byteLength(line) <= 75)).toBe(true);
  const body = raw.replaceAll("\r\n ", "");
  expect(body).toContain("BEGIN:VCALENDAR\r\n");
  expect(body).toContain("X-WR-CALNAME:scf ministry social posts");
  expect(body).toContain("SUMMARY:Facebook: Sunday gathering at 10\r\n");
  expect(body).toContain("SUMMARY:Facebook: Prayer night");
  expect(body).not.toContain("Bring a friend");
  expect(body.match(/BEGIN:VEVENT/g)).toHaveLength(2);
  const post = later.destinations[0];
  expect(body).toContain(`UID:${post.id}.${p.tenant}@social.harvest`);
  await changeDraft(f.db, p.owner, p.tenant, later.id, { action: "cancel", version: later.version }, deps);
  const after = await (await feed(url)).text();
  expect(after).not.toContain("Sunday gathering");
  expect(after.match(/BEGIN:VEVENT/g)).toHaveLength(1);
});

it("answers the same 404 for unknown, replaced and removed addresses and when Social is off", async () => {
  const first = await createSocialCalendarFeed(f.db, p.admin, p.tenant, deps);
  expect((await feed(first.url)).status).toBe(200);
  const second = await createSocialCalendarFeed(f.db, p.admin, p.tenant, deps);
  expect((await feed(first.url)).status).toBe(404);
  expect((await feed(second.url)).status).toBe(200);
  expect((await feed(second.url, { ...deps, enabled: false })).status).toBe(404);
  for (const file of ["nope.ics", "a".repeat(43), `${"a".repeat(43)}.ics`, `${fileOf(second.url).slice(0, 43)}x.ics`]) {
    expect((await socialCalendarFeedResponse(f.db, file, deps)).status).toBe(404);
  }
  await revokeSocialCalendarFeed(f.db, p.admin, p.tenant, deps);
  expect((await feed(second.url)).status).toBe(404);
  expect(await revokeSocialCalendarFeed(f.db, p.admin, p.tenant, deps)).toEqual({ active: false, createdAt: null });
});

it("is only for people with Social access, and stops when that access ends", async () => {
  for (const user of [p.member, p.viewer, p.outsider]) {
    await expect(createSocialCalendarFeed(f.db, user, p.tenant, deps)).rejects.toMatchObject({ status: 404 });
  }
  const setRole = (role: string) => f.admin.query("update workspace_members set role_id=$3 where tenant_id=$1 and user_id=$2", [p.tenant, p.admin, role]);
  const rows = async () => (await f.admin.query("select 1 from social_calendar_feeds where user_id=$1", [p.admin])).rowCount;
  // Losing access stops the feed and removes the link on its next refresh, so it does not quietly work again when access returns.
  const { url } = await createSocialCalendarFeed(f.db, p.admin, p.tenant, deps);
  expect((await feed(url)).status).toBe(200);
  await setRole("member");
  expect((await feed(url)).status).toBe(404);
  expect(await rows()).toBe(0);
  await setRole("admin");
  expect((await feed(url)).status).toBe(404);
  // Without access, the person still sees and can remove their own link (here before any refresh removed it).
  const again = await createSocialCalendarFeed(f.db, p.admin, p.tenant, deps);
  await setRole("viewer");
  expect(await socialCalendarFeedState(f.db, p.admin, p.tenant, deps)).toMatchObject({ active: true });
  await expect(createSocialCalendarFeed(f.db, p.admin, p.tenant, deps)).rejects.toMatchObject({ status: 404 });
  expect(await revokeSocialCalendarFeed(f.db, p.admin, p.tenant, deps)).toEqual({ active: false, createdAt: null });
  expect(await rows()).toBe(0);
  await setRole("admin");
  expect((await feed(again.url)).status).toBe(404);
  // Leaving the ministry removes the link with the membership.
  await createSocialCalendarFeed(f.db, p.admin, p.tenant, deps);
  await f.admin.query("delete from workspace_members where tenant_id=$1 and user_id=$2", [p.tenant, p.admin]);
  expect((await f.admin.query("select 1 from social_calendar_feeds where user_id=$1", [p.admin])).rowCount).toBe(0);
});

it("keeps each person's link private to them, even from owners", async () => {
  await createSocialCalendarFeed(f.db, p.owner, p.tenant, deps);
  const seen = await withTenant(f.db, p.owner, p.tenant, "social:schedule", tx => tx.execute(sql`select user_id from social_calendar_feeds`));
  expect(seen.rows.map(row => row.user_id)).toEqual([p.owner]);
  await expect(withTenant(f.db, p.owner, p.tenant, "social:schedule", tx => tx.execute(sql`select token_hash from social_calendar_feeds`)))
    .rejects.toThrow();
  await expect(withTenant(f.db, p.owner, p.tenant, "social:schedule", tx => tx.execute(sql`insert into social_calendar_feeds (tenant_id, user_id, token_hash)
    values (${p.tenant}, ${p.viewer}, ${"0".repeat(64)})`))).rejects.toThrow();
  const outside = await f.admin.query(`select has_function_privilege('public', 'public.social_calendar_feed_owner(text)', 'execute') as owner_pub,
    has_function_privilege('public', 'public.social_calendar_feed_drop(text)', 'execute') as drop_pub`);
  expect(outside.rows[0]).toEqual({ owner_pub: false, drop_pub: false });
  // The app role cannot remove someone else's link directly.
  await f.admin.query("insert into workspace_members (tenant_id, user_id, role_id) values ($1, $2, 'admin')", [p.tenant, p.admin]);
  await createSocialCalendarFeed(f.db, p.admin, p.tenant, deps);
  await withTenant(f.db, p.owner, p.tenant, "social:schedule", tx => tx.execute(sql`delete from social_calendar_feeds where user_id <> ${p.owner}`));
  expect((await f.admin.query("select 1 from social_calendar_feeds where tenant_id=$1 and user_id<>$2", [p.tenant, p.owner])).rowCount).toBeGreaterThan(0);
});
