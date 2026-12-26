/** The community conversations shown in the Inbox's Harvest channel: direct messages and chat channels with unread messages. Types and helpers only (server read: src/server/harvest-inbox.ts). */
export type HarvestRow = {
  /** Stable key: `dm:<id>` or `channel:<id>`. */
  key: string;
  kind: "dm" | "channel";
  slug: string; communityName: string;
  /** The conversation id (a direct message) or the channel id. */
  id: string; latestRev: string;
  title: string; preview: string | null; at: string | null; unread: number;
};

/** Where a row opens: the community's own chat or private message screen. */
export const harvestHref = (row: Pick<HarvestRow, "kind" | "slug" | "id">) => row.kind === "dm" ? `/communities/${row.slug}/messages?c=${row.id}` : `/communities/${row.slug}/chat?channel=${row.id}`;
/** The route that marks a row read up to its latest revision (the community chat's own read-marking routes). */
export const harvestReadEndpoint = (row: Pick<HarvestRow, "kind" | "slug" | "id">) => `/api/communities/${row.slug}/chat/${row.kind === "dm" ? "dms" : "channels"}/${row.id}/read`;
