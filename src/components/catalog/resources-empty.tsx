/** Harvest-owned use of the shared EmptyState. */
import { FileText } from "lucide-react";
import { EmptyState } from "@/components/empty-state";

/** No course resources yet: a section inside a page, so the shared tile and one line. */
export function ResourcesEmpty({ title }: { title: string }) {
  return <div data-resources-empty=""><EmptyState icon={FileText} size="compact" title={title} /></div>;
}
