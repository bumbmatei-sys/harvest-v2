import type { BioEventCard } from "./link-in-bio";

/** The events a block shows: the next three, or the chosen ones still listed, in the owner's order. One rule for the public page and the editor. */
export function pickedEvents(block: { mode: "latest" | "chosen"; slugs: readonly string[] }, listed: readonly BioEventCard[]): BioEventCard[] {
  return block.mode === "chosen" ? block.slugs.flatMap((slug) => listed.find((event) => event.slug === slug) ?? []) : listed.slice(0, 3);
}
