/** Derived from Shadcn UI Kit item empty-state11 (premium), registry retrieved 2026-12-06, approved 2026-12-06 (Courses and products: cover, attachments, resources). The layout is the shared CardsEmptyState since 9 Dec; local changes: docs/ui-sources.md. */
import { File } from "lucide-react";
import { CardsEmptyState } from "@/components/cards-empty-state";

const cards = [
  { icon: File, label: "PDF", badge: "bg-accent-blue-soft text-accent-blue" },
  { icon: File, label: "TXT", badge: "bg-accent-rose-soft text-accent-rose" },
  { icon: File, label: "IMG", badge: "bg-accent-sage-soft text-accent-sage" },
] as const;

/** No course resources yet: the kit's faded grid with three tilted file cards and one line (no search term or action: nothing to clear). */
export function ResourcesEmpty({ title }: { title: string }) {
  return <CardsEmptyState cards={cards} title={title} data-resources-empty="" />;
}
