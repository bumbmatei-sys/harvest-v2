import { describe, expect, it } from "vitest";
import { listedModuleKeys, moduleKeys, toolsStep, toolsToEdit } from "../../src/lib/campaign-wizard";

describe("the tools a project's Tools sheet saves", () => {
  it("starts a project without a list from what people are offered, never the unlisted AI key", () => {
    expect(toolsToEdit(null)).toEqual([...listedModuleKeys]);
    expect(toolsToEdit(null)).not.toContain("ai_copilot");
    expect(moduleKeys).toContain("ai_copilot");
    expect(toolsStep.safeParse({ modules: toolsToEdit(null) }).success).toBe(true);
  });
  it("keeps a project's own list as it is, so an old record is not rewritten", () => {
    expect(toolsToEdit(["tasks_boards", "ai_copilot"])).toEqual(["tasks_boards", "ai_copilot"]);
  });
});
