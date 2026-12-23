/** Derived from Shadcn UI Kit item empty-state15 (premium), registry retrieved 2026-12-11, approved 2026-12-11 (Docs import from a drive). Local changes: docs/ui-sources.md. */
import { FilePlus2, FileText, Upload } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";

/** The empty Docs list: Create and Import side by side. The labels come from the caller; Import is left out when the person cannot import. */
export function DocsEmpty({ title, description, createLabel, importLabel, onCreate, onImport }: {
  title: string; description: string; createLabel: string; importLabel: string; onCreate: () => void; onImport?: () => void;
}) {
  return (
    <section className="w-full" data-docs-empty="">
      <Empty className="min-h-[240px] border border-dashed max-lg:border-0 p-6 md:p-12">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <FileText aria-hidden="true" />
          </EmptyMedia>
          <EmptyTitle className="text-base font-semibold">
            {title}
          </EmptyTitle>
          <EmptyDescription>
            {description}
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent className="flex-row flex-wrap justify-center gap-2">
          <Button type="button" size="sm" className="max-lg:min-h-11" onClick={onCreate}><FilePlus2 aria-hidden="true" />{createLabel}</Button>
          {onImport && <Button type="button" size="sm" variant="outline" className="max-lg:min-h-11" onClick={onImport}>
            <Upload aria-hidden="true" />{importLabel}
          </Button>}
        </EmptyContent>
      </Empty>
    </section>
  );
}
