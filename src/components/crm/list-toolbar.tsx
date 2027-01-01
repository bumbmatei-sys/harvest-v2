/** Derived from Shadcn UI Kit item tables19 (premium), registry retrieved 2026-12-17, approved 2026-11-16 (People screen layout). Local changes: docs/ui-sources.md. */
"use client";
import { useTranslations } from "next-intl";
import { useNarrow } from "@/components/phone-nav/narrow";
import type { ContactKind } from "@/lib/contact-kinds";
import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowDownUp, ArrowUp, Check, Search, Star, X } from "lucide-react";
import { valuelessOperands, type Filter, type ObjectType, type SourceRule } from "@/lib/crm-fields";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { ColumnsMenu } from "./columns-menu";
import { FilterBuilder, type FieldMeta, type FilterTarget } from "./filter-builder";
import { cn } from "@/lib/utils";
import { useListState } from "./list-state";
import { ListTabs, PeopleChips, ViewChips, ViewMenu, type ViewSummary } from "./view-menu";
import { isChipFilter, peopleChips, type PeopleTag } from "@/lib/people-chips";
import { PhoneSheetClose, PhoneSheetCheck, phoneSheetOption } from "@/components/phone-nav/phone-sheet";
import { phoneListFlat, phoneListSlot } from "@/components/phone-nav/phone-list-head";

/** One look for the search box of a list on the computer (review of #1287). */
export const listSearchLook = "border-transparent bg-muted";

