import type { BioEventCard } from "./link-in-bio";

/**
 * The events a block shows: the next three, a repeating series only once with its next date, or the chosen ones still listed, in the owner's order.
 * One rule for the public page and the editor. (The "See all" page shows a repeating series once too.)
 */
export function pickedEvents(block: { mode: "latest" | "chosen"; slugs: readonly string[] }, listed: readonly BioEventCard[]): BioEventCard[] {
  return block.mode === "chosen" ? block.slugs.flatMap((slug) => listed.find((event) => event.slug === slug) ?? []) : listed.filter((event, at) => !event.series || listed.findIndex((other) => other.series === event.series) === at).slice(0, 3);
}
