import { describe, expect, it } from "vitest";
import { resolveCompactPhone } from "../../src/lib/compact-phone-navigation";
import { resolveUnifiedPhoneNavigation } from "../../src/lib/unified-navigation";
import { accessAreas, type AccessArea, type AccessLevel } from "../../src/lib/access-areas";
import type { NavFeature } from "../../src/lib/navigation";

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
