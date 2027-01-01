"use client";
import { useNarrow } from "@/components/phone-nav/narrow";
import { useUnifiedMenu } from "@/components/phone-nav/unified-menu";
import { useRemembered } from "@/hooks/use-remembered";
import { useMemo, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { Inbox, ArrowUpDown, Check, ClipboardList, Copy, Ellipsis, MoreHorizontal, Plus, Search, SlidersHorizontal, Star } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PhoneMoreSheet } from "@/components/phone-nav/phone-more-sheet";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Input } from "@/components/ui/input";
import { listSearchLook } from "@/components/crm/list-toolbar";
import { cn } from "@/lib/utils";
import { DataTable, type DataTableColumn, type DataTableRow } from "@/components/data-table";
import { EmptyState } from "@/components/empty-state";
import { StatusBadge } from "@/components/status-badge";
import { defineStatusTones } from "@/lib/status-tone";
import { ChipRow } from "@/components/discover/discover-chips";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { PhoneItemList, type PhoneItem } from "@/components/phone-nav/phone-item-list";
import { PhoneListHead, phoneListFlat, phoneListSlot } from "@/components/phone-nav/phone-list-head";
import { ToolRows, type ToolRow } from "@/components/phone-nav/tool-rows";
import { toolView, useToolChips, type ToolView } from "@/components/phone-nav/tool-chips";
import { useOneRowChips } from "@/components/phone-nav/tool-view-chips";
import { useContextualSidebar } from "@/components/editor/editor-context";
import { useCrmRequest } from "@/components/crm/request";
import { templateCover } from "@/components/crm/forms/template-icons";
import { Illustration } from "@/components/illustration/illustration";
import { templateIds } from "@/lib/crm-forms";
import { emptyPrefs, parsePrefs, readPrefs, recents, toggleFavorite, touchViewed, writePrefs } from "@/lib/form-prefs";
import type { FormSummary } from "@/server/crm-forms";

type SortKey = "opened" | "edited" | "name" | "created";
const sortKeys: readonly SortKey[] = ["opened", "edited", "name", "created"];
type Show = "all" | "published" | "draft";
const formStateTone = defineStatusTones({ published: "success", retired: "warning", draft: "neutral" });

function usePrefs(tenantId: string) {
  const subscribe = (notify: () => void) => { window.addEventListener("harvest-form-prefs", notify); window.addEventListener("storage", notify); return () => { window.removeEventListener("harvest-form-prefs", notify); window.removeEventListener("storage", notify); }; };
  const raw = useSyncExternalStore(subscribe, () => readPrefs(tenantId), () => null);
  const prefs = useMemo(() => raw ? parsePrefs(raw) : emptyPrefs, [raw]);
  return { prefs, favorite: (id: string) => writePrefs(tenantId, toggleFavorite(prefs, id)), opened: (id: string) => writePrefs(tenantId, touchViewed(prefs, id, Date.now())) };
}

