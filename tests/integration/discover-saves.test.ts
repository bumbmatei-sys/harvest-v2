import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { sql } from "drizzle-orm";
import { testDatabase } from "../database";
import { users } from "../../src/db/schema";
import { createWorkspace } from "../../src/server/workspaces";
import { createCommunity } from "../../src/server/communities";
import { createCatalogItem, setCatalogState } from "../../src/server/free-catalog";
import { saveLanding } from "../../src/server/catalog-landing";
import { changeListing } from "../../src/server/discover/owner";
import { searchDiscover } from "../../src/server/discover/public";
import { listDiscoverSaveKeys, maxDiscoverSaves, setDiscoverSave } from "../../src/server/discover/saves";
import { decideReview } from "../../src/server/discover/platform";
import { withUser } from "../../src/server/tenancy";
import type { DiscoverDeps } from "../../src/server/discover/registry";

// Discover price sorts and saved listings (0190, founder 4 Dec 2026). Migrations run as a non-superuser owner, so the owner policies the search and the
// account functions rely on are exercised under FORCE RLS.
const deps: DiscoverDeps = { enabled: true, now: () => new Date() };
const off: DiscoverDeps = { enabled: false, now: () => new Date() };
let f: Awaited<ReturnType<typeof testDatabase>>, a: string, b: string;
const q = (query: string, values?: unknown[]) => f.admin.query(query, values);
const search = (params: Record<string, string>, user: string | null = null) => searchDiscover(f.db, new URLSearchParams(params), deps, user);
const names = async (params: Record<string, string>, user: string | null = null) => (await search(params, user)).items.map((i) => i.name);
const lesson = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Lesson" }] }] };
const ids: Record<string, string> = {};

/** A listing approved for exactly its current fields, inserted as the projection (the shape refresh writes). */
async function listing(type: "community" | "course" | "product", name: string, tenant: string, free: boolean, price: number | null, at: string) {
  const id = randomUUID(), slug = `${name.toLowerCase().replace(/\s+/g, "-")}-${id.slice(0, 6)}`;
  if (type !== "community") await q("insert into catalog_items (tenant_id,id,kind,slug,title,state,visibility) values ($1,$2,$3,$4,$5,'published','listed')", [tenant, id, type === "course" ? "course" : "download", slug, name]);
  await q(`insert into discover_listings(resource_type,resource_id,tenant_id,slug,name,host_name,pricing,admission,search_text,is_free,content_hash,audience,price_cents,price_currency,updated_at)
    values ($1,$2,$3,$4,$5,'Example Host',$6,'{}',$7,$8,$12,'church',$9,$10,$11)`, [type, id, tenant, slug, name, free ? "free" : "paid", name.toLowerCase(), free, price, price && price > 0 ? "EUR" : null, at, id]);
  await q("insert into discover_controls(tenant_id,resource_type,resource_id,review_state,reviewed_by,reviewed_hash,current_hash,owner_opt_in) values ($1,$2,$3,'approved','x',$4,$4,true)", [tenant, type, id, id]);
  ids[name] = id;
  return id;
}

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  await f.db.insert(users).values(["s-owner", "s-other", "s-me", "s-peer"].map((id) => ({ id, name: id, email: `${id}@example.invalid`, emailVerified: true })));
  a = (await createWorkspace(f.db, "s-owner", "Grace Example Church", "church")).tenantId;
  b = (await createWorkspace(f.db, "s-other", "Other Example Ministry", "church")).tenantId;
  // Same update time for the price ties, so the tie-break (then the id) is what orders them.
  await listing("product", "Free guide", a, true, 0, "2026-12-01T10:00:00Z");
  await listing("course", "Deep course", a, false, 4900, "2026-12-02T10:00:00Z");
  await listing("course", "Short course", b, false, 1500, "2026-12-03T10:00:00Z");
  await listing("community", "Paid circle", a, false, null, "2026-12-04T10:00:00Z");
  await listing("community", "Open circle", b, true, 0, "2026-12-01T10:00:00Z");
}, 120_000);
afterAll(async () => { await f?.close(); });

