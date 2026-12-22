/**
 * Marks these communities' notices as read, through each community's own read route (as its bell does). Reports which ones took. Pass every community
 * with something unread, not only those with a row on screen: older unread notices count too.
 */
export async function markPersonalNoticesRead(unreadSlugs: readonly string[]): Promise<{ done: Set<string>; failed: boolean }> {
  const slugs = [...new Set(unreadSlugs)];
  const results = await Promise.all(slugs.map(async (slug) => {
    try {
      const response = await fetch(`/api/communities/${encodeURIComponent(slug)}/notifications/read`, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ ids: null }) });
      return response.ok ? slug : null;
    } catch { return null; }
  }));
  const done = new Set(results.filter((slug): slug is string => slug !== null));
  return { done, failed: done.size < slugs.length };
}

/** The communities with something unread, and how much in all: counted from each community's own total, so older notices that are not listed count too. */
export const unreadSlugs = (unreadBySlug: Record<string, number>) => Object.keys(unreadBySlug).filter((slug) => unreadBySlug[slug]! > 0);
export const unreadTotal = (unreadBySlug: Record<string, number>) => Object.values(unreadBySlug).reduce((sum, count) => sum + count, 0);
