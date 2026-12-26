import { describe, expect, it } from "vitest";
import { canCreate, phoneCreateKinds, type NavFeature } from "../../src/lib/navigation";
import { resolveUnifiedPhoneNavigation } from "../../src/lib/unified-navigation";
import { resolveCompactPhone } from "../../src/lib/compact-phone-navigation";

const features: NavFeature[] = ["communities", "catalog", "events", "social", "office", "newsletter", "newsletterAutomations", "docs", "linkInBio", "blog", "discover", "giving", "fundraising", "churchReferrals"];
const kindsFor = (role: string) => {
  const nav = resolveUnifiedPhoneNavigation({ tenantId: "demo", role, features, pathname: "/workspaces/demo/home" });
  const model = resolveCompactPhone({ mode: "ministry", nav });
  return { nav, ids: model.create.flatMap((group) => group.items.map((item) => item.id)) };
};

describe("the + create sheet by role", () => {
  it("offers only kinds the role may create (each kind's own permission), the same list the dock's + opens", () => {
    for (const role of ["owner", "admin", "member", "viewer"]) {
      const { nav, ids } = kindsFor(role);
      for (const id of ids) expect(canCreate(role, phoneCreateKinds.find((kind) => kind.id === id)!.permission), `${role} ${id}`).toBe(true);
      // Nothing the model shows is missing from the viewer's phone navigation, and nothing is added to it.
      expect([...ids].sort()).toEqual(nav.create.flatMap((group) => group.items.map((item) => item.id)).sort());
    }
  });
  it("narrows from owner to admin to member, and a viewer creates nothing", () => {
    const owner = new Set(kindsFor("owner").ids), admin = new Set(kindsFor("admin").ids), member = new Set(kindsFor("member").ids);
    expect(owner.size).toBeGreaterThan(0);
    for (const id of admin) expect(owner.has(id), `admin ${id} is an owner kind`).toBe(true);
    for (const id of member) expect(admin.has(id), `member ${id} is an admin kind`).toBe(true);
    expect(kindsFor("viewer").ids).toEqual([]);
  });
});
