/** The order of a page's blocks tab by tab. The page keeps one list; a tab shows its own blocks in the order they stand in it. */
type Placed = { id: string; tab: string };

/** One place up (-1) or down (1) among the blocks of the same tab. */
export function moveInTab<B extends Placed>(blocks: readonly B[], id: string, by: number): B[] {
  const block = blocks.find((item) => item.id === id);
  if (!block) return [...blocks];
  const siblings = blocks.filter((item) => item.tab === block.tab);
  const other = siblings[siblings.indexOf(block) + by];
  if (!other) return [...blocks];
  const rest = blocks.filter((item) => item !== block), at = rest.indexOf(other);
  rest.splice(by > 0 ? at + 1 : at, 0, block);
  return rest;
}

/** Onto a tab, before the named block of that tab, or after its last one. */
export function placeInTab<B extends Placed>(blocks: readonly B[], id: string, tab: string, before: string | null): B[] {
  const block = blocks.find((item) => item.id === id);
  if (!block || before === id) return [...blocks];
  const rest = blocks.filter((item) => item !== block);
  const named = before === null ? -1 : rest.findIndex((item) => item.id === before);
  const last = rest.reduce((found, item, index) => item.tab === tab ? index : found, -1);
  rest.splice(named >= 0 ? named : last >= 0 ? last + 1 : rest.length, 0, block.tab === tab ? block : { ...block, tab });
  return rest;
}
