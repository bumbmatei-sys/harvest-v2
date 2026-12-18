/** The ministry a person last opened on this device. The ministry shell writes it; the landing rule reads it and checks it against their memberships. */
export const lastMinistryCookie = "harvest_last_ministry";
/** The free personal Home: where a person with no ministry lands. */
export const personalHomePath = "/account/welcome";

export type LandingMinistry = { tenantId: string; role: string; createdAt: Date | string };

/** A ministry's Home. Home shows each person only the blocks their role and module permissions allow, so every role lands here. */
export function ministryHomePath(tenantId: string) {
  return `/workspaces/${tenantId}/home`;
}

/**
 * Where a signed-in person lands, in this order (founder decisions, 17 Dec 2026):
 * 1. the ministry they last opened, if they still belong to it;
 * 2. the ministry they own (the oldest, for accounts grandfathered with several);
 * 3. the first ministry they help as staff (the oldest);
 * 4. the free personal Home.
 * Pure: callers pass the person's own memberships, so one list serves `/`, `/workspaces`, sign-in and the start page.
 */
export function landingPath(ministries: readonly LandingMinistry[], lastOpened: string | null | undefined) {
  const byId = new Map(ministries.map((ministry) => [ministry.tenantId.toLowerCase(), ministry]));
  const oldestFirst = [...ministries].sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime() || a.tenantId.localeCompare(b.tenantId));
  const chosen = byId.get(lastOpened?.toLowerCase() ?? "") ?? oldestFirst.find((ministry) => ministry.role === "owner") ?? oldestFirst[0];
  return chosen ? ministryHomePath(chosen.tenantId) : personalHomePath;
}

/** Whether the person owns a ministry (one owned ministry per account; grandfathered owners of several still count as owners). */
export function ownsMinistry(ministries: readonly Pick<LandingMinistry, "role">[]) {
  return ministries.some((ministry) => ministry.role === "owner");
}
