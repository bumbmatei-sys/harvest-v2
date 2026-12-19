"use client";
import * as React from "react";
import Link from "next/link";
import { ChevronDown, ChevronRight, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { sectionAccent, sectionAccentClasses } from "@/lib/navigation";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";

/**
 * The Home's collapsible group (the founder's navigation reference, UI rework R2): a 44px header (chevron and name, an optional + at the end) over a
 * list that folds away. Shared by the ministry and the personal Home. The open state is the caller's, so the page can remember it per person.
 */
export function HomeGroup({ id, title, open, onOpenChange, action, children }: { id: string; title: string; open: boolean; onOpenChange: (open: boolean) => void;
  action?: { label: string; href?: string; onClick?: () => void }; children: React.ReactNode }) {
  const headId = `home-group-${id}`;
  const button = "text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 flex size-11 items-center justify-center rounded-xl outline-none focus-visible:ring-[3px]";
  return (
    <Collapsible open={open} onOpenChange={onOpenChange} asChild>
      <section data-home-group={id} aria-labelledby={headId} className="border-t border-[var(--hv-row-line)] py-1.5">
        <div className="flex min-h-11 items-center gap-1.5">
          <CollapsibleTrigger className="text-muted-foreground flex min-h-11 flex-1 items-center gap-1.5 text-start text-[13px] font-[550] outline-none focus-visible:underline">
            <h2 id={headId} className="text-[13px] font-[550]">{title}</h2>
            {open ? <ChevronDown aria-hidden="true" className="size-4" /> : <ChevronRight aria-hidden="true" className="size-4 rtl:rotate-180" />}
          </CollapsibleTrigger>
          {action && (action.href ? <Link href={action.href} aria-label={action.label} className={button}><Plus aria-hidden="true" className="size-[18px]" /></Link>
            : <button type="button" aria-label={action.label} onClick={action.onClick} className={button}><Plus aria-hidden="true" className="size-[18px]" /></button>)}
        </div>
        <CollapsibleContent>{children}</CollapsibleContent>
      </section>
    </Collapsible>
  );
}

/** One 48px Home row: a leading element, a title over a short line, and an end element (a time, a percentage, a tag, or a chevron). */
export function HomeLine({ href, title, subtitle, left, end, chevron = true, strike }: { href: string; title: string; subtitle?: string; left?: React.ReactNode; end?: React.ReactNode;
  chevron?: boolean; strike?: boolean }) {
  return (
    <Link href={href} className="hover:bg-muted/40 flex min-h-12 w-full items-center gap-[11px] py-2 outline-none focus-visible:bg-muted/50">
      {left}
      <span className="min-w-0 flex-1">
        <span className={cn("block truncate text-sm font-[480] leading-[1.4]", strike && "text-muted-foreground line-through")}>{title}</span>
        {subtitle && <span className="text-muted-foreground mt-[3px] block truncate text-xs leading-[1.4]">{subtitle}</span>}
      </span>
      {(end || chevron) && <span className="text-muted-foreground flex shrink-0 items-center gap-1.5 text-xs">{end}{chevron && <ChevronRight aria-hidden="true" className="size-[15px] rtl:rotate-180" />}</span>}
    </Link>
  );
}

/** The reference's app tile: a rounded square holding an icon, tinted with one of the section accents (theme tokens, so every theme paints it). `tone` picks the accent. */
export function HomeTile({ icon: Icon, tone, size = "md" }: { icon: React.ComponentType<{ className?: string; "aria-hidden"?: "true" }>; tone: number; size?: "sm" | "md" | "lg" }) {
  const box = size === "lg" ? "size-10 rounded-xl" : size === "sm" ? "size-6 rounded-[7px]" : "size-8 rounded-[9px]";
  const accent = sectionAccentClasses[sectionAccent(tone)];
  return <span aria-hidden="true" className={cn("flex shrink-0 items-center justify-center", accent.soft, box)}>
    <Icon aria-hidden="true" className={cn(accent.icon, size === "sm" ? "size-3.5" : size === "lg" ? "size-5" : "size-4")} /></span>;
}
