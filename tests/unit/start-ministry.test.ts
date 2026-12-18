import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { audiences } from "@/lib/audience";
import type { NavFeature } from "@/lib/navigation";
import { startGoals, startMinistryPath } from "@/lib/start-ministry";
import { goalPathsByType } from "@/lib/start-ministry-paths";

// The module switches that put every goal's page on: communities, the catalogue and fundraising.
const allOn: NavFeature[] = ["communities", "catalog", "fundraising"];

describe("startMinistryPath", () => {
  it("opens the page for each goal and Home when skipped", () => {
    const paths = goalPathsByType(allOn).none;
    expect(startGoals.map((goal) => startMinistryPath("t1", goal, paths))).toEqual(["/workspaces/t1/crm/people", "/workspaces/t1/communities", "/workspaces/t1/courses", "/workspaces/t1/giving/fundraising", "/workspaces/t1/campaigns"]);
    expect(startMinistryPath("t1", null, paths)).toBe("/workspaces/t1/home");
  });
  it("points every goal at a real page route, for every ministry type", () => {
    for (const [type, paths] of Object.entries(goalPathsByType(allOn))) for (const goal of startGoals) {
      const route = startMinistryPath("[tenantId]", goal, paths).slice(1);
      expect(existsSync(join(process.cwd(), "src/app", route, "page.tsx")), `${type} ${goal}: ${route}`).toBe(true);
    }
    expect(Object.keys(goalPathsByType(allOn)).sort()).toEqual(["none", ...audiences].sort());
  });
  it("falls back to Home when the goal's page is switched off", () => {
    // Fundraising off (its production state): the giving goal opens Home, the other goals are unaffected.
    const paths = goalPathsByType(allOn.filter((feature) => feature !== "fundraising")).none;
    expect(paths.giving).toBeNull();
    expect(startMinistryPath("t1", "giving", paths)).toBe("/workspaces/t1/home");
    expect(startMinistryPath("t1", "people", paths)).toBe("/workspaces/t1/crm/people");
    // Communities and the catalogue off: those goals open Home too.
    const bare = goalPathsByType([]).none;
    expect(startMinistryPath("t1", "community", bare)).toBe("/workspaces/t1/home");
    expect(startMinistryPath("t1", "courses", bare)).toBe("/workspaces/t1/home");
  });
});
