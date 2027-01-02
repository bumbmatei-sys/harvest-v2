import { describe, expect, it } from "vitest";
import { resolveCompactPhone } from "../../src/lib/compact-phone-navigation";
import { resolveUnifiedPhoneNavigation } from "../../src/lib/unified-navigation";
import { accessAreas, type AccessArea, type AccessLevel } from "../../src/lib/access-areas";
import type { NavFeature } from "../../src/lib/navigation";
import { appsFromGroups, drawerTiles, ministryAppIds } from "../../src/lib/phone-apps";

const features: NavFeature[] = ["communities", "catalog", "events", "social", "office", "newsletter", "newsletterAutomations", "docs", "linkInBio", "blog", "discover", "giving", "fundraising", "churchReferrals"];
const apps = (role: string) => {
  const model = resolveCompactPhone({ mode: "ministry", nav: resolveUnifiedPhoneNavigation({ tenantId: "demo", role, features, pathname: "/workspaces/demo/home" }) });
  return [...model.fixed, ...model.tools].map((group) => group.id);
};
// The app each area must put in the phone menu, at the lowest level that has a screen. Settings is under the profile picture, and Connect's screens are pages of People.
const gives: Record<AccessArea, [AccessLevel, string] | null> = {
  crm: ["view", "people"], giving: ["manage", "giving"], campaigns: ["view", "projects"], communities: ["view", "communities"], catalog: ["view", "courses"],
  social: ["manage", "social"], newsletter: ["manage", "newsletter"], website: ["manage", "website"], office: ["view", "docs"], connect: ["manage", "people"],
  settings: null, volunteers: ["manage", "people"], tasks: ["view", "tasks"],
};

describe("a collaborator's phone menu", () => {
  it.each(accessAreas.filter((area) => gives[area]))("offers what the %s area opens", (area) => {
    const [level, app] = gives[area]!;
    expect(apps(`collaborator;${area}=${level}`)).toContain(app);
    // Without the areas (the bare role the shell was given) it is not there.
    expect(apps("collaborator")).not.toContain(app);
  });
});

describe("the drawer tile of a collaborator's area", () => {
  it.each([["communities=view", "/communities"], ["catalog=view", "/products"]])("%s opens it, not the member's own access page", (grant, path) => {
    const model = resolveCompactPhone({ mode: "ministry", nav: resolveUnifiedPhoneNavigation({ tenantId: "demo", role: `collaborator;${grant}`, features, pathname: "/workspaces/demo/home" }) });
    expect(drawerTiles(appsFromGroups(model.tools, ministryAppIds)).find((tile) => tile.id === "products")!.href).toBe(`/workspaces/demo${path}`);
  });
});

describe("no link to a page that would refuse", () => {
  const hrefs = (role: string) => {
    const model = resolveCompactPhone({ mode: "ministry", nav: resolveUnifiedPhoneNavigation({ tenantId: "demo", role, features, pathname: "/workspaces/demo/home" }) });
    return [...model.fixed, ...model.tools].flatMap((group) => group.pages.map((page) => page.href.replace("/workspaces/demo", "")));
  };
  it.each([["catalog=manage", "/store/analytics"], ["newsletter=manage", "/newsletter/audience"], ["office=view", "/files"]])("%s is not offered %s", (grant, path) => {
    expect(hrefs(`collaborator;${grant}`)).not.toContain(path);
  });
  it("keeps them for who may open them", () => {
    expect(hrefs("owner")).toEqual(expect.arrayContaining(["/store/analytics", "/newsletter/audience", "/files"]));
    expect(hrefs("collaborator;office=manage")).toContain("/files");
    expect(hrefs("collaborator;newsletter=manage;crm=view")).toContain("/newsletter/audience");
    for (const role of ["member", "viewer"]) expect(hrefs(role), role).toContain("/files");
  });
});
