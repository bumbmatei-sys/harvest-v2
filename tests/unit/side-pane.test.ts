import { describe, expect, it } from "vitest";
import { formatSidePane, parseSidePane, sameSidePane, sidePaneViews, withSidePane } from "../../src/lib/side-pane";
import { assistantPanelEnabled } from "../../src/server/assistant-panel";

const id = "0b8f2f3e-6a51-4c1d-9b7e-2f1c3a4d5e6f";
const off = { assistant: false }, on = { assistant: true };

describe("side pane registry and address (S5)", () => {
  it("reads every registered record view with a valid id", () => {
    expect(parseSidePane(`person.${id}`, off)).toEqual({ view: "person", id });
    expect(parseSidePane(`campaign.${id.toUpperCase()}`, off)).toEqual({ view: "campaign", id });
  });
  it("fails closed on unknown views, missing or malformed ids and extra parts", () => {
    for (const value of [null, undefined, "", "person", "person.", "person.123", `person.${id}.x`, `contact.${id}`, `__proto__.${id}`, "constructor", `toString.${id}`, `campaign.${id}x`, `${"a".repeat(81)}`, `assistant.${id}`])
      expect(parseSidePane(value, on), String(value)).toBeNull();
  });
  it("keeps the assistant closed unless its switch is on", () => {
    expect(parseSidePane("assistant", off)).toBeNull();
    expect(parseSidePane("assistant", on)).toEqual({ view: "assistant" });
    expect(Object.entries(sidePaneViews).filter(([, spec]) => "switch" in spec).map(([view]) => view)).toEqual(["assistant"]);
  });
  it("round-trips through the address and keeps the rest of it", () => {
    expect(formatSidePane({ view: "person", id })).toBe(`person.${id}`);
    const href = withSidePane("/workspaces/t/crm/people?view=v1&page=2#top", { view: "person", id });
    expect(href).toBe(`/workspaces/t/crm/people?view=v1&page=2&pane=person.${id}#top`);
    expect(parseSidePane(new URL(href, "http://x.invalid").searchParams.get("pane"), off)).toEqual({ view: "person", id });
    expect(withSidePane(href, { view: "campaign", id })).toBe(`/workspaces/t/crm/people?view=v1&page=2&pane=campaign.${id}#top`);
    expect(withSidePane(href, null)).toBe("/workspaces/t/crm/people?view=v1&page=2#top");
    expect(withSidePane("/workspaces/t/home?pane=assistant", null)).toBe("/workspaces/t/home");
  });
  it("compares targets by view and id", () => {
    expect(sameSidePane({ view: "person", id }, { view: "person", id })).toBe(true);
    expect(sameSidePane({ view: "person", id }, { view: "campaign", id })).toBe(false);
    expect(sameSidePane(null, null)).toBe(true);
    expect(sameSidePane(null, { view: "assistant" })).toBe(false);
  });
});

describe("assistant panel switch (S6)", () => {
  it("is off by default everywhere", () => {
    for (const NODE_ENV of ["development", "test", "production"]) expect(assistantPanelEnabled(undefined, { NODE_ENV })).toBe(false);
  });
  it("turns on for the preview cookie only outside production", () => {
    expect(assistantPanelEnabled("on", { NODE_ENV: "development" })).toBe(true);
    expect(assistantPanelEnabled("on", { NODE_ENV: "test" })).toBe(true);
    expect(assistantPanelEnabled("on", { NODE_ENV: "production" })).toBe(false);
    expect(assistantPanelEnabled("yes", { NODE_ENV: "test" })).toBe(false);
  });
  it("follows the environment override in both directions", () => {
    expect(assistantPanelEnabled(undefined, { NODE_ENV: "production", HARVEST_ASSISTANT_PANEL: "enabled" })).toBe(true);
    expect(assistantPanelEnabled("on", { NODE_ENV: "test", HARVEST_ASSISTANT_PANEL: "disabled" })).toBe(false);
    expect(assistantPanelEnabled("on", { NODE_ENV: "production", HARVEST_ASSISTANT_PANEL: "1" })).toBe(false);
  });
});
