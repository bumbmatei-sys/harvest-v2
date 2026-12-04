import { hasFeatureGrant, permissionAreaOf, roleToken, type AccessLevel } from "../lib/access-areas";
import { can, type Permission } from "../lib/permissions";
import type { NavEntry } from "../lib/navigation";

// The navigation registry's access keys are distinct from its deployment flags.
type Feature = NonNullable<NavEntry["area"]>;
type VerifiedMembership = { tenantId: string; access: string };

export function canAccessFeature(workspace: string, user: VerifiedMembership, feature: Feature, level: AccessLevel) {
  return workspace.toLowerCase() === user.tenantId && hasFeatureGrant(user.access, feature, level);
}

export function featureAccessFor(permission: Permission): { key: Feature; level: AccessLevel } | null {
  const key = permissionAreaOf(permission);
  switch (key) {
    case "crm":
    case "campaigns":
    case "communities":
    case "newsletter":
    case "social":
    case "volunteers":
    // Tasks is reported under Office as its Tasks sub-grant (accessAreaParent): the key checked is the sub-grant, never the whole Office area.
    case "tasks":
      // The level a view grant answers, not the viewer role: viewers no longer read CRM people, but a CRM view grant does.
      return { key, level: can(roleToken("collaborator", { [key]: "view" }), permission) ? "view" : "manage" };
    default:
      return null;
  }
}
