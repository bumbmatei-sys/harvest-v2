/** A signed-in person's saved verses, kept by the server. Reading settings and the last position stay on the device. */
import { matchingSaved, type createDevicePersonal } from "./device-personal";
import type { BibleBookmark, BibleClient, BibleHighlight, BibleReflection, BibleSavedItem } from "./types";

const SAVED = "/api/account/bible/saved", UPLOAD_MAX = 500;

export function createAccountPersonal({ fetcher, device, getVerses }:
  { fetcher: typeof fetch; device: ReturnType<typeof createDevicePersonal>; getVerses: BibleClient["getVerses"] }): BibleClient["personal"] {
  async function call<T>(url: string, method = "GET", body?: unknown): Promise<T> {
    const response = await fetcher(url, body === undefined ? { method } : { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (!response.ok) throw new Error("BIBLE_SAVED_UNAVAILABLE");
    return await response.json() as T;
  }
  // Verses saved on this device before the server kept them are sent once. A failed send never holds back reading or writing: they stay here and are
  // tried again next time. Ones the server refuses are kept here and not sent again.
  let moving: Promise<void> | null = null;
  async function move() {
    for (let items = device.pending().slice(0, UPLOAD_MAX); items.length; items = device.pending().slice(0, UPLOAD_MAX)) {
      const { refused = [] } = await call<{ refused?: string[] }>(`${SAVED}/upload`, "POST", { items });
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
