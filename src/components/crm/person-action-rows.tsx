"use client";
import { ChevronRight, type LucideIcon } from "lucide-react";
import { Item, ItemContent, ItemDescription, ItemMedia, ItemTitle } from "@/components/ui/item";

export type PersonAction = { id: string; icon: LucideIcon; title: string; note: string } & ({ onSelect: () => void } | { href: string });

/** The person's action rows (navigation reference `person()`): icon, title and one line, divided, each a button or a link such as `mailto:`. */
export function PersonActionRows({ actions, className }: { actions: readonly PersonAction[]; className?: string }) {
  return <div role="list" className={className}>
    {actions.map((action) => {
      const body = <>
        <ItemMedia className="self-center! translate-y-0!"><action.icon className="size-5" aria-hidden="true" /></ItemMedia>
        <ItemContent className="gap-0"><ItemTitle>{action.title}</ItemTitle><ItemDescription className="text-xs">{action.note}</ItemDescription></ItemContent>
        <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      </>;
      return <div key={action.id} role="listitem" className="border-b last:border-b-0">
        <Item asChild size="sm" className="min-h-14 w-full flex-nowrap rounded-none px-0 py-2 text-start">
          {"href" in action ? <a href={action.href} data-person-action={action.id}>{body}</a> : <button type="button" data-person-action={action.id} onClick={action.onSelect}>{body}</button>}
        </Item>
      </div>;
    })}
  </div>;
}
