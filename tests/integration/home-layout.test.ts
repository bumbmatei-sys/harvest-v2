import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { sql } from "drizzle-orm";
import { ZodError } from "zod";
import { testDatabase } from "../database";
import { noNetwork, seedPeople } from "./social-layer-fixture";
import { getHomeLayout, resetHomeLayout, saveHomeFavorites, saveHomeLayout } from "../../src/server/home-layout";
import { defaultHomeLayout, homeBlockIds } from "../../src/lib/home-layout";
import { AccessError } from "../../src/server/permissions";
import { withUser } from "../../src/server/tenancy";

vi.mock("server-only", () => ({}));
let f: Awaited<ReturnType<typeof testDatabase>>, people: Awaited<ReturnType<typeof seedPeople>>, spy: ReturnType<typeof noNetwork>;

beforeAll(async () => {
  spy = noNetwork();
  f = await testDatabase();
  people = await seedPeople(f, "hl", "example.invalid");
}, 90_000);
afterAll(async () => { try { expect(spy).not.toHaveBeenCalled(); } finally { spy?.mockRestore(); await f?.close(); } });

const layout = { order: ["recent", "focus", "notifications", "figures", "quick", "communities"], hidden: ["figures"], quick: ["event", "task"] };
const asApp = <T,>(user: string, tenant: string, run: (tx: Parameters<Parameters<typeof f.db.transaction>[0]>[0]) => Promise<T>) => f.db.transaction(async (tx) => {
  await tx.execute(sql`select set_config('app.user_id', ${user}, true), set_config('app.tenant_id', ${tenant}, true)`);
  return run(tx);
});

