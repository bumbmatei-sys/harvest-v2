import { describe, expect, it } from "vitest";
import { homeGroupIds, maxHomeFavorites, ministryHomeAppIds, resolveHomeFavorites } from "../../src/lib/home-apps";
import { defaultPersonalFavorites, personalHomeApps } from "../../src/lib/personal-home-apps";
import { navEntries } from "../../src/lib/navigation";

const all = [...ministryHomeAppIds];
describe("ministry Home favorites", () => {
  it("every Home app is a live navigation entry", () => {
    for (const id of ministryHomeAppIds) expect(navEntries.some((entry) => entry.id === id), id).toBe(true);
  });
  it("follows the ministry type before the person chooses", () => {
    expect(resolveHomeFavorites(all, null, "church")).toEqual(["people", "events", "tasks", "fundraising"]);
    expect(resolveHomeFavorites(all, null, "evangelist_missionary")).toEqual(["people", "planner", "newsletterCampaigns", "tasks"]);
    expect(resolveHomeFavorites(all, null, null)).toEqual(["people", "tasks", "ledger", "planner"]);
  });
  it("leaves out an app the member cannot open and tops nothing up when they chose", () => {
    expect(resolveHomeFavorites(["people", "tasks"], null, "church")).toEqual(["people", "tasks"]);
    expect(resolveHomeFavorites(["tasks"], ["people", "tasks", "ledger"], "church")).toEqual(["tasks"]);
    expect(resolveHomeFavorites(all, [], "church")).toEqual([]);
  });
  it("falls back to the first apps when none of the type's defaults is available", () => {
    expect(resolveHomeFavorites(["files", "documents", "calendar", "crmReports", "courses"], null, "church")).toEqual(["files", "documents", "calendar", "crmReports"]);
  });
  it("keeps a saved choice unique and within the limit", () => {
    const saved = ["people", "people", ...all];
    const chosen = resolveHomeFavorites(all, saved, "church");
    expect(new Set(chosen).size).toBe(chosen.length);
    expect(chosen.length).toBeLessThanOrEqual(maxHomeFavorites);
  });
});
describe("personal Home", () => {
  it("defaults are real apps and groups are unique", () => {
    for (const id of defaultPersonalFavorites) expect(personalHomeApps.some((app) => app.id === id), id).toBe(true);
    expect(new Set(homeGroupIds).size).toBe(homeGroupIds.length);
  });
});
