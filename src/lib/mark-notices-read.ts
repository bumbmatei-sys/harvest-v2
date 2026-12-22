/** Marks every community with something unread as read, through each community's own read route (as its bell does). Reports which ones took. */
export async function markPersonalNoticesRead(items: readonly { slug: string; read: boolean }[]): Promise<{ done: Set<string>; failed: boolean }> {
  const slugs = [...new Set(items.filter((item) => !item.read).map((item) => item.slug))];
  const results = await Promise.all(slugs.map(async (slug) => {
    try {
      const response = await fetch(`/api/communities/${encodeURIComponent(slug)}/notifications/read`, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ ids: null }) });
      return response.ok ? slug : null;
    } catch { return null; }
  }));
  const done = new Set(results.filter((slug): slug is string => slug !== null));
  return { done, failed: done.size < slugs.length };
}
