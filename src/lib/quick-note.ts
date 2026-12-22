/** Saving a quick note as a doc: create the doc, then write its first page. The created doc is remembered so a retry only writes the text, never a second doc. */
export type NoteDoc = { id: string; pageId: string };
type Request = <T>(url: string, init: { method: "POST" | "PATCH"; body: unknown }) => Promise<{ ok: true; data: T } | { ok: false; error: string }>;
const paragraph = (line: string) => line ? { type: "paragraph", content: [{ type: "text", text: line }] } : { type: "paragraph" };

export async function saveNoteDoc(request: Request, tenantId: string, note: { title: string; text: string }, existing: NoteDoc | null):
  Promise<{ ok: true; doc: NoteDoc } | { ok: false; doc: NoteDoc | null; error: string }> {
  const base = `/api/workspaces/${tenantId}/docs`;
  let doc = existing;
  if (!doc) {
    const created = await request<NoteDoc>(base, { method: "POST", body: { title: note.title } });
    if (!created.ok) return { ok: false, doc: null, error: created.error };
    doc = created.data;
  }
  const saved = await request(`${base}/${doc.id}/pages/${doc.pageId}`, { method: "PATCH", body: { version: 1, content: { type: "doc", content: note.text.split(/\r?\n/).map(paragraph) } } });
  return saved.ok ? { ok: true, doc } : { ok: false, doc, error: saved.error };
}
