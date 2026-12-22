/** Harvest-owned: no kit code of its own. On a phone the row menu opens in the shared PhoneDrawer (drawer1, approved 4 Dec 2026), the rows styled as the doc menu's drawer (doc-menu.tsx); from 1024px it stays the dropdown menu (dropdown-menu3 pattern). Notes: docs/ui-sources.md. */
"use client";
import { Fragment, useState } from "react";
import { MoreHorizontal, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { PhoneDrawer } from "@/components/phone-drawer";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";

export type DocRowAction = { id: string; icon: LucideIcon; label: string; onSelect: () => void; danger?: boolean; separated?: boolean };

const itemClass = "flex min-h-11 w-full items-center gap-3 rounded-md px-3 text-start text-sm outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50";

/** The ⋯ menu of one row in the Docs list (open, rename, duplicate, move, archive, trash or restore): the same actions on every screen size. */
export function DocRowMenu({ label, title, actions }: { label: string; title: string; actions: readonly DocRowAction[] }) {
  const phone = useIsMobile(), [open, setOpen] = useState(false);
  const trigger = <Button type="button" variant="ghost" size="icon" className="size-11 lg:size-8" aria-label={label} onClick={phone ? () => setOpen(true) : undefined}><MoreHorizontal aria-hidden="true" /></Button>;
  if (phone) return <>{trigger}
    <PhoneDrawer fit open={open} onOpenChange={setOpen} title={title} data-doc-row-menu="">
      <div className="flex flex-col p-3 pt-0 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        {actions.map(({ id, icon: Icon, label: text, onSelect, danger, separated }) => <div key={id} className={cn(separated && "mt-1 border-t pt-1")}>
          <button type="button" className={cn(itemClass, danger && "text-destructive")} onClick={() => { setOpen(false); onSelect(); }}><Icon className={cn("size-4", !danger && "text-muted-foreground")} aria-hidden="true" />{text}</button>
        </div>)}
      </div>
    </PhoneDrawer></>;
  return <DropdownMenu><DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
    <DropdownMenuContent align="end">
      {actions.map(({ id, icon: Icon, label: text, onSelect, danger, separated }) => <Fragment key={id}>
        {separated && <DropdownMenuSeparator />}
        <DropdownMenuItem className="min-h-11" variant={danger ? "destructive" : undefined} onSelect={onSelect}><Icon aria-hidden="true" />{text}</DropdownMenuItem>
      </Fragment>)}
    </DropdownMenuContent></DropdownMenu>;
}
