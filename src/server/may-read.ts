import { can, type Permission } from "../lib/permissions";
import { canAccessFeature, featureAccessFor } from "./feature-access";

/**
 * Whether the member (role token `access`) may read with `permission` in `tenant`: the capability, plus a collaborator's area grant at the level
 * the tenant transaction itself demands (`featureAccessFor`, as in `withTenant`), so a block shows exactly when the module's own page opens.
 * On its own file: the ledger, which jobs and tests load without a web server, asks it too.
 */
export function mayRead(tenant: string, access: string, permission: Permission) {
  if (!can(access, permission)) return false;
  const feature = featureAccessFor(permission);
  return !feature || canAccessFeature(tenant, { tenantId: tenant, access }, feature.key, feature.level);
}
