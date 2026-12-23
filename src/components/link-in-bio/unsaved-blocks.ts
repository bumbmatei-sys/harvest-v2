/** What the server cannot take yet (a block with a wrong value) is kept on this device until it is right, so a reload does not lose it. */
import type { BioBlock, BioDefinition } from "@/lib/link-in-bio";

type Kept = { at: number; block: BioBlock }[];
const key = (workspace: string) => `harvest-page-unsaved:${workspace}`;

export function keepUnsaved(workspace: string, current: BioDefinition, savable: BioDefinition) {
  const sent = new Set(savable.blocks);
  const kept: Kept = current.blocks.flatMap((block, at) => sent.has(block) ? [] : [{ at, block }]);
  try { if (kept.length) localStorage.setItem(key(workspace), JSON.stringify(kept)); else localStorage.removeItem(key(workspace)); } catch { /* no storage: the page still holds it */ }
}

/** The page's blocks with the kept ones back in their places; null when there are none. */
export function withUnsaved(workspace: string, definition: BioDefinition): { blocks: BioBlock[]; ids: string[] } | null {
  let kept: Kept;
  try { kept = JSON.parse(localStorage.getItem(key(workspace)) ?? "[]") as Kept; } catch { return null; }
  if (!Array.isArray(kept)) return null;
  const blocks = [...definition.blocks], ids: string[] = [];
  for (const item of kept) {
    if (typeof item?.block?.id !== "string" || typeof item.block.type !== "string") continue;
    const found = blocks.findIndex((block) => block.id === item.block.id);
    if (found >= 0) blocks[found] = item.block; else blocks.splice(item.at, 0, item.block);
    ids.push(item.block.id);
  }
  return ids.length ? { blocks, ids } : null;
}
