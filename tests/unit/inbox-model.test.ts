import { describe, expect, it } from "vitest";
import { inFolder, inboxFolders, replyOptions, type FolderRow } from "../../src/lib/inbox/model";

const now = new Date("2026-12-18T12:00:00Z");
const row = (patch: Partial<FolderRow> = {}): FolderRow => ({ channel: "social", kind: "dm", status: "open", assigneeId: null, snoozedUntil: null, starred: false, unread: false, ...patch });

describe("inbox reply options", () => {
  it("always offers an internal note and never a send mode for a link-in-bio message", () => {
    expect(replyOptions("form", "message").map((o) => o.mode)).toEqual(["note"]);
    for (const [source, kind] of [["email", "thread"], ["social", "dm"], ["social", "comment"], ["support", "thread"], ["team", "thread"]] as const) {
      expect(replyOptions(source, kind).at(-1)?.mode).toBe("note");
    }
  });
  it("maps social modes to the existing reply service", () => {
    expect(replyOptions("social", "comment")).toEqual([{ mode: "public", socialMode: "comment" }, { mode: "private", socialMode: "private" }, { mode: "note" }]);
    expect(replyOptions("social", "dm")[0]).toEqual({ mode: "private", socialMode: "message" });
    expect(replyOptions("email", "thread")[0]).toEqual({ mode: "email" });
  });
  it("offers only a note for an unknown social kind", () => { expect(replyOptions("social", "other")).toEqual([{ mode: "note" }]); });
});

describe("inbox folders", () => {
  it("lists the fifteen founder folders", () => { expect(inboxFolders).toHaveLength(15); });
  it("filters by state and ownership", () => {
    expect(inFolder(row({ unread: true }), "unread", "u", now)).toBe(true);
    expect(inFolder(row({ unread: true, status: "done" }), "unread", "u", now)).toBe(false);
    expect(inFolder(row({ assigneeId: "u" }), "assigned_to_me", "u", now)).toBe(true);
    expect(inFolder(row({ assigneeId: "v" }), "assigned_to_me", "u", now)).toBe(false);
    expect(inFolder(row(), "unassigned", "u", now)).toBe(true);
    expect(inFolder(row({ status: "done" }), "done", "u", now)).toBe(true);
    expect(inFolder(row({ starred: true }), "starred", "u", now)).toBe(true);
  });
  it("hides snoozed rows everywhere but Snoozed until they wake", () => {
    const snoozed = row({ snoozedUntil: new Date("2026-12-19T00:00:00Z"), unread: true });
    expect(inFolder(snoozed, "snoozed", "u", now)).toBe(true);
    expect(inFolder(snoozed, "conversations", "u", now)).toBe(false);
    expect(inFolder(snoozed, "unread", "u", now)).toBe(false);
    expect(inFolder(row({ snoozedUntil: new Date("2026-12-18T11:00:00Z") }), "conversations", "u", now)).toBe(true);
  });
  it("narrows kind folders and the community folder", () => {
    expect(inFolder(row({ kind: "comment" }), "comments", "u", now)).toBe(true);
    expect(inFolder(row({ kind: "story" }), "stories", "u", now)).toBe(true);
    expect(inFolder(row({ kind: "dm" }), "private_messages", "u", now)).toBe(true);
    expect(inFolder(row({ kind: "dm" }), "comments", "u", now)).toBe(false);
    expect(inFolder(row({ channel: "community" }), "community", "u", now)).toBe(true);
  });
});
