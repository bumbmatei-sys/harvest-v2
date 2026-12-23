/**
 * What the server does not have yet (a wrong value, or a save that did not get through) is kept on this device, per ministry and person, until it is
 * stored; signing out removes it. Each piece is kept with what the server held then. If the server's copy has changed or gone since, the kept text is not
 * put back by itself: the person is asked.
 */
import { unsavedPagePrefix } from "@/lib/sign-out-keys";
import { bioBlockSchema, type BioBlock, type BioDefinition } from "@/lib/link-in-bio";

type KeptBlock = { at: number; block: BioBlock; base: BioBlock | null };
type KeptText = { value: string; base: string };
type Kept = { blocks: KeptBlock[]; name?: KeptText; bio?: KeptText };
/** Kept text the server has moved past: `deleted` when its block is no longer on the page. */
export type OlderText = ({ kind: "block" } & KeptBlock & { id: string; deleted: boolean }) | ({ kind: "name" | "bio"; id: string } & KeptText);

const key = (workspace: string, person: string) => `${unsavedPagePrefix}${workspace}:${person}`;
/** One block in one spelling, whatever order or spacing it was stored in. */
const same = (block: BioBlock | null | undefined) => block ? JSON.stringify(bioBlockSchema.safeParse(block).data ?? block) : "";

export function keepUnsaved(workspace: string, person: string, current: BioDefinition, stored: BioDefinition, asked: OlderText[]) {
  const before = new Map(stored.blocks.map((block) => [block.id, block]));
  const waiting = new Set(asked.map((item) => item.id));
  const kept: Kept = { blocks: [
    ...current.blocks.flatMap((block, at) => waiting.has(block.id) || same(before.get(block.id)) === same(block) ? [] : [{ at, block, base: before.get(block.id) ?? null }]),
    ...asked.flatMap((item) => item.kind === "block" ? [{ at: item.at, block: item.block, base: item.base }] : [])] };
  for (const text of ["name", "bio"] as const) {
    const older = asked.find((item) => item.kind === text);
    if (older && older.kind !== "block") kept[text] = { value: older.value, base: older.base };
    else if (current[text] !== stored[text]) kept[text] = { value: current[text], base: stored[text] };
  }
  try {
    if (kept.blocks.length || kept.name || kept.bio) localStorage.setItem(key(workspace, person), JSON.stringify(kept));
    else localStorage.removeItem(key(workspace, person));
  } catch { /* no storage: the page still holds it */ }
}

/** The server's page with what may be put back by itself, and what has to be asked about; null when nothing was kept. */
export function withUnsaved(workspace: string, person: string, server: BioDefinition): { definition: BioDefinition; ids: string[]; asked: OlderText[] } | null {
  let kept: Kept | null;
  try { kept = JSON.parse(localStorage.getItem(key(workspace, person)) ?? "null") as Kept | null; } catch { return null; }
  if (!kept || !Array.isArray(kept.blocks)) return null;
  const blocks = [...server.blocks], ids: string[] = [], asked: OlderText[] = [], definition = { ...server };
  for (const item of kept.blocks) {
    if (typeof item?.block?.id !== "string" || typeof item.block.type !== "string") continue;
    const found = blocks.findIndex((block) => block.id === item.block.id), there = found >= 0 ? blocks[found] : null;
    if (same(there) === same(item.block)) continue;
    if (same(there) !== same(item.base)) { asked.push({ kind: "block", ...item, id: item.block.id, deleted: !there }); continue; }
    if (there) blocks[found] = item.block; else blocks.splice(item.at, 0, item.block);
    ids.push(item.block.id);
  }
  for (const text of ["name", "bio"] as const) {
    const item = kept[text];
    if (typeof item?.value !== "string" || item.value === server[text]) continue;
    if (server[text] === item.base) definition[text] = item.value; else asked.push({ kind: text, id: text, ...item });
  }
  return { definition: { ...definition, blocks }, ids, asked };
}
