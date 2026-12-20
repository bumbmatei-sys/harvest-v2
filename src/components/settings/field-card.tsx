import { useId, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * The Settings reference's form group (docs/design/reference/settings/settings-reference.html): a small muted heading over one rounded card whose fields are
 * divided rows, each with its label above the value (settings.css). The whole row is the tap area: the label stretches over it and the control sits above to take its own taps.
 */
export function FieldCard({ title, children, className }: { title?: string; children: ReactNode; className?: string }) {
  const heading = useId();
  return <section aria-labelledby={title ? heading : undefined} className={cn("st-group", className)}>
    {title && <h3 id={heading} className="st-group-title">{title}</h3>}
    <div className="st-card">{children}</div>
  </section>;
}

/** One divided row of a FieldCard. `children` receives the id to put on the control. */
export function CardField({ label, children }: { label: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return <div className="st-field"><label htmlFor={id}>{label}</label><div className="st-field-control">{children(id)}</div></div>;
}
/** The reference styles the controls of a CardField itself (settings.css); nothing to add. */
export const cardControl = "";
