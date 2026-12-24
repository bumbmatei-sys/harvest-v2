import type { Database } from "../db/client";
import { ministryIdentity } from "./link-in-bio";
import { previewFacts, readMinistryDetails } from "./ministry-profile";

/**
 * What the editor takes from Settings: the public facts its About and Service times blocks show, and the header the page follows. Read with the page, and
 * again after Settings closes, so that what was just saved shows without the page being drawn anew.
 */
export async function editorFacts(db: Database, user: string, tenantId: string, status: "draft" | "published") {
  // A draft's preview shows what publishing puts out; a published page's preview shows what that page shows.
  const read = await readMinistryDetails(db, user, tenantId).catch(() => null);
  const facts = read ? previewFacts(read, status) : null;
  // The same rule for the header: a published page whose ministry profile is unpublished shows nothing from Settings.
  const settingsLive = !(status === "published" && read && !read.published);
  const identity = await ministryIdentity(db, user, tenantId).catch(() => null);
  const image = (field: "logo" | "cover") => identity?.settings[`${field}FileId`] ? `/api/workspaces/${tenantId}/profile/images/${field}` : null;
  const settings = { name: identity?.settings.name ?? null, bio: identity?.settings.bio ?? null, socials: identity?.settings.socials ?? [], hasLogo: identity?.hasLogo ?? false, logo: image("logo"), cover: image("cover") };
  return { facts, settings, settingsLive };
}
