/** Harvest-owned composition of shadcn Badge, InputGroup, Popover and Button, no kit code of its own: the computer list header (founder, point 56.2). */
"use client";
import { Check, Search, SlidersHorizontal } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { listSearchLook } from "@/components/list-search-look";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

/**
 * One 52px row: the title and its count on the left; on the right Search, the Filters icon and the add button, 36px high with a 10px radius. A list
 * with nothing to search, filter or sort simply leaves that control out. `name` is the search box's accessible name; the box itself says "Search".
 */
export function DesktopListHeader({ title, count, search, filters, onFilters, filtersOn = false, add, className }: {
  title: string; /** Left out where the whole number is not known (a directory read in pages). */ count?: number; search?: { value: string; onChange: (value: string) => void; name: string; /** What the box says, where "Search" alone would not tell what is searched. */ placeholder?: string };
  /** What the Filters popover holds: sorting, filters and the list's other actions. */ filters?: React.ReactNode; /** Instead of the popover: the button opens the screen's own filter panel, one too long for a popover. */ onFilters?: () => void; filtersOn?: boolean;
  /** The list's add button, with its words. */ add?: React.ReactNode; className?: string;
}) {
  const t = useTranslations("ListHeader"), format = useFormatter();
  return <div className={cn("flex min-h-[52px] items-center gap-2", className)} data-density="comfortable" data-list-head="">
    <div className="me-auto flex shrink-0 items-center gap-2.5"><h1 className="text-page-title font-semibold tracking-tight">{title}</h1>{count !== undefined && <Badge variant="secondary" className="rounded-md tabular-nums">{format.number(count, "integer")}</Badge>}</div>
    {search && <InputGroup className={cn("h-9 w-72 min-w-36 rounded-[10px]", listSearchLook)}><InputGroupAddon><Search aria-hidden="true" /></InputGroupAddon>
      <InputGroupInput type="search" value={search.value} onChange={(event) => search.onChange(event.target.value)} placeholder={search.placeholder ?? t("search")} aria-label={search.name.replace(/…$/, "")} /></InputGroup>}
    {onFilters && <Button type="button" variant="outline" size="icon" aria-label={t("filters")} data-active={filtersOn} onClick={onFilters} className="rounded-[10px] data-[active=true]:border-primary data-[active=true]:bg-accent"><SlidersHorizontal aria-hidden="true" /></Button>}
    {filters && <Popover><PopoverTrigger asChild><Button type="button" variant="outline" size="icon" aria-label={t("filters")} data-active={filtersOn} className="rounded-[10px] data-[active=true]:border-primary data-[active=true]:bg-accent"><SlidersHorizontal aria-hidden="true" /></Button></PopoverTrigger>
      <PopoverContent aria-label={t("filters")} align="end" className="flex w-60 flex-col gap-0.5 p-1.5">{filters}</PopoverContent></Popover>}
    {add && <div className="contents [&_[data-button]]:rounded-[10px]">{add}</div>}
  </div>;
}

/** A sort (or other single) choice inside the Filters popover. */
export function ListChoices<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly { id: T; label: string }[]; onChange: (id: T) => void }) {
  return <>
    <p className="px-2 pt-1 text-xs text-muted-foreground">{label}</p>
    {options.map((option) => <Button key={option.id} type="button" variant="ghost" aria-pressed={value === option.id} className="justify-start" onClick={() => onChange(option.id)}>
      <Check aria-hidden="true" className={value === option.id ? undefined : "invisible"} />{option.label}</Button>)}
  </>;
}