it("sorts by price both ways: free as 0 first when rising, an unknown price last in both directions, ties by the newest change", async () => {
  const rising = await names({ sort: "price_asc", currency: "EUR" });
  expect(rising.slice(0, 2).sort()).toEqual(["Free guide", "Open circle"]);
  expect(rising.slice(2)).toEqual(["Short course", "Deep course", "Paid circle"]);
  expect(await names({ sort: "price_desc", currency: "EUR" })).toEqual(["Deep course", "Short course", ...rising.slice(0, 2), "Paid circle"]);
  // Stable: the same query answers the same order.
  expect(await names({ sort: "price_asc", currency: "EUR" })).toEqual(rising);
  // Ties (both free, same change time) fall to the id, as every other sort does.
  const [x, y] = [ids["Free guide"], ids["Open circle"]].sort().reverse();
  expect(rising.slice(0, 2)).toEqual([x, y].map((id) => Object.keys(ids).find((name) => ids[name] === id)));
  expect(await names({ sort: "newest" })).toEqual(["Paid circle", "Short course", "Deep course", ...rising.slice(0, 2)]);
  // With the price filter and a type.
  expect(await names({ sort: "price_desc", free: "0" })).toEqual(["Deep course", "Short course", "Paid circle"]);
  expect(await names({ sort: "price_asc", type: "community" })).toEqual(["Open circle", "Paid circle"]);
  // Old links: name sorts as relevance; nothing errors.
  expect(await names({ sort: "name" })).toEqual(await names({}));
  const card = (await search({ sort: "price_desc", currency: "EUR" })).items[0];
  expect(card).toMatchObject({ name: "Deep course", free: false, priceCents: null, currency: null });
  expect((await search({ type: "community", sort: "price_desc" })).items.find((i) => i.name === "Paid circle")).toMatchObject({ priceCents: null, currency: null });
});

it("projects a RON list price through the canonical refresh and rejects an unknown currency", async () => {
  const draft = await createCatalogItem(f.db, "s-owner", a, { kind: "course", slug: "priced-course", title: "Priced course", summary: "Learn", visibility: "listed", lessons: [{ title: "One", body: lesson, published: true }] });
  await setCatalogState(f.db, "s-owner", a, draft.id, { version: draft.version, state: "published" });
  const c = (await q("select version from discover_controls where resource_id=$1", [draft.id])).rows[0];
  await changeListing(f.db, "s-owner", a, "course", draft.id, { version: c?.version ?? 0, optIn: true, category: "prayer", language: "en" }, deps);
  let row = (await q("select is_free, price_cents, price_currency from discover_listings where resource_id=$1", [draft.id])).rows[0];
  expect(row).toEqual({ is_free: true, price_cents: 0, price_currency: null });
  await saveLanding(f.db, "s-owner", a, draft.id, { version: 0, price: { cents: 2500, currency: "RON" } });
  row = (await q("select is_free, price_cents, price_currency from discover_listings where resource_id=$1", [draft.id])).rows[0];
  expect(row).toEqual({ is_free: false, price_cents: 2500, price_currency: "RON" });
  await expect(q("update discover_listings set price_currency=$1 where resource_id=$2", ["ZZZ", draft.id]))
    .rejects.toMatchObject({ code: "23514", constraint: "discover_listing_price" });
  const control = (await q("select version from discover_controls where resource_id=$1", [draft.id])).rows[0];
  await decideReview(f.workerPool, { tenantId: a, type: "course", id: draft.id, version: control.version, reviewer: "s-other" }, { decision: "approve" });
  const priced = await search({ sort: "price_asc", free: "0" });
  expect(priced.items.map(item => item.name)).toEqual(["Short course", "Deep course", "Priced course", "Paid circle"]);
  expect(priced.items[2]).toMatchObject({ name: "Priced course", priceCents: null, currency: null });
  await q("delete from discover_listings where resource_id=$1", [draft.id]);
});