/** The Forms list: templates, then a searchable, sortable table. Favorites and recents are per-browser conveniences. */
export function FormsList({ tenantId, forms, destinationLabels, backHref, backLabel }: { tenantId: string; forms: FormSummary[]; destinationLabels: Record<string, string>; backHref: string; backLabel: string }) {
  const t = useTranslations("CrmForms"), tt = useTranslations("CrmForms.templates"), format = useFormatter(), router = useRouter(), request = useCrmRequest();
  const { prefs, favorite, opened } = usePrefs(tenantId), phone = useNarrow(), menu = useUnifiedMenu();
  const [query, setQuery] = useRemembered<string>("search", ""), [sort, setSort] = useRemembered<SortKey>("sort", "edited", ["opened", "edited", "name", "created"]), [error, setError] = useState(""), [show, setShow] = useRemembered<Show>("show", "all", ["all", "published", "draft"]), [view, setView] = useRemembered<ToolView>("view", "all", ["all", "recent", "favorites"]);
  const tb = useTranslations("CrmForms.bar"), tp = useTranslations("CrmForms.phone");
  const base = `/workspaces/${tenantId}/crm/forms`;
  const { hosted, slot } = useContextualSidebar({ title: t("forms"), back: { href: backHref, label: backLabel }, label: t("sidebar.label") });
  const byId = useMemo(() => new Map(forms.map((f) => [f.id, f])), [forms]);
  const favorites = prefs.favorites.flatMap((id) => byId.get(id) ?? []);
  const recent = recents(prefs).flatMap((id) => byId.get(id) ?? []);
  const where = (f: FormSummary) => f.destination ? (destinationLabels[f.destination.type === "pipeline" ? `pipeline:${f.destination.pipelineId}` : f.destination.type] ?? t("destination.unknown")) : t("destination.none");

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    // All, Published and Draft filter the same list: pills on phones, the table's tabs on desktop.
    const list = forms.filter((f) => (!needle || f.title.toLowerCase().includes(needle)) && (show === "all" || (show === "published") === (f.state === "published")));
    const when = (f: FormSummary) => sort === "opened" ? prefs.viewed[f.id] ?? 0 : Date.parse(sort === "created" ? f.createdAt : f.updatedAt);
    return [...list].sort((a, b) => sort === "name" ? a.title.localeCompare(b.title) : when(b) - when(a));
  }, [forms, query, sort, prefs.viewed, show]);

  async function duplicate(id: string) {
    setError("");
    const result = await request<{ id: string }>(`/api/workspaces/${tenantId}/crm/forms/${id}/duplicate`, { method: "POST" });
    if (!result.ok) { setError(result.error); return; }
    router.push(`${base}/${result.data.id}`);
  }

  // Recent and Favorites only narrow the list: the order stays the one chosen in the sort menu.
  const inView = new Set(toolView(rows, view, (f) => f.updatedAt, (f) => prefs.favorites.includes(f.id)).map((f) => f.id)), shown = rows.filter((f) => inView.has(f.id));
  const chips = useOneRowChips((["all", "published", "draft"] as const).map((id) => ({ id, label: tp(`chips.${id}`), active: show === id, onSelect: () => setShow(id) })), view, setView, ["recent", "favorites"]);
  const columns: DataTableColumn[] = [
    { id: "name", header: t("columns.name"), card: "title" }, { id: "savesTo", header: t("columns.savesTo"), showFrom: "@md" }, { id: "createdBy", header: t("columns.createdBy"), showFrom: "@lg" },
    { id: "viewed", header: t("columns.lastViewed"), showFrom: "@md" }, { id: "actions", header: t("columns.actions"), srOnlyHeader: true, align: "end", card: "actions", className: "w-24" },
  ];
  const tableRows: DataTableRow[] = shown.map((f) => {
    const starred = prefs.favorites.includes(f.id), viewed = prefs.viewed[f.id];
    return { id: f.id, label: f.title, cells: {
      name: <span className="flex min-w-0 items-center gap-2"><ClipboardList className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <Link href={`${base}/${f.id}`} onClick={() => opened(f.id)} className="flex min-h-11 min-w-0 items-center truncate font-medium hover:underline">{f.title}</Link></span>,
      savesTo: where(f), createdBy: f.createdBy,
      viewed: viewed ? format.relativeTime(viewed) : t("neverViewed"),
      actions: <span className="flex items-center justify-end">
        <Button type="button" variant="ghost" size="icon" className="size-11" aria-pressed={starred} aria-label={starred ? t("row.unfavorite", { title: f.title }) : t("row.favorite", { title: f.title })} onClick={() => favorite(f.id)}><Star className={starred ? "fill-primary text-primary" : undefined} aria-hidden="true" /></Button>
        <DropdownMenu><DropdownMenuTrigger asChild><Button type="button" variant="ghost" size="icon" className="size-11" aria-label={t("row.menu", { title: f.title })}><MoreHorizontal aria-hidden="true" /></Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end"><DropdownMenuItem className="min-h-11" onSelect={() => { opened(f.id); router.push(`${base}/${f.id}`); }}>{t("row.open")}</DropdownMenuItem>
            <DropdownMenuItem className="min-h-11" onSelect={() => router.push(`${base}/${f.id}/answers`)}><Inbox aria-hidden="true" />{t("row.answers")}</DropdownMenuItem>
            <DropdownMenuItem className="min-h-11" onSelect={() => void duplicate(f.id)}><Copy aria-hidden="true" />{t("row.duplicate")}</DropdownMenuItem></DropdownMenuContent></DropdownMenu></span>,
    } };
  });

  const stateLabel = (f: FormSummary) => f.state === "published" ? tb("published") : f.state === "retired" ? tb("retired") : tb("draft");
  const phoneItems: PhoneItem[] = shown.map((f) => {
    const starred = prefs.favorites.includes(f.id);
    return { id: f.id, icon: <ClipboardList aria-hidden="true" />, title: f.title, href: `${base}/${f.id}`, data: { "data-form-row": f.id },
      badge: <StatusBadge tone={formStateTone(f.state)} label={stateLabel(f)} dot />, meta: tp("meta", { fields: f.blocks, responses: f.responses }),
      actions: <>
        <Button type="button" variant="ghost" size="icon" className="size-11" aria-pressed={starred} aria-label={starred ? t("row.unfavorite", { title: f.title }) : t("row.favorite", { title: f.title })} onClick={() => favorite(f.id)}><Star className={starred ? "fill-primary text-primary" : undefined} aria-hidden="true" /></Button>
        <DropdownMenu><DropdownMenuTrigger asChild><Button type="button" variant="ghost" size="icon" className="size-11" aria-label={t("row.menu", { title: f.title })}><MoreHorizontal aria-hidden="true" /></Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end"><DropdownMenuItem className="min-h-11" onSelect={() => { opened(f.id); router.push(`${base}/${f.id}`); }}>{t("row.open")}</DropdownMenuItem>
            <DropdownMenuItem className="min-h-11" onSelect={() => router.push(`${base}/${f.id}/answers`)}><Inbox aria-hidden="true" />{t("row.answers")}</DropdownMenuItem>
            <DropdownMenuItem className="min-h-11" onSelect={() => void duplicate(f.id)}><Copy aria-hidden="true" />{t("row.duplicate")}</DropdownMenuItem></DropdownMenuContent></DropdownMenu></> };
  });
  // The unified phone (founder's navigation reference): All, Recent and Favorites chips, the state as a ••• filter, and rows that end in a chevron,
  // their other actions on a long press. The single row of state and views above is the desktop's.
  const tool = useToolChips<"published" | "draft">({ view, onView: setView, favorites: true, filter: show === "all" ? null : show, onFilter: (value) => setShow(value ?? "all"),
    filters: [{ id: "published", label: tp("chips.published") }, { id: "draft", label: tp("chips.draft") }] });
  const toolRows: ToolRow[] = shown.map((f) => {
    const starred = prefs.favorites.includes(f.id), href = `${base}/${f.id}`;
    return { id: f.id, title: f.title, href, onNavigate: () => opened(f.id), data: { "data-form-row": f.id },
      subtitle: [stateLabel(f), tp("meta", { fields: f.blocks, responses: f.responses }), starred && tp("favorite")],
      optionsLabel: t("row.menu", { title: f.title }),
      options: [
        { id: "favorite", label: starred ? t("row.unfavorite", { title: f.title }) : t("row.favorite", { title: f.title }), icon: Star, onSelect: () => favorite(f.id) },
        { id: "answers", label: t("row.answers"), icon: Inbox, onSelect: () => router.push(`${base}/${f.id}/answers`) },
        { id: "duplicate", label: t("row.duplicate"), icon: Copy, onSelect: () => void duplicate(f.id) },
      ] };
  });
  const sortMenu = <DropdownMenuRadioGroup value={sort} onValueChange={(v) => setSort(v as SortKey)}>{sortKeys.map((key) => <DropdownMenuRadioItem key={key} value={key} className="min-h-11">{t(`sort.${key}`)}</DropdownMenuRadioItem>)}</DropdownMenuRadioGroup>;
  const noneShown = <EmptyState icon={ClipboardList} illustration={forms.length === 0 ? "emptyList" : undefined} title={forms.length === 0 ? t("empty.title") : t("empty.noMatch")} size={forms.length === 0 ? undefined : "compact"} action={forms.length === 0 ? <Button asChild className="min-h-11"><Link href={`${base}/new`}>{t("newForm")}</Link></Button> : undefined} />;

  const panel = <nav aria-label={t("sidebar.label")} className="space-y-5 px-2 text-sm" data-forms-sidebar>
    <div><Link href={base} aria-current="page" className="flex min-h-11 items-center gap-2 rounded-md bg-accent px-3 font-medium"><ClipboardList className="size-4" aria-hidden="true" />{t("sidebar.all")}</Link></div>
    <section aria-labelledby="forms-fav"><h3 id="forms-fav" className="px-3 pb-1 text-xs font-medium text-muted-foreground">{t("sidebar.favorites")}</h3>
      {favorites.length === 0 ? <p className="px-3 py-2 text-muted-foreground">{t("sidebar.favoritesEmpty")}</p> : <ul>{favorites.map((f) => <li key={f.id}><Link href={`${base}/${f.id}`} onClick={() => opened(f.id)} className="flex min-h-11 items-center gap-2 truncate rounded-md px-3 hover:bg-accent"><Star className="size-4 fill-primary text-primary" aria-hidden="true" />{f.title}</Link></li>)}</ul>}</section>
    <section aria-labelledby="forms-recent"><h3 id="forms-recent" className="px-3 pb-1 text-xs font-medium text-muted-foreground">{t("sidebar.recents")}</h3>
      {recent.length === 0 ? <p className="px-3 py-2 text-muted-foreground">{t("sidebar.recentsEmpty")}</p> : <ul>{recent.map((f) => <li key={f.id}><Link href={`${base}/${f.id}`} onClick={() => opened(f.id)} className="flex min-h-11 items-center gap-2 truncate rounded-md px-3 hover:bg-accent"><ClipboardList className="size-4 text-muted-foreground" aria-hidden="true" />{f.title}</Link></li>)}</ul>}</section>
  </nav>;

  // Phones (founder's prototype, Forms list): the shared PhoneListHead with the search, More (sort) and the round add button, the All, Published and
  // Draft pills, the count, then one card of form rows. The templates are on New form; the desktop layout below is unchanged.
  return <PhoneListHead className="min-w-0 space-y-6" data-forms-list="">
    {hosted && slot ? createPortal(panel, slot) : null}
    <div {...phoneListFlat} className="hidden phone-list:block" data-density="compact">
      <div {...phoneListSlot("lead")}>{menu
        ? <div className="relative"><Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={tp("placeholder")} aria-label={tp("search")} className="min-h-11 rounded-[12px] border-border bg-card ps-10 dark:bg-card" /></div>
        : <InputGroup className="w-full min-h-11"><InputGroupAddon><Search aria-hidden="true" /></InputGroupAddon>
          <InputGroupInput type="search" className="min-h-11" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("search")} aria-label={t("searchLabel")} /></InputGroup>}</div>
      <div data-list-actions {...phoneListSlot("actions")} className="flex items-center gap-1">
        <DropdownMenu><DropdownMenuTrigger asChild><PhoneRoundButton label={tp("more")} data-forms-more="" className="[[data-unified-phone]_&]:hidden"><Ellipsis aria-hidden="true" className="size-5" /></PhoneRoundButton></DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52"><DropdownMenuLabel className="text-xs text-muted-foreground">{t("sort.label")}</DropdownMenuLabel>{sortMenu}</DropdownMenuContent></DropdownMenu>
        <PhoneMoreSheet filter active={sort !== "edited" || show !== "all"} pin="forms" title={t("pageTitle")} actions={[...tool.actions, ...sortKeys.map((key) => ({ id: key, label: t(`sort.${key}`), icon: ArrowUpDown, checked: sort === key, onSelect: () => setSort(key) }))]} />
        <PhoneRoundButton asChild label={t("newForm")} data-list-add=""><Link href={`${base}/new`}><Plus aria-hidden="true" className="size-5" /></Link></PhoneRoundButton>
      </div>
      <div {...phoneListSlot("chips")}><ChipRow label={tp("show")} labelHidden className="mx-0 px-0" chips={menu ? tool.chips : (["all", "published", "draft"] as const).map((id) => ({ id, label: tp(`chips.${id}`), active: show === id, onSelect: () => setShow(id) }))} /></div>
      <p data-phone-count {...phoneListSlot("count")} className="text-xs text-muted-foreground"><span className="[[data-unified-phone]_&]:sr-only">{tp("count", { count: shown.length })}</span></p>
    </div>
    {phone && error && <Alert variant="destructive" role="alert" className="hidden phone-list:flex"><AlertDescription>{error}</AlertDescription></Alert>}
    {/* The rows come with the first paint (the stylesheet shows them on a phone only); the words for an empty list are said on a phone only. */}
    {(phone || shown.length > 0) && <div className="hidden phone-list:block">{shown.length
      ? menu
        ? <ToolRows app="forms" label={t("tableLabel")} data-forms-phone-rows="" rows={toolRows} />
        : <PhoneItemList label={t("tableLabel")} items={phoneItems} />
      : noneShown}</div>}
    <div className="phone-list:hidden">
    <div className="grid min-w-0 gap-6 lg:grid-cols-[14rem_minmax(0,1fr)]">
      {!hosted && <aside className="max-lg:hidden">{panel}</aside>}
      <div className={`min-w-0 space-y-6 ${hosted ? "lg:col-span-2" : ""}`}>
        {/* One row (founder, point 56.2): the title and count, then Search, Filters and New form, 36px with a 10px radius. */}
        <div className="flex min-h-[52px] items-center gap-2" data-density="comfortable" data-list-head="">
          <div className="me-auto flex shrink-0 items-center gap-2.5"><h1 className="text-page-title font-semibold tracking-tight">{t("forms")}</h1><Badge variant="secondary" className="rounded-md tabular-nums">{format.number(forms.length, "integer")}</Badge></div>
          <InputGroup className={cn("h-9 w-72 min-w-36 rounded-[10px]", listSearchLook)}><InputGroupAddon><Search aria-hidden="true" /></InputGroupAddon>
            <InputGroupInput type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("search")} aria-label={t("searchLabel")} /></InputGroup>
          <Popover><PopoverTrigger asChild><Button type="button" variant="outline" size="icon" aria-label={tp("filters")} data-active={sort !== "edited"} className="rounded-[10px] data-[active=true]:border-primary data-[active=true]:bg-accent"><SlidersHorizontal aria-hidden="true" /></Button></PopoverTrigger>
            <PopoverContent aria-label={tp("filters")} align="end" className="flex w-60 flex-col gap-0.5 p-1.5">
              <p className="px-2 pt-1 text-xs text-muted-foreground">{t("sort.label")}</p>
              {sortKeys.map((key) => <Button key={key} type="button" variant="ghost" aria-pressed={sort === key} className="justify-start" onClick={() => setSort(key)}><Check aria-hidden="true" className={sort === key ? undefined : "invisible"} />{t(`sort.${key}`)}</Button>)}
            </PopoverContent></Popover>
          <Button asChild className="rounded-[10px]"><Link href={`${base}/new`}><Plus aria-hidden="true" />{t("newForm")}</Link></Button>
        </div>
        <section aria-labelledby="forms-templates" className="space-y-2"><h2 id="forms-templates" className="text-sm font-medium text-muted-foreground">{t("templatesHeading")}</h2>
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{templateIds.slice(0, 3).map((id) => <li key={id}>
            <Card className="p-0 transition-colors hover:bg-accent/40 focus-within:ring-[3px] focus-within:ring-ring/50"><Link href={`${base}/new?template=${id}`} data-template-card={id} className="flex min-h-16 items-center gap-3 rounded-xl p-4 outline-none">
              <Illustration name={templateCover[id]} size="sm" className="size-12" />
              <span className="min-w-0"><span className="block font-semibold">{tt(`${id}.name`)}</span><span className="block text-sm text-muted-foreground">{tt(`${id}.description`)}</span></span></Link></Card></li>)}</ul></section>
        {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
        <ChipRow label={tp("show")} labelHidden className="mx-0 px-0" chips={chips} />
        <DataTable label={t("tableLabel")} columns={columns} rows={tableRows} bordered
          empty={<EmptyState icon={ClipboardList} illustration={forms.length === 0 ? "emptyList" : undefined} title={forms.length === 0 ? t("empty.title") : t("empty.noMatch")} size={forms.length === 0 ? undefined : "compact"} action={forms.length === 0 ? <Button asChild className="min-h-11"><Link href={`${base}/new`}>{t("newForm")}</Link></Button> : undefined} />} />
      </div>
    </div>
    </div>
  </PhoneListHead>;
}
