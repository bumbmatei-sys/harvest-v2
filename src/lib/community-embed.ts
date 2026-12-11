// Communities opened inside the ministry app (founder, 6 Dec 2026): pure address mapping between a community's own address (/communities/{slug}/...)
// and the same screen under the ministry (/workspaces/{tenantId}/discover/communities/{slug}/... or .../communities/joined/{slug}/...). No Node imports.

/** The member screens the ministry app shows in its own shell; chat and messages keep the community's own full-screen shell. */
export const embeddedSections = ["forum", "posts", "classroom", "events", "points", "members", "products", "about", "moderation"] as const;
export type EmbedOrigin = "discover" | "joined";

export const communityEmbedBase = (tenantId: string, origin: EmbedOrigin, slug: string) =>
  `/workspaces/${tenantId}/${origin === "discover" ? "discover/communities" : "communities/joined"}/${encodeURIComponent(slug)}`;

/** The ministry address for a link to the community's own address, or null when the link leaves the screens shown in the ministry shell. */
export function toEmbedded(href: string, slug: string, base: string): string | null {
  const own = `/communities/${encodeURIComponent(slug)}`;
  if (href !== own && !href.startsWith(`${own}/`) && !href.startsWith(`${own}?`) && !href.startsWith(`${own}#`)) return null;
  const rest = href.slice(own.length), section = rest.match(/^\/([^/?#]+)/)?.[1];
  if (section !== undefined && !(embeddedSections as readonly string[]).includes(section)) return null;
  return `${base}${rest}`;
}

/** The community's own address for a ministry address (phones open the community in its own shell, as before). */
export function toOwn(pathname: string, slug: string, base: string) {
  return pathname.startsWith(base) ? `/communities/${encodeURIComponent(slug)}${pathname.slice(base.length)}` : `/communities/${encodeURIComponent(slug)}`;
}
