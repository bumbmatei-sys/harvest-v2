import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { startGoals, startMinistryPath } from "@/lib/start-ministry";
import { goalPaths } from "@/lib/start-ministry-paths";

describe("startMinistryPath", () => {
  it("opens the page for each goal and Home when skipped", () => {
    expect(startGoals.map((goal) => startMinistryPath("t1", goal, goalPaths()))).toEqual(["/workspaces/t1/crm/people", "/workspaces/t1/communities", "/workspaces/t1/courses", "/workspaces/t1/giving/fundraising", "/workspaces/t1/campaigns"]);
    expect(startMinistryPath("t1", null, goalPaths())).toBe("/workspaces/t1/home");
  });
  it("points every goal at a real page route", () => {
    for (const goal of startGoals) {
      const route = startMinistryPath("[tenantId]", goal, goalPaths()).slice(1);
      expect(existsSync(join(process.cwd(), "src/app", route, "page.tsx")), `${goal}: ${route}`).toBe(true);
    }
  });
});
