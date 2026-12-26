import type { HomeGroupId } from "@/lib/home-layout";
import type { MinistryAppId, PersonalAppId, PersonalGroupId } from "@/lib/phone-apps";

/**
 * Where a person's Home choices are saved (the shell store, migration 0263): the pinned apps and the folded groups. On the ministry Home they belong to the person in
 * that ministry (`PUT /api/workspaces/:id/home-layout/favorites`); on the personal Home they are on the person's own profile (`PUT /api/account/home-prefs`).
 * A save carries only what changed and the server keeps the rest. A failed save leaves the screen as the person set it and rejects, so the caller can say so.
 */
export type MinistryPrefs = { favorites?: MinistryAppId[]; collapsedGroups?: HomeGroupId[]; groupOrder?: HomeGroupId[]; hiddenGroups?: HomeGroupId[] };
export type PersonalPrefs = { favorites?: PersonalAppId[]; collapsedGroups?: PersonalGroupId[]; welcomeClosed?: true };

async function put(url: string, body: object) {
  const response = await fetch(url, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!response.ok) throw new Error("HOME_PREFS");
}
/** Customize Home's Reset: the person's row goes, so they follow the defaults again. */
export async function resetMinistryHomePrefs(tenantId: string) {
  const response = await fetch(`/api/workspaces/${tenantId}/home-layout`, { method: "DELETE" });
  if (!response.ok) throw new Error("HOME_PREFS");
}
export const saveMinistryHomePrefs = (tenantId: string, prefs: MinistryPrefs) => put(`/api/workspaces/${tenantId}/home-layout/favorites`, prefs);
export const savePersonalHomePrefs = (prefs: PersonalPrefs) => put("/api/account/home-prefs", prefs);
