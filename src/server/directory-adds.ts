import "server-only";
import type { Database } from "../db/client";
import type { DirectoryAdds } from "../components/churches/directory-add";
import { churchDirectoryListingEnabled } from "./church-directory";
import { ministerDirectoryEnabled } from "./minister-profile";
import { listWorkspaces } from "./workspaces";

/**
 * The Directory's Plus for one person, from flows that exist: a church listing is set up in the church's own Settings (or starts with a new ministry,
 * one per account); a minister lists themself on their profile. A ministry that is not a church has no listing yet, so it gets no entry.
 */
export async function directoryAdds(db: Database, userId: string): Promise<DirectoryAdds> {
  const adds: DirectoryAdds = ministerDirectoryEnabled() ? { minister: "/account/minister" } : {};
  if (!churchDirectoryListingEnabled()) return adds;
  const owned = (await listWorkspaces(db, userId)).find((ministry) => ministry.role === "owner");
  if (!owned) adds.church = "/workspaces/new";
  else if (owned.audience === "church") adds.church = `/workspaces/${owned.tenantId}/pages?settings=ministry/church`;
  return adds;
}