describe("Edit Home layouts (M19)", () => {
  it("starts at the default, saves, replaces and resets the person's own layout", async () => {
    expect(await getHomeLayout(f.db, people.member, people.tenant)).toEqual(defaultHomeLayout);
    expect(await saveHomeLayout(f.db, people.member, people.tenant, layout)).toEqual({ ...layout, favorites: null, collapsedGroups: [], groupOrder: null, hiddenGroups: [], appOrder: null });
    const next = { ...layout, hidden: [], quick: ["course"] };
    const saved = { ...next, favorites: null, collapsedGroups: [], groupOrder: null, hiddenGroups: [], appOrder: null };
    expect(await saveHomeLayout(f.db, people.member, people.tenant, next)).toEqual(saved);
    expect(await getHomeLayout(f.db, people.member, people.tenant)).toEqual(saved);
    expect(await resetHomeLayout(f.db, people.member, people.tenant)).toEqual(defaultHomeLayout);
    expect(await getHomeLayout(f.db, people.member, people.tenant)).toEqual(defaultHomeLayout);
  });

  it("saves the drawer's own order on the person's row, and nobody else's changes", async () => {
    await saveHomeFavorites(f.db, people.member, people.tenant, { appOrder: ["files", "workspace"] });
    expect((await getHomeLayout(f.db, people.member, people.tenant)).appOrder).toEqual(["files", "workspace"]);
    expect((await getHomeLayout(f.db, people.owner, people.tenant)).appOrder).toBeNull();
    await expect(saveHomeFavorites(f.db, people.member, people.tenant, { appOrder: ["website"] })).rejects.toBeInstanceOf(ZodError);
    await expect(saveHomeFavorites(f.db, people.member, people.tenant, { appOrder: ["files", "files"] })).rejects.toBeInstanceOf(ZodError);
    expect((await resetHomeLayout(f.db, people.member, people.tenant)).appOrder).toBeNull();
  });

  it("saves the order and the hidden groups on the person's own row, leaving the rest alone", async () => {
    await saveHomeFavorites(f.db, people.member, people.tenant, { favorites: ["people"] });
    await saveHomeFavorites(f.db, people.member, people.tenant, { groupOrder: ["pinned", "favorites", "myWork", "activeProjects", "recent"], hiddenGroups: ["recent"] });
    expect(await getHomeLayout(f.db, people.member, people.tenant)).toMatchObject({ favorites: ["people"], groupOrder: ["pinned", "favorites", "myWork", "activeProjects", "recent"], hiddenGroups: ["recent"] });
    await expect(saveHomeFavorites(f.db, people.member, people.tenant, { hiddenGroups: ["charts"] })).rejects.toBeInstanceOf(ZodError);
    await expect(saveHomeFavorites(f.db, people.member, people.tenant, {})).rejects.toBeInstanceOf(ZodError);
    await resetHomeLayout(f.db, people.member, people.tenant);
  });

  it("keeps favorites and collapsed groups apart from the block layout: a save without them leaves them as they are, and bad ids are refused", async () => {
    await saveHomeLayout(f.db, people.member, people.tenant, { ...layout, favorites: ["people", "finance"], collapsedGroups: ["recent"] });
    const kept = await saveHomeLayout(f.db, people.member, people.tenant, { ...layout, quick: ["task"] });
    expect(kept).toMatchObject({ quick: ["task"], favorites: ["people", "finance"], collapsedGroups: ["recent"] });
    for (const bad of [{ favorites: ["bible"] }, { favorites: ["people", "people"] }, { collapsedGroups: ["notAGroup"] }])
      await expect(saveHomeLayout(f.db, people.member, people.tenant, { ...layout, ...bad })).rejects.toBeInstanceOf(ZodError);
    await saveHomeLayout(f.db, people.member, people.tenant, layout);
    await expect(asApp(people.member, people.tenant, (tx) => tx.execute(sql`update public.home_layouts set favorites = ARRAY['bible']`))).rejects.toBeTruthy();
    await resetHomeLayout(f.db, people.member, people.tenant);
  });

  it("pins apps without a saved layout (the row starts at the defaults), keeps the block layout when one exists, and refuses unknown apps", async () => {
    await resetHomeLayout(f.db, people.member, people.tenant);
    expect(await saveHomeFavorites(f.db, people.member, people.tenant, { favorites: ["tasks", "docs"] })).toMatchObject({ favorites: ["tasks", "docs"], hidden: [], collapsedGroups: [] });
    await saveHomeLayout(f.db, people.member, people.tenant, { ...layout, quick: ["task"] });
    expect(await saveHomeFavorites(f.db, people.member, people.tenant, { favorites: [] })).toMatchObject({ favorites: [], hidden: ["figures"], quick: ["task"] });
    for (const bad of [{ favorites: ["bible"] }, { favorites: ["tasks", "tasks"] }, { favorites: [], hidden: [] }, null])
      await expect(saveHomeFavorites(f.db, people.member, people.tenant, bad)).rejects.toBeInstanceOf(ZodError);
    await expect(saveHomeFavorites(f.db, people.outsider, people.tenant, { favorites: [] })).rejects.toBeInstanceOf(AccessError);
    await resetHomeLayout(f.db, people.member, people.tenant);
  });

  it("lets every member role keep their own layout, and keeps it apart per person and per ministry", async () => {
    for (const actor of [people.owner, people.admin, people.member, people.viewer]) await saveHomeLayout(f.db, actor, people.tenant, { ...layout, quick: ["task"] });
    await saveHomeLayout(f.db, people.member, people.tenant, layout);
    expect((await getHomeLayout(f.db, people.viewer, people.tenant)).quick).toEqual(["task"]);
    expect(await getHomeLayout(f.db, people.outsider, people.other)).toEqual(defaultHomeLayout);
    await resetHomeLayout(f.db, people.viewer, people.tenant);
    expect((await getHomeLayout(f.db, people.member, people.tenant)).quick).toEqual(["event", "task"]);
  });

  it("refuses a ministry the person is not in, and a malformed layout", async () => {
    for (const run of [getHomeLayout(f.db, people.outsider, people.tenant), saveHomeLayout(f.db, people.outsider, people.tenant, layout), resetHomeLayout(f.db, people.outsider, people.tenant)]) {
      const error = await run.then(() => null, (e: unknown) => e);
      expect(error).toBeInstanceOf(AccessError);
      expect((error as AccessError).status).toBe(403);
    }
    for (const body of [{ ...layout, order: homeBlockIds.slice(1) }, { ...layout, quick: ["donation"] }, { ...layout, userId: people.owner }, null])
      await expect(saveHomeLayout(f.db, people.member, people.tenant, body)).rejects.toBeInstanceOf(ZodError);
  });

  it("row security: the app role sees and writes only its own row in the ministry of the transaction", async () => {
    await saveHomeLayout(f.db, people.owner, people.tenant, layout);
    const seen = await asApp(people.admin, people.tenant, async (tx) => (await tx.execute(sql`select user_id from public.home_layouts order by user_id`)).rows);
    expect(seen).toEqual([{ user_id: people.admin }]);
    expect(await asApp(people.admin, people.other, async (tx) => (await tx.execute(sql`select count(*)::int n from public.home_layouts`)).rows[0])).toEqual({ n: 0 });
    await expect(asApp(people.admin, people.tenant, (tx) => tx.execute(sql`insert into public.home_layouts (tenant_id, user_id, block_order, hidden_blocks, quick_actions)
      values (${people.tenant}::uuid, ${people.member}, ${`{${homeBlockIds.join(",")}}`}::text[], '{}', '{task}')`))).rejects.toMatchObject({ cause: { code: "42501" } });
    const changed = await asApp(people.admin, people.tenant, async (tx) => (await tx.execute(sql`update public.home_layouts set quick_actions='{course}' where user_id=${people.owner} returning user_id`)).rows);
    expect(changed).toEqual([]);
    const removed = await asApp(people.admin, people.tenant, async (tx) => (await tx.execute(sql`delete from public.home_layouts where user_id=${people.owner} returning user_id`)).rows);
    expect(removed).toEqual([]);
    expect((await getHomeLayout(f.db, people.owner, people.tenant)).quick).toEqual(["event", "task"]);
  });

  it("checks the lists in the database too", async () => {
    const insert = (order: string, hidden: string, quick: string) => f.admin.query("insert into home_layouts (tenant_id, user_id, block_order, hidden_blocks, quick_actions) values ($1,$2,$3::text[],$4::text[],$5::text[])",
      [people.tenant, people.outsider, order, hidden, quick]);
    const full = `{${homeBlockIds.join(",")}}`;
    for (const [order, hidden, quick] of [["{communities}", "{}", "{}"], [full, "{kpis}", "{}"], [full, "{}", "{donation}"], [full, "{}", "{task,task,task,task,task,task,task,task,task}"]])
      await expect(insert(order, hidden, quick), `${order} ${hidden} ${quick}`).rejects.toMatchObject({ code: "23514" });
  });

  it("puts the person's own layouts in Download my data, and goes with the membership", async () => {
    await saveHomeLayout(f.db, people.outsider, people.other, { ...layout, quick: ["community"] });
    const exportOf = async (actor: string) => (await withUser(f.db, actor, (tx) => tx.execute<{ v: { data: Record<string, Record<string, unknown>[]> } }>(sql`select public.account_export() as v`))).rows[0].v;
    expect((await exportOf(people.member)).data.homeLayouts).toEqual([expect.objectContaining({ ministryId: people.tenant, blockOrder: layout.order, hiddenBlocks: layout.hidden, quickActions: layout.quick })]);
    expect((await exportOf(people.outsider)).data.homeLayouts).toEqual([expect.objectContaining({ ministryId: people.other, quickActions: ["community"] })]);
    await f.admin.query("delete from workspace_members where tenant_id=$1 and user_id=$2", [people.tenant, people.member]);
    expect((await f.admin.query("select count(*)::int n from home_layouts where user_id=$1", [people.member])).rows).toEqual([{ n: 0 }]);
  });
});
