import { authClient } from "@/lib/auth-client";
import type { MyResource } from "@/lib/my-resources";
import { forgetOtherPeople, offlineOwnerKey, offlineSupported, pruneOfflineFiles, rememberOwner } from "@/lib/offline-files";

/**
 * The check a saved copy gets whenever the device is online: copies of files the person can no longer open are deleted, and other people's
 * copies on the device too. With nobody signed in nothing is deleted, but the offline screen stops showing them until their owner signs in.
 * An answer that is neither (no network, a server fault) changes nothing. Does nothing at all when the device holds no copies.
 */
export async function checkOfflineAccess() {
  if (!offlineSupported() || !(await caches.keys()).some((name) => name.startsWith("harvest-downloads-"))) return;
  const response = await fetch("/api/account/resources", { cache: "no-store" });
  if (response.status === 401) { try { window.localStorage.removeItem(offlineOwnerKey); } catch { /* blocked storage */ } return; }
  if (!response.ok) return;
  const user = (await authClient.getSession()).data?.user.id;
  if (!user) return;
  const resources = await response.json() as MyResource[];
  await forgetOtherPeople(user);
  await pruneOfflineFiles(user, new Set(resources.map((resource) => resource.key)));
  rememberOwner(user);
}
