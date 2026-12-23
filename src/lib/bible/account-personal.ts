/** A signed-in person's saved verses, kept by the server. Reading settings and the last position stay on the device. */
import { UPLOAD_BYTES, UPLOAD_ITEMS } from "./upload-limits";
import { matchingSaved, type createDevicePersonal } from "./device-personal";
import type { BibleBookmark, BibleClient, BibleHighlight, BibleReflection, BibleSavedItem } from "./types";

const SAVED = "/api/account/bible/saved";

const sizeOf = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).length + 1;

/** The next send: at most 500 verses and small enough for the server's limit, however long the notes are. */
function batch<T>(pending: T[]) {
  let bytes = 0, count = 0;
  while (count < Math.min(pending.length, UPLOAD_ITEMS) && (bytes += sizeOf(pending[count])) <= UPLOAD_BYTES) count++;
  return pending.slice(0, count);
}

export function createAccountPersonal({ fetcher, device, getVerses, onTooLong }:
  { fetcher: typeof fetch; device: ReturnType<typeof createDevicePersonal>; getVerses: BibleClient["getVerses"];
    /** A saved item too big for any send; it stays on this device. */ onTooLong?: () => void }): BibleClient["personal"] {
  async function call<T>(url: string, method = "GET", body?: unknown): Promise<T> {
    const response = await fetcher(url, body === undefined ? { method } : { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (!response.ok) throw Object.assign(new Error("BIBLE_SAVED_UNAVAILABLE"), { status: response.status });
    return await response.json() as T;
  }
  // Verses saved on this device before the server kept them are sent once. A failed send never holds back reading or writing: they stay here and are
  // tried again next time. Ones the server refuses are kept here and not sent again.
  let moving: Promise<void> | null = null;
  async function move() {
    // One that could never be sent is set aside like a refused one, and the person is told, instead of being tried for ever.
    const tooLong = device.pending().filter((item) => sizeOf(item) > UPLOAD_BYTES);
    if (tooLong.length) { device.refuse(tooLong.map((item) => item.id)); onTooLong?.(); }
    for (let items = batch(device.pending()); items.length; items = batch(device.pending())) {
      let refused: string[];
      try { refused = (await call<{ refused?: string[] }>(`${SAVED}/upload`, "POST", { items })).refused ?? []; }
      catch (error) {
        // Too large even on its own: set aside, so it never blocks the ones behind it.
        if (items.length > 1 || (error as { status?: number }).status !== 413) throw error;
        refused = [items[0].id]; onTooLong?.();
      }
      device.refuse(refused);
      device.forget(new Set(items.map((item) => item.id).filter((id) => !refused.includes(id))));
    }
  }
  const moved = () => moving ??= move().catch(() => { moving = null; });
  async function list(query = "") {
    await moved();
    return (await call<{ saved: BibleSavedItem[] }>(`${SAVED}${query}`)).saved;
  }
  async function write<T>(body: unknown) { await moved(); return call<T>(SAVED, "POST", body); }

  return {
    ...device.personal,
    async listSaved(filter = {}) { return matchingSaved(await list(), filter, getVerses); },
    listForChapter: (version, ref) => list(`?${new URLSearchParams({ version, book: ref.book, chapter: String(ref.chapter) })}`),
    addBookmark: (version, range) => write<BibleBookmark>({ kind: "bookmark", version, range }),
    setHighlight: (version, range, color) => write<BibleHighlight>({ kind: "highlight", version, range, color }),
    saveReflection: (version, range, text, id) => write<BibleReflection>({ kind: "reflection", version, range, text, ...(id ? { id } : {}) }),
    async remove(id) { await moved(); await call(SAVED, "DELETE", { id }); },
  };
}