it("saves and unsaves, only for the signed-in person, and shows a save only while the listing is public", async () => {
  await expect(setDiscoverSave(f.db, "s-me", { type: "course", id: ids["Deep course"] }, true, off)).rejects.toMatchObject({ status: 404 });
  await expect(setDiscoverSave(f.db, "s-me", { type: "video", id: ids["Deep course"] }, true, deps)).rejects.toMatchObject({ status: 422 });
  await expect(setDiscoverSave(f.db, "s-me", { type: "course", id: "x" }, true, deps)).rejects.toMatchObject({ status: 422 });
  await expect(setDiscoverSave(f.db, "", { type: "course", id: ids["Deep course"] }, true, deps)).rejects.toMatchObject({ status: 401 });
  expect(await setDiscoverSave(f.db, "s-me", { type: "course", id: ids["Deep course"] }, true, deps)).toEqual({ saved: true });
  expect(await setDiscoverSave(f.db, "s-me", { type: "course", id: ids["Deep course"] }, true, deps)).toEqual({ saved: true });
  await setDiscoverSave(f.db, "s-me", { type: "community", id: ids["Open circle"] }, true, deps);
  await setDiscoverSave(f.db, "s-peer", { type: "product", id: ids["Free guide"] }, true, deps);
  expect((await listDiscoverSaveKeys(f.db, "s-me", deps)).sort()).toEqual([`community:${ids["Open circle"]}`, `course:${ids["Deep course"]}`].sort());
  expect(await names({ saved: "1" }, "s-me")).toEqual(["Deep course", "Open circle"]);
  expect(await names({ saved: "1" }, "s-peer")).toEqual(["Free guide"]);
  expect(await names({ saved: "1", type: "course" }, "s-me")).toEqual(["Deep course"]);
  // Saved needs a signed-in caller.
  await expect(search({ saved: "1" })).rejects.toMatchObject({ status: 401 });
  // A save of a listing that stops being public (unapproved, or its ministry suspended) is not shown, and comes back when it is public again.
  await q("update discover_controls set review_state='suspended' where resource_id=$1", [ids["Deep course"]]);
  expect(await names({ saved: "1" }, "s-me")).toEqual(["Open circle"]);
  await q("update discover_controls set review_state='approved' where resource_id=$1", [ids["Deep course"]]);
  await q("insert into discover_ministry_standing(tenant_id, suspended) values ($1, true)", [b]);
  expect(await names({ saved: "1" }, "s-me")).toEqual(["Deep course"]);
  await q("delete from discover_ministry_standing where tenant_id=$1", [b]);
  // A save of something never listed is harmless and never shown.
  await setDiscoverSave(f.db, "s-me", { type: "product", id: randomUUID() }, true, deps);
  expect(await names({ saved: "1" }, "s-me")).toEqual(["Deep course", "Open circle"]);
  expect(await setDiscoverSave(f.db, "s-me", { type: "course", id: ids["Deep course"] }, false, deps)).toEqual({ saved: false });
  expect(await names({ saved: "1" }, "s-me")).toEqual(["Open circle"]);
});

it("keeps each person's saves to themselves: other people, the listing's ministry and the worker read none", async () => {
  const own = async (user: string) => (await withUser(f.db, user, (tx) => tx.execute<{ user_id: string }>(sql`select user_id from discover_saves`))).rows.map((r) => r.user_id);
  expect(new Set(await own("s-me"))).toEqual(new Set(["s-me"]));
  expect(await own("s-peer")).toEqual(["s-peer"]);
  // Another person cannot delete, insert as or change someone else's save.
  await withUser(f.db, "s-peer", (tx) => tx.execute(sql`delete from discover_saves where user_id = 's-me'`));
  expect((await q("select count(*)::int n from discover_saves where user_id='s-me'")).rows[0].n).toBeGreaterThan(0);
  await expect(withUser(f.db, "s-peer", (tx) => tx.execute(sql`insert into discover_saves(user_id, resource_type, resource_id) values ('s-me', 'course', ${ids["Short course"]})`))).rejects.toThrow();
  await expect(withUser(f.db, "s-me", (tx) => tx.execute(sql`update discover_saves set resource_type = 'product'`))).rejects.toThrow();
  // The ministry whose listing was saved (staff context) sees nothing; without a person nothing is visible.
  expect((await f.db.transaction(async (tx) => { await tx.execute(sql`select set_config('app.tenant_id', ${b}, true)`); return tx.execute(sql`select * from discover_saves`); })).rows).toEqual([]);
  expect((await f.db.transaction((tx) => tx.execute(sql`select * from discover_saves`))).rows).toEqual([]);
  await expect(f.workerPool.query("select * from discover_saves")).rejects.toThrow();
  // The search flag alone does not open them to the app role.
  expect((await f.db.transaction(async (tx) => { await tx.execute(sql`select set_config('app.discover_read', 'on', true)`); return tx.execute(sql`select * from discover_saves`); })).rows).toEqual([]);
});

it("caps the number of saves one person keeps", async () => {
  await q(`insert into discover_saves(user_id, resource_type, resource_id) select 's-peer', 'product', gen_random_uuid() from generate_series(1, ${maxDiscoverSaves})`);
  await expect(setDiscoverSave(f.db, "s-peer", { type: "course", id: ids["Short course"] }, true, deps)).rejects.toMatchObject({ status: 429 });
  expect(await setDiscoverSave(f.db, "s-peer", { type: "product", id: ids["Free guide"] }, false, deps)).toEqual({ saved: false });
});

