import { describe, expect, it } from "vitest";
import { resolveUnifiedPhoneNavigation } from "../../src/lib/unified-navigation";
import { resolveCompactPhone } from "../../src/lib/compact-phone-navigation";
import { phoneAppPresentation, appsFromGroups, defaultFavorites, ministryAppIds, ministryToolIds } from "../../src/lib/phone-apps";
import type { NavFeature } from "../../src/lib/navigation";

const features: NavFeature[] = ["communities", "catalog", "events", "social", "office", "newsletter", "newsletterAutomations", "docs", "linkInBio", "blog", "discover", "giving", "fundraising", "churchReferrals"];
const ministry = (role: string, enabled: NavFeature[] = features) => resolveCompactPhone({ mode: "ministry", nav: resolveUnifiedPhoneNavigation({ tenantId: "demo", role, features: enabled, pathname: "/workspaces/demo/home" }) });

describe("phone dock apps from the compact model", () => {
  it("draws the dock as Home, Inbox, People and the grid from the model's groups, with every pinnable id a real group", () => {
    const model = ministry("owner");
    expect(appsFromGroups(model.fixed, ministryAppIds).map((app) => app.id)).toEqual(["home", "inbox", "people"]);
    const tools = appsFromGroups(model.tools, ministryAppIds);
    for (const id of ministryToolIds) expect(tools.map((app) => app.id), id).toContain(id);
    expect(tools.every((app) => app.href !== null)).toBe(true);
    expect(tools.find((app) => app.id === "more")).toBeUndefined();
  });
  it("shows a viewer only the apps a viewer can open, never a dead link", () => {
    const ids = appsFromGroups(ministry("viewer").tools, ministryAppIds).map((app) => app.id);
    expect(ids).not.toContain("finance");
    expect(ids).not.toContain("newsletter");
  });
  it("orders the default favorites by ministry type and only from ids that can be pinned", () => {
    for (const audience of ["church", "ministry_nonprofit", "evangelist_missionary", "creator", null]) {
      const ids = defaultFavorites(audience);
      expect(ids.length).toBe(4);
      for (const id of ids) expect(ministryAppIds).toContain(id);
    }
    expect(defaultFavorites("church")).not.toEqual(defaultFavorites("creator"));
  });
});

describe("the one app-colour map", () => {
  it("gives the first apps Search suggests (People, Inbox, Projects, Tasks, Calendar, Finance, Giving, Social) eight different hues", () => {
    const tones = ["people", "inbox", "projects", "tasks", "calendar", "finance", "giving", "social"].map((id) => phoneAppPresentation(id).tone);
    expect(new Set(tones).size).toBe(8);
  });
  it("never colours two neighbouring grid apps alike", () => {
    const tones = ministryAppIds.map((id) => phoneAppPresentation(id).tone);
    tones.slice(1).forEach((tone, index) => expect(tone, `${ministryAppIds[index]} and ${ministryAppIds[index + 1]}`).not.toBe(tones[index]));
  });
});
