import { describe, expect, it } from "vitest";
import { startGoals, startMinistryPath } from "@/lib/start-ministry";

describe("startMinistryPath", () => {
  it("opens the page for each goal and Home when skipped", () => {
    expect(startGoals.map((goal) => startMinistryPath("t1", goal))).toEqual(["/workspaces/t1/crm/people", "/workspaces/t1/communities", "/workspaces/t1/courses", "/workspaces/t1/giving", "/workspaces/t1/campaigns"]);
    expect(startMinistryPath("t1", null)).toBe("/workspaces/t1/home");
  });
});
