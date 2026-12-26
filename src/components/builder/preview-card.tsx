/** Harvest-owned: the one shape of an editor's preview on a computer. A rounded card with a soft shadow, the cover with a place for one chip, a round sheet over it, no phone frame; what is long scrolls inside. It knows nothing about what is previewed. */
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

/** The card's own edge, for a preview that draws its own cover (the public page). */
export const previewFrame = "overflow-hidden rounded-[32px] border border-border bg-background shadow-soft";

export function PreviewCard({ cover, chip, framed = true, footer, className, children, ...props }: Omit<ComponentProps<"div">, "children"> & {
  /** The picture on top, at the height the editor wants. */ cover: ReactNode;
  /** One short word over the picture. */ chip?: ReactNode;
  /** False where the same content is the whole page or a drawer: the sheet without the card around it. */ framed?: boolean;
  /** Held at the bottom of the card, however short the content is. */ footer?: ReactNode;
  children: ReactNode;
}) {
  return <div className={cn(framed && "max-h-[calc(100dvh-8rem)] w-full max-w-[344px] overflow-x-hidden overflow-y-auto rounded-[32px] border border-border bg-background shadow-soft outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50", footer && "flex flex-col", className)} tabIndex={framed ? 0 : undefined} data-preview-card={framed || undefined}>
    <div className="grid min-w-0 gap-3" {...props}>
      <div className="relative -mb-9">{cover}{chip && <span className="absolute end-3 bottom-9 rounded-full bg-card/90 px-3 py-1 text-xs font-semibold">{chip}</span>}</div>
      <div className="relative grid min-w-0 content-start gap-3 rounded-t-[25px] bg-background px-4 pt-5">{children}</div>
    </div>
    {footer && <div className="sticky bottom-0 mt-auto shrink-0 bg-background px-4 pt-3 pb-4">{footer}</div>}
  </div>;
}
