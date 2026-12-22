import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { personalAppIds, personalGroupIds, personalExtraApps } from "@/lib/phone-apps";
vi.mock("server-only", () => ({}));
import { personalHomeInput } from "../../src/server/personal-home";

describe("personal app Home preferences (0263)", () => {
  it("keeps the app and group ids the database checks equal to the lists", () => {
    const sql = readFileSync("drizzle/0263_phone_favorites.sql", "utf8");
    expect(sql).toContain(`ARRAY[${personalAppIds.map((id) => `'${id}'`).join(",")}]::text[]`);
    expect(sql).toContain(`ARRAY[${personalGroupIds.map((id) => `'${id}'`).join(",")}]::text[]`);
  });
  it("only extras with a real route can be pinned, and the tools without a screen are disabled, never invented", () => {
    const open = { connect: true, churches: true, saved: true, communities: true, tools: true };
    for (const app of personalExtraApps("/", open)) {
      expect(personalAppIds).toContain(app.id as never);
      if (app.href === null) expect(app.pinnable).toBe(false);
      else expect(app.href.startsWith("/account/")).toBe(true);
    }
    expect(personalExtraApps("/account/saved", open).find((app) => app.id === "saved")?.active).toBe(true);
    // A closed gate leaves its screen out (Saved needs Discover open).
    expect(personalExtraApps("/account/saved").find((app) => app.id === "saved")).toBeUndefined();
  });
  it("accepts known distinct apps and groups, either one alone, and refuses anything else", () => {
    expect(personalHomeInput.parse({ favorites: ["bible", "notes"] })).toEqual({ favorites: ["bible", "notes"] });
    expect(personalHomeInput.parse({ collapsedGroups: ["favorites"] })).toEqual({ collapsedGroups: ["favorites"] });
    for (const bad of [{ favorites: ["tasks"] }, { favorites: ["bible", "bible"] }, { collapsedGroups: ["recent"] }, { favorites: [], userId: "x" }, null])
      expect(personalHomeInput.safeParse(bad).success).toBe(false);
  });
});
