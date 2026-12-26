import { parseRoleToken } from "../lib/access-areas";

/**
 * Whether this person may be told the names of communities that aren't published. A collaborator may only with a Communities grant of their own; one
 * brought in for something else (the website, the store) sees published communities. `access` is the role token `withTenant` passes on.
 */
export function seesDraftCommunities(access: string) {
  const token = parseRoleToken(access);
  return token.role !== "collaborator" || !!token.grants.communities;
}
