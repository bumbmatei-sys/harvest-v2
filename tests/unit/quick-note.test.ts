import { describe, expect, it, vi } from "vitest";
import { saveNoteDoc } from "@/lib/quick-note";

describe("quick note saved as a doc", () => {
  it("creates one doc even when writing its text fails and Save is pressed again", async () => {
    const calls: string[] = [];
    const request = vi.fn(async (url: string, init: { method: string }) => {
      calls.push(`${init.method} ${url}`);
      if (init.method === "POST") return { ok: true, data: { id: "d1", pageId: "p1" } };
      return calls.filter((call) => call.startsWith("PATCH")).length === 1 ? { ok: false, error: "offline" } : { ok: true, data: {} };
    }) as never;
    const first = await saveNoteDoc(request, "t", { title: "Visit", text: "Line" }, null);
    expect(first).toEqual({ ok: false, doc: { id: "d1", pageId: "p1" }, error: "offline" });
    const second = await saveNoteDoc(request, "t", { title: "Visit", text: "Line" }, first.doc);
    expect(second.ok).toBe(true);
    expect(calls).toEqual(["POST /api/workspaces/t/docs", "PATCH /api/workspaces/t/docs/d1/pages/p1", "PATCH /api/workspaces/t/docs/d1/pages/p1"]);
  });
  it("keeps nothing when the doc itself cannot be created", async () => {
    const request = vi.fn(async () => ({ ok: false, error: "nope" })) as never;
    expect(await saveNoteDoc(request, "t", { title: "a", text: "b" }, null)).toEqual({ ok: false, doc: null, error: "nope" });
  });
});
