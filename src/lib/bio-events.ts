import type { BioEventCard } from "./link-in-bio";

/**
 * The events a block shows: the next three, or the chosen ones still listed, in the owner's order. A repeating series is one entry, at its next date (the
 * list given is already so, here and behind "See all"), and a choice of one of its other dates follows it. One rule for the public page and the editor.
 */
export function pickedEvents(block: { mode: "latest" | "chosen"; slugs: readonly string[] }, listed: readonly BioEventCard[]): BioEventCard[] {
  if (block.mode !== "chosen") return listed.slice(0, 3);
  return [...new Set(block.slugs.flatMap((slug) => listed.find((event) => event.slug === slug || event.was?.includes(slug)) ?? []))];
}