export function ListToolbar({ tenantId, objectType, fields, sorts, columns, visibleColumns, related, views, currentView, modified, writable, searchLabel, searchPlaceholder, phoneSearchPlaceholder, sourceAccess = false, leading, peopleTags, peopleKinds, followUps, phoneCount, menuActions }: {
  tenantId: string; objectType: ObjectType; fields: FieldMeta[]; sorts: { value: string; label: string }[]; sourceAccess?: boolean; /** A lens (newsletter Audience) puts its actions on the view bar line, right aligned; its filter then sits beside the search and Sort and Columns stay right. */ leading?: React.ReactNode;
  /** The People list (founder, 4 Dec 2026): the phone chip row shows All, these tags and Starred instead of the saved views. */ peopleTags?: readonly PeopleTag[]; /** The kinds somebody has: each gets a chip. */ peopleKinds?: readonly ContactKind[]; /** R4: the People chips include Follow-ups (members who work follow-ups). */ followUps?: boolean;
  columns: { key: string; label: string }[]; visibleColumns: string[]; related: Record<string, string>;
  views: ViewSummary[]; currentView: ViewSummary; modified: boolean; writable: boolean; searchLabel: string; searchPlaceholder: string; /** A short placeholder for the phone list (founder, 3 Dec 2026). */ phoneSearchPlaceholder?: string;
  /** The phone count line ("40 people"), shown at the end of the chip row (People list, 17 Dec 2026). */ phoneCount?: React.ReactNode;
  /** Desktop: the list's import and export actions, shown in Filters. */ menuActions?: React.ReactNode;
}) {
  const t = useTranslations("Crm");
  const { state, navigate } = useListState();
  const narrow = useNarrow();
  const [query, setQuery] = useState(state.q), [seen, setSeen] = useState(state.q), [sent, setSent] = useState(state.q);
  // Phones (below md): the search starts as an icon in the toolbar row and opens as a full-width field on the line below (it never squeezes).
  const [searchOpen, setSearchOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const searchShown = searchOpen || query !== "";
  // An address that answers what was typed a moment ago must not take back what has been typed since.
  if (state.q !== seen) { setSeen(state.q); if (state.q !== sent) { setQuery(state.q); setSent(state.q); } }
  // On a phone the list follows the typing, as the other phone lists do; on a computer Enter searches.
  const search = (value: string, replace?: boolean) => { setSent(value); navigate({ q: value }, { replace }); };
  useEffect(() => {
    const value = query.trim();
    if (!narrow || value === sent) return;
    const timer = window.setTimeout(() => search(value, true), 300);
    return () => window.clearTimeout(timer);
    // `search` is made anew each time; only the typed words start the wait.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, narrow, sent]);
  const [filterOpen, setFilterOpen] = useState(false), [editing, setEditing] = useState<FilterTarget>(null);
  const [names, setNames] = useState<Record<string, string>>({});
  function chipText(filter: Filter, draftNames: Record<string, string> = {}) {
    const field = fields.find((item) => item.key === filter.field);
    const values = Array.isArray(filter.value) ? filter.value : filter.value === null ? [] : [filter.value];
    const shown = values.map((value) => field?.options?.find((option) => option.value === value)?.label
      ?? (field?.type === "relation" ? related[value] ?? draftNames[value] ?? names[value] ?? t("unavailableRecord") : field?.type === "boolean" ? t(value === "true" ? "yes" : "no") : value)).join(", ");
    const op = t(`operands.${filter.op}`);
    return valuelessOperands.includes(filter.op) ? t("filterChipNoValue", { field: field?.label ?? filter.field, op }) : t("filterChipText", { field: field?.label ?? filter.field, op, value: shown });
  }
  function sourceChipText(rule: SourceRule, draftNames: Record<string, string> = {}) {
    const name = (id: string) => related[id] ?? draftNames[id] ?? names[id] ?? t("sourceFilters.unavailable");
    const conditions = [
      rule.kinds.map((kind) => t(`sourceHistory.${kind}`)).join(", "),
      ...[...rule.campaigns, ...rule.links, ...rule.forms].map(name),
      rule.route ? t(`sourceHistory.${rule.route}`) : "",
      rule.from ? t("sourceFilters.fromChip", { date: rule.from }) : "", rule.to ? t("sourceFilters.toChip", { date: rule.to }) : "",
    ].filter(Boolean).join(" · ");
    const values = { mode: t(`sourceFilters.${rule.mode}`), source: t(rule.match === "any" ? "sourceFilters.anySourceLower" : rule.match === "first" ? "sourceFilters.firstLower" : "sourceFilters.latestLower") };
    return conditions ? t("sourceFilters.chip", { ...values, conditions }) : t("sourceFilters.chipNoConditions", values);
  }
  // One chip row for conditions and source rules; the first three show, the rest open the panel.
  const chips = [...state.filters.map((filter, index) => ({ kind: "filter" as const, index, text: chipText(filter) })),
    ...state.sources.map((rule, index) => ({ kind: "source" as const, index, text: sourceChipText(rule) }))];
  const chipOnly = !!peopleTags && !state.q && state.sources.length === 0 && state.filters.every((filter) => isChipFilter(filter, peopleTags));
  const sortKey = state.sort.replace(/^-/, ""), descending = state.sort.startsWith("-");
  const sortControl = (named: boolean) => (
        <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild><Button variant="outline" size={named ? "responsive" : "icon-responsive"} data-phone-icon={named ? undefined : true} className="phone-list:hidden" aria-label={t("sortLabel", { sort: `${sorts.find((item) => item.value === sortKey)?.label ?? sortKey} ${descending ? "↓" : "↑"}` })} title={t("sortLabel", { sort: `${sorts.find((item) => item.value === sortKey)?.label ?? sortKey} ${descending ? "↓" : "↑"}` })}><ArrowDownUp aria-hidden="true" />{named ? t("sortLabel", { sort: `${sorts.find((item) => item.value === sortKey)?.label ?? sortKey} ${descending ? "↓" : "↑"}` }) : null}</Button></DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel className="text-xs text-muted-foreground">{t("sortBy")}</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={sortKey} onValueChange={(value) => navigate({ sort: descending ? `-${value}` : value })}>
          {sorts.map((option) => <DropdownMenuRadioItem key={option.value} value={option.value}>{option.label}</DropdownMenuRadioItem>)}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuRadioGroup value={descending ? "desc" : "asc"} onValueChange={(value) => navigate({ sort: value === "desc" ? `-${sortKey}` : sortKey })}>
          <DropdownMenuRadioItem value="asc">{t("ascending")}</DropdownMenuRadioItem><DropdownMenuRadioItem value="desc">{t("descending")}</DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
  const columnsControl = (named: boolean) => <ColumnsMenu named={named} available={columns} visible={visibleColumns} density={state.density} onChange={(next) => navigate(next)} />;
  const desktopMenu = <div data-density="comfortable" data-list-menu="" className="flex max-h-60 shrink-0 flex-wrap items-center gap-2 overflow-y-auto border-t p-2">{sortControl(true)}{columnsControl(true)}{menuActions}</div>;
  const filterBuilder = (
    <FilterBuilder fields={fields} tenantId={tenantId} filters={state.filters} sources={state.sources} sourceAccess={sourceAccess && objectType === "person"} open={filterOpen} editing={editing}
          relatedNames={{ ...names, ...related }} chipText={chipText} sourceChipText={sourceChipText}
          onOpenChange={(open) => { setFilterOpen(open); if (!open) setEditing(null); }}
          phoneMenu={<PhoneSortFilterRows sorts={sorts} peopleTags={peopleTags} />} desktopMenu={desktopMenu}
          onApply={(filters, sources, addedNames) => { setNames((current) => ({ ...current, ...addedNames })); navigate({ filters, sources }); }} />
  );
  // One compact toolbar row (founder, 3 Dec 2026): view, search (it takes the free width) and the filter, sort and columns icon buttons, drawn at
  // 32px with a 44px tap area below lg (globals.css, [data-density="compact"]). Sort and Columns show their text from lg.
  // On the phone list (founder, 5 Dec 2026) the search, chips, filter button and filter chips are places of the page's PhoneListHead.
  return <div {...phoneListFlat} data-head-flat="" className="space-y-3" data-density="compact">
    {leading ? <div data-head="views" className="flex flex-wrap items-center gap-2"><ViewMenu tenantId={tenantId} objectType={objectType} views={views} current={currentView} modified={modified} writable={writable} /><div className="ml-auto flex flex-wrap items-center gap-2">{leading}</div></div> : null}
    <div {...phoneListFlat} data-head-flat="" className="flex flex-wrap items-center gap-1 lg:gap-2">
      {/* Desktop (17 Dec 2026): the saved lists as tabs, then the list menu that saves, updates and deletes them. */}
      {/* A second, compact row for the saved views; the first is the title, Search, Filters and the add button. */}
      {!leading && <div data-head="views" className="contents lg:flex lg:flex-wrap lg:items-center lg:gap-2"><ListTabs views={views} current={currentView} modified={modified} peopleTags={peopleTags} peopleKinds={peopleKinds} />
        <ViewMenu tenantId={tenantId} objectType={objectType} views={views} current={currentView} modified={modified} writable={writable} /></div>}
      {/* Phone list: the search on top, then the views (or the People chips) and the filter button; sort sits in the More menu. */}
      {!leading && <div {...phoneListSlot("chips")} className="hidden min-w-0 flex-1 phone-list:flex">{peopleTags ? <PeopleChips tags={peopleTags} kinds={peopleKinds} followUps={followUps} className="mx-0 min-w-0 flex-1 px-0" />
        : <ViewChips views={views} current={currentView} className="mx-0 min-w-0 flex-1 px-0" />}</div>}
      <div {...phoneListFlat} data-head-flat="" className={leading ? "flex min-w-0 flex-1 basis-60 items-center gap-1 lg:gap-2" : "contents"}>
      {!searchShown && <Button type="button" variant="outline" size="icon-responsive" aria-label={searchLabel} aria-expanded={false} className="max-md:ms-auto md:hidden phone-list:hidden" onClick={() => { setSearchOpen(true); requestAnimationFrame(() => searchRef.current?.focus()); }}><Search aria-hidden="true" /></Button>}
      <form role="search" {...phoneListSlot("lead")} data-head="search" className={cn(leading ? "min-w-0 flex-1" : "min-w-0 flex-1 basis-40", searchShown ? "max-md:order-last max-md:basis-full" : "max-md:hidden", "phone-list:order-first phone-list:block phone-list:basis-full")} onSubmit={(event) => { event.preventDefault(); search(query.trim()); }}>
        {/* The label is the 44px tap area on phones; the field itself draws at 32px (36px from lg). */}
        <label className="flex h-11 items-center lg:h-auto">
        <InputGroup className={cn("h-8 lg:h-9", listSearchLook, "phone-list:h-auto phone-list:rounded-[12px] phone-list:border-border phone-list:bg-card")}>
          <InputGroupAddon><Search aria-hidden="true" /></InputGroupAddon>
          <InputGroupInput type="search" name="q" aria-label={narrow ? searchLabel : searchPlaceholder.replace(/…$/, "")} ref={searchRef} onBlur={() => { if (!query) setSearchOpen(false); }} value={query} onChange={(event) => setQuery(event.target.value)} placeholder={phoneSearchPlaceholder ?? searchPlaceholder} maxLength={100} className="text-base md:text-xs lg:text-sm phone-list:h-11" />
          {query && <InputGroupAddon align="inline-end"><InputGroupButton size="icon-xs" aria-label={t("clearSearch")} onClick={() => { setQuery(""); search(""); }}><X aria-hidden="true" /></InputGroupButton></InputGroupAddon>}
        </InputGroup>
        </label>
      </form>
      {leading && <span {...phoneListSlot("chips-end")} data-head="filters" data-density="comfortable" className="contents phone-list:inline-flex lg:inline-flex">{filterBuilder}</span>}
      {leading && <div {...phoneListSlot("count")} className="contents phone-list:block">{phoneCount}</div>}
      </div>
      {!leading && <div {...phoneListSlot("count")} className="contents phone-list:block">{phoneCount}</div>}
      <div {...(leading ? {} : phoneListSlot("chips-end"))} {...(leading ? {} : { "data-head": "filters", "data-density": "comfortable" })} className={cn("flex shrink-0 items-center gap-1 lg:gap-2", leading && "phone-list:hidden lg:hidden")}>
        {!leading && filterBuilder}
        <span className="contents lg:hidden">{sortControl(false)}</span>
        <span className="contents phone-list:hidden lg:hidden">{columnsControl(false)}</span>
      </div>
    </div>
    {/* On the phone People list a chip preset (a tag or Starred) is already shown by its chip, so its removable chip is left out there. */}
    {(chips.length > 0 || state.q) && <ul {...phoneListSlot("filters")} aria-label={t("activeFilters")} className={cn("flex flex-wrap items-center gap-1.5", chipOnly && "phone-list:hidden")}>
      {chips.slice(0, 3).map((chip) => { const source = chip.kind === "source"; return <li key={`${chip.kind}-${chip.index}`} className={cn(peopleTags && !source && isChipFilter(state.filters[chip.index], peopleTags) && "phone-list:hidden")}><Badge variant="secondary" className="max-w-full gap-0 rounded-md p-0 text-xs font-normal">
        <Button variant="ghost" className="h-11 min-w-0 max-w-64 justify-start px-2 text-xs font-normal lg:h-8" aria-label={source ? t("sourceFilters.editRule", { rule: chip.text }) : t("editFilter", { filter: chip.text })}
          onClick={() => { setEditing({ kind: chip.kind, index: chip.index }); setFilterOpen(true); }}><span className="truncate">{chip.text}</span></Button>
        <Button variant="ghost" size="icon-responsive" className="rounded-l-none lg:size-8" aria-label={source ? t("sourceFilters.removeRule", { rule: chip.text }) : t("removeFilter", { filter: chip.text })}
          onClick={() => navigate(source ? { sources: state.sources.filter((_, item) => item !== chip.index) } : { filters: state.filters.filter((_, item) => item !== chip.index) })}><X aria-hidden="true" /></Button>
      </Badge></li>; })}
      {chips.length > 3 && <li><Button variant="ghost" size="responsive" onClick={() => { setEditing(null); setFilterOpen(true); }}>{t("moreFilters", { count: chips.length - 3 })}</Button></li>}
      <li><Button variant="ghost" size="responsive" className="text-xs text-muted-foreground" onClick={() => { setQuery(""); setSent(""); navigate({ filters: [], sources: [], q: "" }); }}>{t("clearFilters")}</Button></li>
    </ul>}
  </div>;
}

/** The unified phone's "Sort & filter" sheet rows (founder's People reference): the sort choices and, on People, "Starred only", each with an icon and a check on the chosen one. */
export function PhoneSortFilterRows({ sorts, peopleTags }: { sorts: { value: string; label: string }[]; peopleTags?: readonly PeopleTag[] }) {
  const t = useTranslations("Crm");
  const { state, navigate } = useListState();
  const sortKey = state.sort.replace(/^-/, ""), descending = state.sort.startsWith("-");
  const row = (key: string, label: string, Icon: typeof Check, active: boolean, onClick: () => void) => <PhoneSheetClose key={key} asChild>
    <button type="button" aria-pressed={active} className={phoneSheetOption} onClick={onClick}><Icon aria-hidden="true" />{label}<PhoneSheetCheck show={active} /></button></PhoneSheetClose>;
  const starred = peopleTags ? peopleChips(peopleTags, state, { all: t("phoneAll"), starred: t("starred") }).find((chip) => chip.kind === "starred") : undefined;
  return <>
    {sorts.map((option) => row(option.value, option.label, ArrowDownUp, option.value === sortKey, () => navigate({ sort: descending ? `-${option.value}` : option.value })))}
    {row("asc", t("ascending"), ArrowUp, !descending, () => navigate({ sort: sortKey }))}
    {row("desc", t("descending"), ArrowDown, descending, () => navigate({ sort: `-${sortKey}` }))}
    {starred && row("starred", t("starredOnly"), Star, starred.active, () => navigate({ filters: starred.active ? [] : starred.filter ? [starred.filter] : [], sources: [] }, { view: null }))}
  </>;
}

/** The phone list's sort choices inside the More menu (prototype: no sort button in the toolbar). Shared Button rows, one per field and direction. */
export function ListSortOptions({ sorts }: { sorts: { value: string; label: string }[] }) {
  const t = useTranslations("Crm");
  const { state, navigate } = useListState();
  const sortKey = state.sort.replace(/^-/, ""), descending = state.sort.startsWith("-");
  const row = (key: string, label: string, active: boolean, onClick: () => void) => <Button key={key} type="button" variant="ghost" size="responsive" aria-pressed={active} className="justify-start" onClick={onClick}>
    <Check aria-hidden="true" className={cn(!active && "invisible")} />{label}</Button>;
  return <div role="group" aria-label={t("sortBy")} className="flex flex-col items-stretch gap-0.5 border-b pb-1">
    <p className="px-2 pt-1 text-xs text-muted-foreground">{t("sortBy")}</p>
    {sorts.map((option) => row(option.value, option.label, option.value === sortKey, () => navigate({ sort: descending ? `-${option.value}` : option.value })))}
    {row("asc", t("ascending"), !descending, () => navigate({ sort: sortKey }))}
    {row("desc", t("descending"), descending, () => navigate({ sort: `-${sortKey}` }))}
  </div>;
}
