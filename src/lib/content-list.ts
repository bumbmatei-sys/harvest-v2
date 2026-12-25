/** Publish's one content list: what the server sends and where each row opens. */
export const contentSources = ["post", "email", "article"] as const;
export type ContentSource = (typeof contentSources)[number];
export const contentStatuses = ["all", "drafts", "scheduled", "published"] as const;
export type ContentStatus = (typeof contentStatuses)[number];
export type ContentState = "draft" | "scheduled" | "missed" | "sending" | "published" | "partial" | "failed" | "cancelled";
/** `ref` is a post's draft, where it has one. */
export type ContentItem = { source: ContentSource; id: string; title: string; state: ContentState; at: string; ref: string | null };
export type ContentPage = { items: ContentItem[]; failed: ContentSource[]; readable: ContentSource[]; nextCursor: string | null };

/** Every row opens its own existing editor; a post that has left its draft opens in the calendar on its date. */
export function contentHref(tenantId: string, item: ContentItem): string {
  const root = `/workspaces/${tenantId}`;
  if (item.source === "email") return `${root}/newsletter/campaigns/${item.id}`;
  if (item.source === "article") return `${root}/blog/${item.id}`;
  if (item.state === "draft" && item.ref) return `${root}/social/compose?draft=${item.ref}`;
  return `${root}/social/planner?week=${item.at.slice(0, 10)}&post=${item.id}`;
}
