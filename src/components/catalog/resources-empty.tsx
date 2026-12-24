/** Harvest-owned use of the shared EmptyState. */
import { EmptyState } from "@/components/empty-state";

/** No course resources yet: a section inside a page, so the files drawing at its small size and one line. */
export function ResourcesEmpty({ title }: { title: string }) {
  return <div data-resources-empty=""><EmptyState illustration="emptyFiles" size="compact" title={title} /></div>;
}
