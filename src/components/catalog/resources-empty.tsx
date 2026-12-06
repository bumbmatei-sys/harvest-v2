/** Derived from Shadcn UI Kit item empty-state11 (premium), registry retrieved 2026-12-06, approved 2026-12-06 (Courses and products: cover, attachments, resources). Local changes: docs/ui-sources.md. */
import { File } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import {
  Empty,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { cn } from "@/lib/utils";

const files = [
  {
    label: "PDF",
    badge: "bg-accent-blue-soft text-accent-blue",
    className: "-rotate-12 translate-y-2",
  },
  { label: "TXT", badge: "bg-accent-rose-soft text-accent-rose", className: "z-10" },
  {
    label: "IMG",
    badge: "bg-accent-sage-soft text-accent-sage",
    className: "rotate-12 translate-y-2",
  },
] as const;

/** No course resources yet: the kit's faded grid with three tilted file cards and one line (no search term or action: nothing to clear). */
export function ResourcesEmpty({ title }: { title: string }) {
  return (
    <section className="relative w-full overflow-hidden rounded-lg border px-4 py-12" data-resources-empty="">
      <div aria-hidden="true" className="absolute inset-0 bg-[linear-gradient(to_right,var(--border)_1px,transparent_1px),linear-gradient(to_bottom,var(--border)_1px,transparent_1px)] mask-radial-from-10% mask-radial-to-70% bg-size-[40px_40px]" />
      <Empty className="relative p-0">
        <EmptyMedia aria-hidden="true" className="mb-6 -space-x-3">
          {files.map((file) => (
            <div
              key={file.label}
              className={cn(
                "bg-card flex size-20 items-center justify-center rounded-2xl border shadow-lg",
                file.className,
              )}
            >
              <div className="relative">
                <File
                  className="text-muted-foreground/50 size-10"
                  strokeWidth={1.5}
                />
                <Badge
                  className={cn(
                    "absolute -bottom-1 -left-2 h-4 rounded-sm px-1 text-[10px] font-semibold",
                    file.badge,
                  )}
                >
                  {file.label}
                </Badge>
              </div>
            </div>
          ))}
        </EmptyMedia>
        <EmptyHeader>
          <EmptyTitle className="font-semibold">{title}</EmptyTitle>
        </EmptyHeader>
      </Empty>
    </section>
  );
}
