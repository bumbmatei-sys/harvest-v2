import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { personalAppIds, personalGroupIds, personalTools, personalDock, defaultPersonalFavorites } from "@/lib/phone-apps";
vi.mock("server-only", () => ({}));
import { personalHomeInput } from "../../src/server/personal-home";

describe("personal app Home preferences (0263)", () => {
  it("keeps the app and group ids the database checks equal to the lists", () => {
    const sql = readFileSync("drizzle/0263_phone_favorites.sql", "utf8");
    expect(sql).toContain(`ARRAY[${personalAppIds.map((id) => `'${id}'`).join(",")}]::text[]`);
    expect(sql).toContain(`ARRAY[${personalGroupIds.map((id) => `'${id}'`).join(",")}]::text[]`);
  });
  it("lists the personal grid's tools in the same order as the ids, and defaults only to tools that have a screen", () => {
    expect(personalTools.map((tool) => tool.id)).toEqual([...personalAppIds]);
    for (const id of defaultPersonalFavorites) expect(personalTools.find((tool) => tool.id === id)?.href).not.toBeNull();
    expect(personalDock.map((app) => app.id)).toEqual(["home", "discover", "connect"]);
  });
  it("accepts known distinct apps and groups, either one alone, and refuses anything else", () => {
    expect(personalHomeInput.parse({ favorites: ["bible", "notes"] })).toEqual({ favorites: ["bible", "notes"] });
    expect(personalHomeInput.parse({ collapsedGroups: ["favorites"] })).toEqual({ collapsedGroups: ["favorites"] });
    for (const bad of [{ favorites: ["tasks"] }, { favorites: ["bible", "bible"] }, { collapsedGroups: ["recent"] }, { favorites: [], userId: "x" }, null])
      expect(personalHomeInput.safeParse(bad).success).toBe(false);
  });
});
