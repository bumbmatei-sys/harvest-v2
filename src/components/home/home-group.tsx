"use client";
import * as React from "react";
import Link from "next/link";
import { ChevronDown, ChevronRight, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { phoneAppPresentation } from "@/lib/phone-apps";
import { AppTile } from "@/components/phone-nav/app-dock";
import type { AppIcon } from "@/lib/phone-icons";
import { Progress } from "@/components/ui/progress";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";

/**
 * The Home's collapsible group (the founder's navigation reference, UI rework R2): a 44px header (chevron and name, an optional + at the end) over a
 * list that folds away. Shared by the ministry and the personal Home. The open state is the caller's, so the page can remember it per person.
 */
export function HomeGroup({ id, title, open, onOpenChange, action, className, children }: { id: string; title: string; open: boolean; onOpenChange: (open: boolean) => void;
  action?: { label: string; href?: string; onClick?: () => void }; className?: string; children: React.ReactNode }) {
  const headId = `home-group-${id}`;
  const button = "-me-[13px] text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 flex size-11 items-center justify-center rounded-xl outline-none focus-visible:ring-[3px]";
  return (
    <Collapsible open={open} onOpenChange={onOpenChange} asChild>
      <section data-home-group={id} aria-labelledby={headId} className={cn("-mx-4 border-t border-[var(--hv-row-line)] px-[15px] py-1.5", className)}>
        <div className="flex min-h-11 items-center gap-1.5">
          <h2 id={headId} className="flex min-w-0 flex-1">
            <CollapsibleTrigger className="text-muted-foreground flex min-h-11 flex-1 items-center gap-1.5 text-start text-[13px] font-[550] outline-none focus-visible:underline">
              {title}
              {open ? <ChevronDown aria-hidden="true" className="size-3.5" /> : <ChevronRight aria-hidden="true" className="size-3.5 rtl:rotate-180" />}
            </CollapsibleTrigger>
          </h2>
          {action && (action.href ? <Link href={action.href} aria-label={action.label} className={button}><Plus aria-hidden="true" className="size-[18px]" /></Link>
            : <button type="button" aria-label={action.label} onClick={action.onClick} className={button}><Plus aria-hidden="true" className="size-[18px]" /></button>)}
        </div>
        <CollapsibleContent>{children}</CollapsibleContent>
      </section>
    </Collapsible>
  );
}

/** One 48px Home row: a leading element, a title over a short line, and an end element (a time, a percentage, a tag, or a chevron). */
export function HomeLine({ href, title, subtitle, left, end, chevron = true, strike, progress }: { href: string; title: string; subtitle?: string; left?: React.ReactNode; end?: React.ReactNode;
  chevron?: boolean; strike?: boolean; /** A real share done, 0 to 100, as a thin line under the words; the number is said at the end. */ progress?: number }) {
  return (
    <Link href={href} className="hover:bg-muted/40 flex min-h-12 w-full items-center gap-[11px] py-2 outline-none focus-visible:bg-muted/50">
      {left}
      <span className="min-w-0 flex-1">
        <span className={cn("block truncate text-sm font-[480] leading-[1.4]", strike && "text-muted-foreground line-through")}>{title}</span>
        {subtitle && <span className="text-muted-foreground mt-[3px] block truncate text-xs leading-[1.4]">{subtitle}</span>}
        {progress !== undefined && <Progress value={progress} aria-hidden="true" data-home-progress="" className="mt-1.5 h-1" />}
      </span>
      {(end || chevron) && <span className="text-muted-foreground flex shrink-0 items-center gap-1.5 text-xs">{end}{chevron && <ChevronRight aria-hidden="true" className="size-[15px] rtl:rotate-180" />}</span>}
    </Link>
  );
}

/** The reference's app tile: the shared coloured app tile (`AppTile`, the tone's `--hv-tile-*` colour and a white icon) at the Home's three sizes. `soft` is the drawer's tint, for favorites. */
export function HomeTile({ app, size = "md", soft, icon }: { app: string; size?: "sm" | "md" | "lg"; soft?: boolean; icon?: AppIcon }) {
  const look = phoneAppPresentation(app);
  return <AppTile app={{ ...look, icon: icon ?? look.icon }} soft={soft} className={size === "lg" ? "size-10 rounded-xl [&>svg]:size-5" : size === "sm" ? "size-6 rounded-[7px] [&>svg]:size-3.5" : undefined} />;
}
