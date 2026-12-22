/**
 * Saving a quick note as a doc: create the doc, then write its title and text into its first page. The created doc is remembered, so a retry writes into
 * it and never makes a second one. An answer can be lost on the way back: a lost create cannot be told apart from a failed one (the server takes no
 * idempotency key yet), so the caller says the note may already be there; a lost save shows up as a version conflict, and the page is read to see what it holds.
 */
export type NoteDoc = { id: string; pageId: string; /** The texts already sent to the page. */ sent: readonly string[] };
type Result<T> = { ok: true; data: T } | { ok: false; status: number; error: string };
type Request = <T>(url: string, init: { method: "GET" | "POST" | "PATCH"; body?: unknown }) => Promise<Result<T>>;
type Page = { title: string; version: number; content: { content?: { content?: { text?: string }[] }[] } };
export type NoteSave = { ok: true; doc: NoteDoc } | { ok: false; doc: NoteDoc | null; error: string; /** The doc may exist although no answer came back. */ maybeSaved?: boolean };

const paragraph = (line: string) => line ? { type: "paragraph", content: [{ type: "text", text: line }] } : { type: "paragraph" };
const pageText = (page: Page) => (page.content.content ?? []).map((block) => (block.content ?? []).map((part) => part.text ?? "").join("")).join("\n");

export async function saveNoteDoc(request: Request, tenantId: string, note: { title: string; text: string }, existing: NoteDoc | null): Promise<NoteSave> {
  const base = `/api/workspaces/${tenantId}/docs`;
  let doc = existing;
  if (!doc) {
    const created = await request<{ id: string; pageId: string }>(base, { method: "POST", body: { title: note.title } });
    if (!created.ok) return { ok: false, doc: null, error: created.error, maybeSaved: created.status === 0 };
    doc = { id: created.data.id, pageId: created.data.pageId, sent: [] };
  }
  const url = `${base}/${doc.id}/pages/${doc.pageId}`, lines = note.text.split(/\r?\n/), text = lines.join("\n");
  const write = (version: number) => request(url, { method: "PATCH", body: { version, title: note.title, content: { type: "doc", content: lines.map(paragraph) } } });
  const tried: NoteDoc = { ...doc, sent: [...doc.sent, text] };
  let saved = await write(1);
  if (!saved.ok && saved.status === 409) {
    const page = await request<Page>(url, { method: "GET" });
    if (page.ok) {
      const held = pageText(page.data);
      if (held === text && page.data.title === note.title) return { ok: true, doc: tried };
      // Only our own earlier save is written over; anything else on the page was typed there and stays.
      if (doc.sent.includes(held) || held === text) saved = await write(page.data.version);
    }
  }
  return saved.ok ? { ok: true, doc: tried } : { ok: false, doc: tried, error: saved.error };
}
