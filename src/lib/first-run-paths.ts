import { audiences } from "./audience";
import { navEntries, phoneCreateKinds, visibleTo, type NavFeature } from "./navigation";
import { goals, typeAudience, typeIds, type CreateKindId, type TypeId } from "./first-run";

/**
 * Server-side: where each type's four goals open inside a new ministry, relative to `/workspaces/{id}` (a create screen or a list page with its create intent, from the
 * phone create menu's registry). The creator of the ministry becomes its owner, so a goal counts only when the registry shows that page to an owner of that type with the
 * features switched on (`visibleTo`, the sidebar's own rule); otherwise it is null and the new ministry opens on Home. Never a screen of its own: no local draft form.
 */
export type FirstStepPaths = Record<TypeId, readonly (string | null)[]>;
export function firstStepPaths(features: readonly NavFeature[]): FirstStepPaths {
  const pathFor = (kind: CreateKindId | null, type: TypeId) => {
    if (!kind) return null;
    const create = phoneCreateKinds.find((item) => item.id === kind), entry = create && navEntries.find((item) => item.id === create.entryId);
    const audience = typeAudience[type];
    if (!create || !entry || !visibleTo(entry, "owner", audience && audiences.includes(audience) ? audience : null, features)) return null;
    return `${create.path}${create.intent ? `?create=${create.intent}` : ""}`;
  };
  return Object.fromEntries(typeIds.map((type) => [type, goals[type].map((goal) => pathFor(goal.kind, type))])) as unknown as FirstStepPaths;
}
