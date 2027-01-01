/**
 * A new course or product moves to its own address when it is first saved, and a file may still be uploading then. The screen that started the upload hands
 * it to the screen that opened at that address; a file that finds no screen is kept in Files, which `lost` says.
 */
export type TakeFile = (fileId: string, name: string, replacing: string | null) => void;
type Late = { fileId: string; name: string; replacing: string | null; timer: ReturnType<typeof setTimeout> };

/** How long a file waits for the new screen to open. */
const patience = 60_000;
const screens = new Map<string, TakeFile>(), waiting = new Map<string, Late[]>();

export function handFile(itemId: string, fileId: string, name: string, replacing: string | null, lost: () => void) {
  const take = screens.get(itemId);
  if (take) { take(fileId, name, replacing); return; }
  const timer = setTimeout(() => { const list = waiting.get(itemId) ?? []; const left = list.filter((one) => one.fileId !== fileId); if (left.length === list.length) return; waiting.set(itemId, left); lost(); }, patience);
  waiting.set(itemId, [...waiting.get(itemId) ?? [], { fileId, name, replacing, timer }]);
}

/** The item's screen is open: it takes what waited for it and what arrives later. Returns how to leave. */
export function takeFiles(itemId: string, take: TakeFile) {
  screens.set(itemId, take);
  for (const late of waiting.get(itemId) ?? []) { clearTimeout(late.timer); take(late.fileId, late.name, late.replacing); }
  waiting.delete(itemId);
  return () => { if (screens.get(itemId) === take) screens.delete(itemId); };
}
