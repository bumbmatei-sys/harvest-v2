import { describe, expect, it } from "vitest";
import { settingsChain, settingsStep } from "@/lib/settings-history";

describe("the Settings pop-up's history entries", () => {
  it("puts the list under a section on a phone only", () => {
    expect(settingsChain("account/email", true, "home")).toEqual(["home", "account", "account/email"]);
    expect(settingsChain("account", false, "home")).toEqual(["account"]);
    expect(settingsChain("home", true, "home")).toEqual(["home"]);
  });
  it("pushes what opens deeper, replaces a sibling, and goes back over its own entries", () => {
    expect(settingsStep([], "ministry", true, "home")).toEqual({ kind: "push", keys: ["home", "ministry"] });
    expect(settingsStep(["home"], "account", true, "home")).toEqual({ kind: "push", keys: ["account"] });
    expect(settingsStep(["profile"], "account", false, "home")).toEqual({ kind: "replace", key: "account" });
    expect(settingsStep(["home", "account"], "home", true, "home")).toEqual({ kind: "back", count: 1, rest: ["home"] });
    expect(settingsStep(["home", "account"], null, true, "home")).toEqual({ kind: "back", count: 2, rest: [] });
    expect(settingsStep([], null, true, "home")).toEqual({ kind: "replace", key: null });
  });
});
