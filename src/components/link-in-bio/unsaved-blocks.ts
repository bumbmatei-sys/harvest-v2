/** What the server does not have yet (a wrong value, or a save that did not get through) is kept on this device, per ministry and person, until it is stored; signing out removes it. */
import { unsavedPagePrefix } from "@/lib/sign-out-keys";
import type { BioBlock, BioDefinition } from "@/lib/link-in-bio";

type Kept = { blocks: { at: number; block: BioBlock }[]; name?: string; bio?: string };
const key = (workspace: string, person: string) => `${unsavedPagePrefix}${workspace}:${person}`;

export function keepUnsaved(workspace: string, person: string, current: BioDefinition, stored: BioDefinition) {
  const before = new Map(stored.blocks.map((block) => [block.id, JSON.stringify(block)]));
  const kept: Kept = { blocks: current.blocks.flatMap((block, at) => before.get(block.id) === JSON.stringify(block) ? [] : [{ at, block }]),
    ...(current.name === stored.name ? {} : { name: current.name }), ...(current.bio === stored.bio ? {} : { bio: current.bio }) };
  try {
    if (kept.blocks.length || kept.name !== undefined || kept.bio !== undefined) localStorage.setItem(key(workspace, person), JSON.stringify(kept));
    else localStorage.removeItem(key(workspace, person));
  } catch { /* no storage: the page still holds it */ }
}

/** The page with what was kept put back in its place; null when nothing was. */
export function withUnsaved(workspace: string, person: string, definition: BioDefinition): { definition: BioDefinition; ids: string[] } | null {
  let kept: Kept | null;
  try { kept = JSON.parse(localStorage.getItem(key(workspace, person)) ?? "null") as Kept | null; } catch { return null; }
  if (!kept || !Array.isArray(kept.blocks)) return null;
  const blocks = [...definition.blocks], ids: string[] = [];
  for (const item of kept.blocks) {
    if (typeof item?.block?.id !== "string" || typeof item.block.type !== "string") continue;
    const found = blocks.findIndex((block) => block.id === item.block.id);
    if (found >= 0) blocks[found] = item.block; else blocks.splice(item.at, 0, item.block);
    ids.push(item.block.id);
  }
  return { ids, definition: { ...definition, blocks, ...(typeof kept.name === "string" ? { name: kept.name } : {}), ...(typeof kept.bio === "string" ? { bio: kept.bio } : {}) } };
}
