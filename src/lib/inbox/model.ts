// Combined inbox vocabulary shared by the server and the screens. Pure: no database, no provider.
export const inboxSources = ["email", "social", "support", "form", "team"] as const;
export type InboxSource = typeof inboxSources[number];
export const inboxChannels = ["email", "social", "harvest", "community", "team"] as const;
export type InboxChannel = typeof inboxChannels[number];

/** Underline tabs. "harvest" holds private messages and form messages; "community" conversations appear under All and the Community folder. */
export const inboxTabs = ["all", "email", "social", "harvest", "team"] as const;
export type InboxTab = typeof inboxTabs[number];
export const tabChannels: Record<Exclude<InboxTab, "all">, readonly InboxChannel[]> = {
  email: ["email"], social: ["social"], harvest: ["harvest", "community"], team: ["team"],
};

export const inboxFolders = [
  "conversations", "unread", "starred", "assigned_to_me", "unassigned", "open", "done", "snoozed",
  "comments", "private_messages", "mentions", "stories", "community", "sent", "drafts",
] as const;
export type InboxFolder = typeof inboxFolders[number];

/** Folders that narrow by the conversation kind; every other folder is a state or ownership filter. */
export const folderKinds: Partial<Record<InboxFolder, readonly string[]>> = {
  comments: ["comment"], private_messages: ["dm", "message"], mentions: ["mention"], stories: ["story"],
};

export const replyModes = ["public", "private", "email", "team", "community", "note"] as const;
export type ReplyMode = typeof replyModes[number];
export type ReplyOption = { mode: ReplyMode; /** Present when the mode is delivered by the social reply service. */ socialMode?: "message" | "comment" | "private" | "mention" };

/**
 * What a person may do in a thread, by source and kind. Internal notes are always available and never leave Harvest. Nothing here sends:
 * delivery goes through each source's own gated service, and a mode listed here may still be refused there (window, permission, gate).
 * A link-in-bio message has no outbound path at all, so only a note is offered.
 */
export function replyOptions(source: InboxSource, kind: string): ReplyOption[] {
  const note: ReplyOption = { mode: "note" };
  switch (source) {
    case "email": return [{ mode: "email" }, note];
    case "social":
      if (kind === "dm" || kind === "story") return [{ mode: "private", socialMode: "message" }, note];
      if (kind === "comment") return [{ mode: "public", socialMode: "comment" }, { mode: "private", socialMode: "private" }, note];
      if (kind === "mention") return [{ mode: "public", socialMode: "mention" }, note];
      return [note];
    case "support": return [{ mode: "private" }, note];
    case "team": return [{ mode: "team" }, note];
    case "form": return [note];
  }
}

export const isInboxSource = (value: unknown): value is InboxSource => typeof value === "string" && (inboxSources as readonly string[]).includes(value);

export type FolderRow = {
  channel: InboxChannel; kind: string; status: "open" | "done"; assigneeId: string | null; snoozedUntil: Date | null;
  starred: boolean; unread: boolean; lastOutgoing?: boolean;
};
/** Whether a row belongs in a folder for this viewer. Snoozed rows leave every folder except Snoozed until they wake. */
export function inFolder(row: FolderRow, folder: InboxFolder, viewer: string, now: Date): boolean {
  const snoozed = row.snoozedUntil !== null && row.snoozedUntil > now;
  if (folder === "snoozed") return snoozed;
  if (snoozed) return false;
  switch (folder) {
    case "conversations": return row.status === "open";
    case "unread": return row.unread && row.status === "open";
    case "starred": return row.starred;
    case "assigned_to_me": return row.assigneeId === viewer && row.status === "open";
    case "unassigned": return row.assigneeId === null && row.status === "open";
    case "open": return row.status === "open";
    case "done": return row.status === "done";
    case "community": return row.channel === "community" && row.status === "open";
    case "sent": return row.lastOutgoing === true;
    case "drafts": return false; // Drafts are listed from inbox_drafts, not from conversation rows.
    default: return row.status === "open" && (folderKinds[folder]?.includes(row.kind) ?? false);
  }
}