it("lists the saves in Download my data and removes them with the account", async () => {
  const exported = (await withUser(f.db, "s-me", (tx) => tx.execute<{ v: { outcome: string; data: Record<string, unknown[]> } }>(sql`select public.account_export() as v`))).rows[0].v;
  expect(exported.outcome).toBe("ok");
  expect(exported.data.discoverSaves).toEqual(expect.arrayContaining([expect.objectContaining({ type: "community", id: ids["Open circle"] })]));
  expect(exported.data.discoverSaves.every((row) => !JSON.stringify(row).includes("s-peer"))).toBe(true);
  const deleted = (await withUser(f.db, "s-me", (tx) => tx.execute<{ v: { outcome: string } }>(sql`select public.account_delete('DELETE') as v`))).rows[0].v;
  expect(deleted.outcome).toBe("deleted");
  expect((await q("select count(*)::int n from discover_saves where user_id='s-me'")).rows[0].n).toBe(0);
  expect((await q("select count(*)::int n from discover_saves where user_id='s-peer'")).rows[0].n).toBeGreaterThan(0);
});

it("shows a community's member count only from 5 active members, never pending, banned or left ones, and never for a hidden community", async () => {
  const club = (await createCommunity(f.db, "s-owner", a, { name: "Counted circle", slug: "counted-circle" })).id;
  const slug = `counted-circle-${club.slice(0, 6)}`;
  await q(`insert into discover_listings(resource_type,resource_id,tenant_id,slug,name,host_name,pricing,admission,search_text,is_free,content_hash,audience,price_cents,updated_at)
    values ('community',$1,$2,$3,'Counted circle','Example Host','free','{open}','counted circle',true,$4,'church',0,now())`, [club, a, slug, club]);
  await q("insert into discover_controls(tenant_id,resource_type,resource_id,review_state,reviewed_by,reviewed_hash,current_hash,owner_opt_in) values ($1,'community',$2,'approved','x',$3,$3,true)", [a, club, club]);
  const count = async () => (await search({ q: "counted" })).items.find((i) => i.name === "Counted circle")?.memberCount;
  const active = async () => (await q("select count(*)::int n from community_memberships where community_id=$1 and status='active'", [club])).rows[0].n as number;
  const join = async (status: string, n: number) => {
    for (let i = 0; i < n; i++) {
      const id = `m-${status}-${randomUUID().slice(0, 8)}`;
      await f.db.insert(users).values({ id, name: id, email: `${id}@example.invalid`, emailVerified: true });
      await q("insert into community_memberships(tenant_id,community_id,user_id,status,joined_at) values ($1,$2,$3,$4,now())", [a, club, id, status]);
    }
  };
  // Four active members: no count (the small-group rule), so the row keeps how to join.
  await join("active", 4 - await active());
  expect(await active()).toBe(4);
  expect(await count()).toBeNull();
  // Pending, banned, left and removed members never count.
  await join("pending", 2); await join("banned", 1); await join("left", 1); await join("removed", 1);
  expect(await count()).toBeNull();
  // The fifth active member: 5.
  await join("active", 1);
  expect(await count()).toBe(5);
  // A count only: no member identity in the card.
  const card = (await search({ q: "counted" })).items[0];
  expect(Object.keys(card)).not.toContain("members");
  expect(JSON.stringify(card)).not.toMatch(/m-active-/);
  // Courses and products never carry one.
  expect((await search({ type: "course" })).items.every((i) => i.memberCount === null || i.memberCount === undefined)).toBe(true);
  // Hidden (suspended, or its ministry suspended): the listing and its count are gone.
  await q("update discover_controls set review_state='suspended' where resource_id=$1", [club]);
  expect(await count()).toBeUndefined();
  await q("update discover_controls set review_state='approved' where resource_id=$1", [club]);
  await q("insert into discover_ministry_standing(tenant_id, suspended) values ($1, true)", [a]);
  expect(await count()).toBeUndefined();
  await q("delete from discover_ministry_standing where tenant_id=$1", [a]);
  expect(await count()).toBe(5);
  // The application role cannot call the count helper directly, and the count flag opens no membership rows to it.
  await expect(f.db.transaction((tx) => tx.execute(sql`select public.discover_member_count(${club}::uuid)`))).rejects.toThrow();
  expect((await f.db.transaction(async (tx) => { await tx.execute(sql`select set_config('app.discover_member_count', ${club}, true)`); return tx.execute(sql`select * from community_memberships where community_id = ${club}::uuid`); })).rows).toEqual([]);
  // The flag is restored after a search (the helper resets what it sets).
  const flag = await f.db.transaction(async (tx) => { await tx.execute(sql`select public.discover_search('counted',null,null,null,null,null,'relevance',0,24,false)`); return (await tx.execute<{ v: string }>(sql`select coalesce(current_setting('app.discover_member_count', true), '') v`)).rows[0].v; });
  expect(flag).toBe("");
});
