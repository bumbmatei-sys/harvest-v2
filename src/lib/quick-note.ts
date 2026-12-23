/**
 * Saving a quick note as a doc: create the doc, then write its title and text into its first page. The created doc is remembered, so a retry writes into
 * it and never makes a second one. An answer can be lost on the way back: a lost create cannot be told apart from a failed one (the server takes no
 * idempotency key yet), so the caller says the note may already be there; a lost save shows up as a version conflict, and the page is read to see what it holds.
 */
export type NoteDoc = { id: string; pageId: string; /** What was already sent to the page. */ sent: readonly { title: string; text: string }[] };
export type Result<T> = { ok: true; data: T } | { ok: false; status: number; error: string; details?: Record<string, string | number> };
type Request = <T>(url: string, init: { method: "GET" | "POST" | "PATCH"; body?: unknown }) => Promise<Result<T>>;
type Part = { type?: string; text?: string; marks?: unknown[] };
type Page = { title: string; version: number; content: { content?: { type?: string; attrs?: Record<string, unknown>; content?: Part[] }[] } };
export type NoteSave = { ok: true; doc: NoteDoc } | { ok: false; doc: NoteDoc | null; error: string; /** It may be there although nothing usable came back. */ maybeSaved?: boolean };
type Created = { id?: string; pageId?: string };

/** A create whose outcome is unknown: no answer, a server or gateway failure, or an answer without the new id. */
export const mayHaveArrived = (result: Result<Created>) => result.ok ? !result.data.id : result.status === 0 || result.status >= 500;

const paragraph = (line: string) => line ? { type: "paragraph", content: [{ type: "text", text: line }] } : { type: "paragraph" };
/** The page as plain lines, or null when it holds anything this sheet could not have written (formatting, a mention, an image, another block). */
function plainText(page: Page) {
  const blocks = page.content.content ?? [];
  const plain = blocks.every((block) => block.type === "paragraph" && !Object.values(block.attrs ?? {}).some((value) => value !== null && value !== undefined)
    && (block.content ?? []).every((part) => part.type === "text" && !part.marks?.length));
  return plain ? blocks.map((block) => (block.content ?? []).map((part) => part.text ?? "").join("")).join("\n") : null;
}

/** A CRM note on a person. It is always a new row, so after an unknown outcome the caller says it may already be there. */
export async function savePersonNote(request: Request, tenantId: string, personId: string, body: string): Promise<{ ok: true } | { ok: false; error: string; maybeSaved: boolean }> {
  const created = await request<Created>(`/api/workspaces/${tenantId}/crm/notes`, { method: "POST", body: { target: "person", targetId: personId, body } });
  if (created.ok && created.data.id) return { ok: true };
  return { ok: false, error: created.ok ? "" : created.error, maybeSaved: mayHaveArrived(created) };
}

export async function saveNoteDoc(request: Request, tenantId: string, note: { title: string; text: string }, existing: NoteDoc | null): Promise<NoteSave> {
  const base = `/api/workspaces/${tenantId}/docs`;
  let doc = existing;
  if (!doc) {
    const created = await request<Created>(base, { method: "POST", body: { title: note.title } });
    if (!created.ok || !created.data.id || !created.data.pageId) return { ok: false, doc: null, error: created.ok ? "" : created.error, maybeSaved: mayHaveArrived(created) };
    doc = { id: created.data.id, pageId: created.data.pageId, sent: [] };
  }
  const url = `${base}/${doc.id}/pages/${doc.pageId}`, lines = note.text.split(/\r?\n/), text = lines.join("\n");
  const write = (version: number) => request(url, { method: "PATCH", body: { version, title: note.title, content: { type: "doc", content: lines.map(paragraph) } } });
  const tried: NoteDoc = { ...doc, sent: [...doc.sent, { title: note.title, text }] };
  let saved = await write(1);
  if (!saved.ok && saved.status === 409) {
    const page = await request<Page>(url, { method: "GET" });
    const held = page.ok ? plainText(page.data) : null;
    if (page.ok && held !== null) {
      if (held === text && page.data.title === note.title) return { ok: true, doc: tried };
      // Only our own earlier save is written over: the same words under the same title. Anything changed elsewhere stays.
      if (doc.sent.some((before) => before.text === held && before.title === page.data.title)) saved = await write(page.data.version);
    }
  }
  return saved.ok ? { ok: true, doc: tried } : { ok: false, doc: tried, error: saved.error };
}
