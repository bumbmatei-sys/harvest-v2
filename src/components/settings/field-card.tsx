import { useId, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * The Settings reference's form group (docs/design/reference/settings/settings-reference.html): a small muted heading over one rounded card whose fields are
 * divided rows, each with its label above the value. The whole row is the tap area (the label stretches over it; the control sits above to take its own taps).
 */
export function FieldCard({ title, children, className }: { title?: string; children: ReactNode; className?: string }) {
  const heading = useId();
  return <section aria-labelledby={title ? heading : undefined} className={cn("flex flex-col gap-2", className)}>
    {title && <h3 id={heading} className="px-1 text-xs font-medium text-muted-foreground">{title}</h3>}
    <div className="overflow-hidden rounded-xl border bg-card shadow-soft [&>*+*]:border-t">{children}</div>
  </section>;
}

/** One divided row of a FieldCard: the label above, the control below. `control` receives the id to put on the input. */
export function CardField({ label, children }: { label: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return <div className="relative min-h-14 px-4 py-2.5 focus-within:bg-muted/40">
    <label htmlFor={id} className="block text-xs font-medium text-muted-foreground after:absolute after:inset-0 after:content-['']">{label}</label>
    <div className="relative z-10">{children(id)}</div>
  </div>;
}
/** Borderless control styling for the inside of a CardField. */
export const cardControl = "h-auto min-h-7 w-full rounded-none border-0 bg-transparent p-0 text-base shadow-none outline-none focus-visible:ring-0 dark:bg-transparent md:text-sm";
