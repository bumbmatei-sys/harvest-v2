import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { phoneCreateKinds } from "@/lib/navigation";
import { drawerTileIds, ministryAppIds } from "@/lib/phone-apps";
import { homeGroupOrder, homeGroupIds, maxFavorites, arrangeHomeBlocks, defaultHomeLayout, defaultBlockOrder, homeBlockIds, homeBlockOrder, homeLayoutInput, maxQuickActions, moveItem, quickActionIds, resolveQuickActions } from "@/lib/home-layout";

describe("Edit Home layout (M19)", () => {
  it("lists every + menu create kind as a quick action, in the same order, and the database checks the same lists", () => {
    expect([...quickActionIds]).toEqual(phoneCreateKinds.map((kind) => kind.id));
    const sql = readFileSync("drizzle/0236_home_layouts.sql", "utf8");
    expect(sql).toContain(`ARRAY[${quickActionIds.map((id) => `'${id}'`).join(",")}]::text[]`);
    expect(sql).toContain(`ARRAY[${homeBlockIds.map((id) => `'${id}'`).join(",")}]::text[]`);
  });

  it("keeps the app ids and Home group ids the database checks (0263) equal to the lists", () => {
    const sql = readFileSync("drizzle/0263_phone_favorites.sql", "utf8");
    expect(sql).toContain(`ARRAY[${ministryAppIds.map((id) => `'${id}'`).join(",")}]::text[]`);
    expect(sql).toContain(`ARRAY[${homeGroupIds.map((id) => `'${id}'`).join(",")}]::text[]`);
    expect(maxFavorites).toBe(17);
  });

  it("keeps the drawer's tile ids the database checks (0450) equal to the registry", () => {
    expect(readFileSync("drizzle/0450_drawer_order.sql", "utf8")).toContain(`ARRAY[${drawerTileIds.map((id) => `'${id}'`).join(",")}]::text[]`);
  });

  it("keeps the group ids of the order and hidden checks (0318) equal to the list, and puts a group missing from a saved order back in its default place", () => {
    const sql = readFileSync("drizzle/0318_home_groups_pins.sql", "utf8");
    expect(sql.split(`ARRAY[${homeGroupIds.map((id) => `'${id}'`).join(",")}]::text[]`)).toHaveLength(3);
    expect(homeGroupOrder(null)).toEqual([...homeGroupIds]);
    expect(homeGroupOrder(["pinned", "favorites", "myWork", "recent"])).toEqual(["pinned", "favorites", "myWork", "activeProjects", "recent"]);
    expect(homeGroupOrder(["recent", "gone", "recent"])).toEqual(["favorites", "myWork", "activeProjects", "recent", "pinned"]);
    expect(homeGroupOrder(["pinned"])).toEqual(["favorites", "myWork", "activeProjects", "recent", "pinned"]);
  });

  it("accepts only a full block order, known hidden blocks and at most eight distinct actions", () => {
    const ok = { order: [...homeBlockIds].reverse(), hidden: ["figures"], quick: ["task", "event"] };
    expect(homeLayoutInput.parse(ok)).toEqual(ok);
    for (const bad of [
      { ...ok, order: homeBlockIds.slice(1) },
      { ...ok, order: [...homeBlockIds.slice(1), "quick"] },
      { ...ok, hidden: ["figures", "figures"] },
      { ...ok, hidden: ["kpis"] },
      { ...ok, quick: quickActionIds.slice(0, maxQuickActions + 1) },
      { ...ok, quick: ["task", "task"] },
      { ...ok, quick: ["donation"] },
      { ...ok, userId: "someone-else" },
    ]) expect(homeLayoutInput.safeParse(bad).success).toBe(false);
  });

  it("orders blocks by the saved order and keeps blocks it does not know at the end", () => {
    expect(homeBlockOrder(defaultHomeLayout)).toEqual([...defaultBlockOrder]);
    expect(homeBlockOrder({ ...defaultHomeLayout, order: ["recent", "focus"] })).toEqual(["recent", "focus", "notifications", "figures", "communities", "quick"]);
    const blocks = ["communities", "quick", "figures", "empty", "kpis", "recent"].map((id) => ({ id }));
    expect(arrangeHomeBlocks(blocks, { ...defaultHomeLayout, order: ["recent", "figures", "quick", "communities", "notifications", "focus"] }).map((block) => block.id))
      .toEqual(["recent", "figures", "quick", "communities", "empty", "kpis"]);
  });

  it("shows the saved tiles the person can still use, else the defaults topped up to four", () => {
    const all = [...quickActionIds];
    expect(resolveQuickActions(all, defaultHomeLayout)).toEqual(["task", "event", "person", "socialPost"]);
    expect(resolveQuickActions(["document", "task", "upload", "course", "community"], defaultHomeLayout)).toEqual(["task", "document", "upload", "course"]);
    expect(resolveQuickActions(all, { ...defaultHomeLayout, quick: ["course", "task"] })).toEqual(["course", "task"]);
    expect(resolveQuickActions(["task", "event"], { ...defaultHomeLayout, quick: ["course", "task"] })).toEqual(["task"]);
    expect(resolveQuickActions(["task", "event"], { ...defaultHomeLayout, quick: ["course"] })).toEqual(["task", "event"]);
    expect(resolveQuickActions([], defaultHomeLayout)).toEqual([]);
  });

  it("moves one entry and stops at either end", () => {
    expect(moveItem(["a", "b", "c"], 1, -1)).toEqual(["b", "a", "c"]);
    expect(moveItem(["a", "b", "c"], 1, 1)).toEqual(["a", "c", "b"]);
    expect(moveItem(["a", "b", "c"], 0, -1)).toEqual(["a", "b", "c"]);
    expect(moveItem(["a", "b", "c"], 2, 1)).toEqual(["a", "b", "c"]);
  });
});
