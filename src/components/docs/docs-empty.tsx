/** Derived from Shadcn UI Kit item empty-state15 (premium), registry retrieved 2026-12-11, approved 2026-12-11 (Docs import from a drive). Local changes: docs/ui-sources.md. */
import { FilePlus2, Upload } from "lucide-react";

import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";

/** The empty Docs list: Create and Import side by side. The labels come from the caller; Import is left out when the person cannot import. */
export function DocsEmpty({ title, description, createLabel, importLabel, onCreate, onImport }: {
  title: string; description: string; createLabel: string; importLabel: string; onCreate: () => void; onImport?: () => void;
}) {
  return (
    <section className="w-full" data-docs-empty="">
      <EmptyState illustration="emptyFiles" title={title} description={description}
        action={<Button type="button" size="sm" className="max-lg:min-h-11" onClick={onCreate}><FilePlus2 aria-hidden="true" />{createLabel}</Button>}
        secondary={onImport && <Button type="button" size="sm" variant="outline" className="max-lg:min-h-11" onClick={onImport}><Upload aria-hidden="true" />{importLabel}</Button>} />
    </section>
  );
}
