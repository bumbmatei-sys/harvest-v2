"use client";

import Link from "next/link";
import { Check, ChevronUp, LayoutGrid } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { CompactGroup } from "@/lib/compact-phone-navigation";
import type { useCompactPhoneNavigation } from "./use-compact-phone-navigation";
import { PhoneSheet, PhoneSheetContent, PhoneSheetTrigger } from "./phone-sheet";
import { PhoneCreateMenu } from "./create-menu";

type Model = ReturnType<typeof useCompactPhoneNavigation>;
type Labels = {
  navigation: string;
  apps: string;
  close: string;
  edit: string;
  done: string;
  group: (group: CompactGroup) => string;
};

/** Place in the existing phone dock slot. The shell shares this model with Home and the page picker.
 * PhoneSheet owns focus and dismissal. The existing PhoneCreateMenu owns its own modal and search.
 */
export function CompactPhoneDock({ model, labels }: { model: Model; labels: Labels }) {
  if (!model.dock) return null;
  const editing = model.overlay === "edit";
  const expanded = editing || model.overlay === "apps";
  const Selected = model.selected?.target.icon ?? LayoutGrid;
  const groups = editing ? [...model.fixed, ...model.tools] : model.tools;
  const cell = "h-auto min-h-11 min-w-11 flex-1 rounded-full px-1 aria-[current=page]:bg-accent";
  const tile = "h-auto min-h-11 min-w-0 flex-col gap-1 whitespace-normal px-1 py-2 text-xs aria-pressed:bg-accent aria-[current=page]:bg-accent";
  return <div className="pointer-events-auto flex items-center gap-2 lg:hidden">
    <nav aria-label={labels.navigation} className="flex min-w-0 flex-1 rounded-full border bg-card p-1 shadow-sm">
      {model.fixed.map(group => {
        const Icon = group.target.icon;
        return <Button key={group.id} asChild variant="ghost" className={cell}>
          <Link href={group.target.href} prefetch={false} aria-label={labels.group(group)}
            aria-current={model.active === group.id ? "page" : undefined}>
            <Icon aria-hidden="true" />
          </Link>
        </Button>;
      })}
      {model.tools.length > 0 && <PhoneSheet open={expanded}
        onOpenChange={open => model.dispatch(open ? "apps" : "dismiss")}>
        <PhoneSheetTrigger asChild>
          <Button variant="ghost" className={cell} aria-current={model.current ? "page" : undefined}
            aria-label={[labels.apps, model.selected && labels.group(model.selected)].filter(Boolean).join(", ")}>
            <Selected aria-hidden="true" /><ChevronUp aria-hidden="true" className="size-3" />
          </Button>
        </PhoneSheetTrigger>
        <PhoneSheetContent title={labels.apps} closeLabel={labels.close}>
          <Button variant="ghost" className="min-h-11" disabled={!model.ready}
            onClick={() => model.dispatch("edit")}>{editing ? labels.done : labels.edit}</Button>
          <div className="grid grid-cols-3 gap-2 min-[390px]:grid-cols-4">
            {groups.map(group => {
              const Icon = group.target.icon;
              const pinned = model.favorites.some(item => item.id === group.id);
              const body = <><Icon aria-hidden="true" /><span className="[overflow-wrap:anywhere]">{labels.group(group)}</span></>;
              return editing
                ? <Button key={group.id} variant="ghost" className={tile} aria-pressed={pinned}
                    onClick={() => model.toggleFavorite(group.id)}>{body}{pinned && <Check aria-hidden="true" />}</Button>
                : <Button key={group.id} variant="ghost" asChild className={tile}>
                    <Link href={group.target.href} prefetch={false} onClick={() => model.dispatch("dismiss")}
                      aria-current={model.active === group.id ? "page" : undefined}>{body}</Link>
                  </Button>;
            })}
          </div>
        </PhoneSheetContent>
      </PhoneSheet>}
    </nav>
    {model.create.length > 0 && <PhoneCreateMenu groups={model.create} />}
  </div>;
}

/** Mount under the screen title instead of duplicating the old cross-section pills.
 * This only links between pages. Record-level filters and detail tabs stay with their owner.
 */
export function CompactPhonePages({ model, labels, pageLabel }: {
  model: Model;
  labels: Labels;
  pageLabel: (item: CompactGroup["target"]) => string;
}) {
  const active = [...model.fixed, ...model.tools].find(group => group.id === model.active);
  if (!model.dock || !active || active.pages.length < 2) return null;
  // Discover and Home both link to the same community filter. Prefer the active label.
  const pages = new Map<string, CompactGroup["target"]>();
  for (const item of active.pages) {
    if (!pages.has(item.href) || item.active) pages.set(item.href, item);
  }
  if (pages.size < 2) return null;
  return <nav className="flex gap-2 overflow-x-auto px-3 lg:hidden" aria-label={labels.group(active)}>
    {Array.from(pages.values()).map(item => <Button asChild key={item.id} variant={item.active ? "secondary" : "ghost"}
      className="min-h-11 shrink-0 rounded-full">
      <Link href={item.href} prefetch={false} aria-current={item.active ? "page" : undefined}>
        {pageLabel(item)}
      </Link>
    </Button>)}
  </nav>;
}
