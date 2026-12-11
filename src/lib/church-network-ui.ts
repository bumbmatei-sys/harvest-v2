/**
 * Settings > Church network: the shapes the church network and church directory routes return, and the pure grouping the panel shows. Presentation
 * only: every action goes through the routes, and the database decides who may request, accept, unlink or read a count (owners only).
 */
export type ChurchLink = { id: string; parentId: string; childId: string; status: "pending" | "linked"; counterpartName: string | null };
export type DirectoryChurch = { ministryId: string; name: string; locations: Array<{ name: string; city: string; region: string | null; country: string }> };
/** incoming: a request this ministry may accept; outgoing: its own request; parent: it sees the other's count; child: the other sees its count. */
export type LinkRole = "incoming" | "outgoing" | "parent" | "child";
export type GroupedLinks = { incoming: ChurchLink[]; outgoing: ChurchLink[]; linked: ChurchLink[]; parentLinks: ChurchLink[] };

export function linkRole(link: ChurchLink, tenantId: string): LinkRole {
  const parent = link.parentId === tenantId;
  if (link.status === "pending") return parent ? "outgoing" : "incoming";
  return parent ? "parent" : "child";
}

/** Requests to answer, requests sent, active links, and the active links whose outreach count this ministry may read (it is the parent). */
export function groupChurchLinks(links: readonly ChurchLink[], tenantId: string): GroupedLinks {
  const by = (role: LinkRole) => links.filter((link) => linkRole(link, tenantId) === role);
  const linked = links.filter((link) => link.status === "linked");
  return { incoming: by("incoming"), outgoing: by("outgoing"), linked, parentLinks: by("parent") };
}

/** The other ministry of a link. */
export const counterpartId = (link: ChurchLink, tenantId: string) => link.parentId === tenantId ? link.childId : link.parentId;

/** Whether a directory church can be asked: not this ministry, and no pending or active link with it already. */
export function directoryState(ministryId: string, links: readonly ChurchLink[], tenantId: string): "self" | "linked" | "pending" | null {
  if (ministryId === tenantId) return "self";
  const link = links.find((item) => counterpartId(item, tenantId) === ministryId);
  return link ? (link.status === "linked" ? "linked" : "pending") : null;
}

/** The first public location as "City, Region" (or "City, Country"), or null when the listing shows none. */
export function churchPlace(church: DirectoryChurch): string | null {
  const place = church.locations[0];
  if (!place) return null;
  return [place.city, place.region ?? place.country].filter(Boolean).join(", ");
}
