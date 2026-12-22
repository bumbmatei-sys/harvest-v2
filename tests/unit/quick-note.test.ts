import { describe, expect, it } from "vitest";
import { savePersonNote, saveNoteDoc } from "@/lib/quick-note";

type Call = { method: string; url: string; body?: { version?: number; title?: string } };
/** A tiny docs server: `lose` drops the answer of the next call of that method after doing it. */
function server(lose: Record<string, number> = {}) {
  const calls: Call[] = [], docs: { title: string; version: number; lines: string[]; extra?: object }[] = [];
  const request = (async (url: string, init: { method: string; body?: { title: string; version: number; content: { content: { content?: { text: string }[] }[] } } }) => {
    calls.push({ method: init.method, url, body: init.body });
    let data: unknown = {};
    if (init.method === "POST") { docs.push({ title: init.body!.title, version: 1, lines: [""] }); data = { id: `d${docs.length}`, pageId: "p1" }; }
    const doc = docs[docs.length - 1];
    if (init.method === "PATCH") {
      if (init.body!.version !== doc.version) return { ok: false, status: 409, error: "changed" };
      doc.title = init.body!.title; doc.lines = init.body!.content.content.map((block) => block.content?.[0].text ?? ""); doc.version++;
    }
    if (init.method === "GET") data = { title: doc.title, version: doc.version, content: { content: doc.lines.map((line) => line ? { type: "paragraph", content: [{ type: "text", text: line }, ...(doc.extra ? [doc.extra] : [])] } : { type: "paragraph" }) } };
    if (lose[init.method]) { lose[init.method]--; return { ok: false, status: 0, error: "offline" }; }
    return { ok: true, data };
  }) as never;
  return { request, calls, docs };
}

describe("quick note saved as a doc", () => {
  it("says the note may be there when the create's answer is lost", async () => {
    const { request } = server({ POST: 1 });
    expect(await saveNoteDoc(request, "t", { title: "Visit", text: "Line" }, null)).toEqual({ ok: false, doc: null, error: "offline", maybeSaved: true });
  });
  it("treats a save whose answer was lost as saved, in the same doc", async () => {
    const { request, docs } = server({ PATCH: 1 });
    const first = await saveNoteDoc(request, "t", { title: "Visit", text: "Line" }, null);
    expect(first.ok).toBe(false);
    const second = await saveNoteDoc(request, "t", { title: "Visit", text: "Line" }, first.doc);
    expect(second.ok).toBe(true);
    expect(docs).toEqual([{ title: "Visit", version: 2, lines: ["Line"] }]);
  });
  it("keeps what was changed before the retry, title included", async () => {
    const { request, docs } = server({ PATCH: 1 });
    const first = await saveNoteDoc(request, "t", { title: "Visit", text: "Line" }, null);
    const second = await saveNoteDoc(request, "t", { title: "Home visit", text: "Line\nMore" }, first.doc);
    expect(second.ok).toBe(true);
    expect(docs).toEqual([{ title: "Home visit", version: 3, lines: ["Line", "More"] }]);
  });
  it("does not write over words it never sent", async () => {
    const { request, docs } = server({ PATCH: 1 });
    const first = await saveNoteDoc(request, "t", { title: "Visit", text: "Line" }, null);
    docs[0].lines = ["Typed in the editor"];
    expect((await saveNoteDoc(request, "t", { title: "Visit", text: "Other" }, first.doc)).ok).toBe(false);
    expect(docs[0].lines).toEqual(["Typed in the editor"]);
  });
  it("treats a gateway failure or an answer without an id as maybe saved", async () => {
    for (const answer of [{ ok: false, status: 504, error: "timeout" }, { ok: true, data: {} }]) {
      const request = (async () => answer) as never;
      expect(await saveNoteDoc(request, "t", { title: "a", text: "b" }, null)).toMatchObject({ ok: false, doc: null, maybeSaved: true });
      expect(await savePersonNote(request, "t", "p", "a")).toMatchObject({ ok: false, maybeSaved: true });
    }
  });
  it("warns that a person's note may already be there when the answer is lost, and not after a refusal", async () => {
    expect(await savePersonNote((async () => ({ ok: false, status: 0, error: "offline" })) as never, "t", "p", "a")).toEqual({ ok: false, error: "offline", maybeSaved: true });
    expect(await savePersonNote((async () => ({ ok: false, status: 403, error: "no" })) as never, "t", "p", "a")).toEqual({ ok: false, error: "no", maybeSaved: false });
    expect(await savePersonNote((async () => ({ ok: true, data: { id: "n1" } })) as never, "t", "p", "a")).toEqual({ ok: true });
  });
  it("does not write over a title renamed elsewhere, or a part that is not plain text", async () => {
    for (const change of [{ title: "Renamed" }, { extra: { type: "mention" } }]) {
      const { request, docs } = server({ PATCH: 1 });
      const first = await saveNoteDoc(request, "t", { title: "Visit", text: "Line" }, null);
      Object.assign(docs[0], change);
      expect((await saveNoteDoc(request, "t", { title: "Visit", text: "Line two" }, first.doc)).ok).toBe(false);
      expect(docs[0].lines).toEqual(["Line"]);
    }
  });
});
