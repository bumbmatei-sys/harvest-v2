/** Derived from Shadcn UI Kit item sheet6 (free), registry retrieved 2026-12-01, approved 2026-12-01 (Harvest Mobile M1), composed like the create menu. Trigger: button-group15 outline round button (free, approved 2026-12-01); search: tables12 search InputGroup (premium, approved 2026-11-27); empty state: empty-state15 (premium, approved 2026-11-16). Local changes: docs/ui-sources.md. */
"use client";
import { navigationBlocked } from "@/hooks/use-unsaved-changes-guard";
import Link from "next/link";
import { useEffect, useId, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { ChevronRight, Search } from "lucide-react";
import { ForumIcon, OrganizationIcon, PipelineIcon, type AppIcon } from "@/lib/phone-icons";
import { cn } from "@/lib/utils";
import { filterPhoneSearch, type PhoneTab } from "@/lib/navigation";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { EmptyState } from "@/components/empty-state";
import { Spinner } from "@/components/ui/spinner";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { PhoneRoundButton } from "./create-button";
import { AppTile } from "./app-dock";
import { phoneAppPresentation, recordKindApp, type PhoneApp } from "@/lib/phone-apps";
import { Command, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { useRouter } from "next/navigation";
import { PhoneSheet, PhoneSheetContent, PhoneSheetTrigger } from "./phone-sheet";
import type { PhoneSearchHit, PhoneSearchKind } from "@/server/phone-search";

/**
 * The phone header's search button and its bottom sheet (founder's prototype "Search Harvest"): every page this viewer can open from the phone
 * menu, grouped by section, filtered by tab, section and page name. Only pages the navigation registry already shows this viewer are listed.
 */
const recordIcon: Record<PhoneSearchKind, AppIcon> = { person: phoneAppPresentation("people").icon, organization: OrganizationIcon, task: phoneAppPresentation("tasks").icon, doc: phoneAppPresentation("docs").icon, file: phoneAppPresentation("files").icon, project: phoneAppPresentation("projects").icon, event: phoneAppPresentation("events").icon, deal: PipelineIcon, form: phoneAppPresentation("forms").icon, community: phoneAppPresentation("communities").icon, communityPost: ForumIcon };
/** Not listed in the personal Search (founder, 22 Dec 2026): churches and serving are reached from Home and the home church; personal prayer left for launch. */
const notPersonalSearch = new Set(["churches", "serving", "prayer"]);
/** No row is highlighted until there is hover or keyboard focus (cmdk selects the first row by itself; its highlight shows only after a key press). */
const rowClass = "min-h-14 gap-3 rounded-[12px] px-1 py-[11px] hover:bg-[var(--hv-icon-hover)] data-[selected=true]:bg-transparent [[data-keys]_&]:data-[selected=true]:bg-[var(--hv-icon-hover)]";

/** What a search finds, shared by the phone sheet and the desktop palette: the records this person can read, then apps, then pages by name. */
export function useAppSearch({ tabs, tenantId, apps: appList, open, query }: { tabs: PhoneTab[]; tenantId?: string; apps: readonly PhoneApp[]; open: boolean; query: string }) {
  const t = useTranslations("ComponentsAppShell");
  const [found, setFound] = useState<{ q: string; hits: PhoneSearchHit[]; failed?: boolean; partial?: boolean } | null>(null), [attempt, setAttempt] = useState(0);
  const wanted = query.trim();
  useEffect(() => {
    if (!tenantId || !open || wanted.length < 2) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void fetch(`/api/workspaces/${tenantId}/search?q=${encodeURIComponent(wanted)}`, { signal: controller.signal, cache: "no-store" })
        .then((response) => { if (!response.ok) throw new Error(); return response.json(); })
        .then((body: { hits: PhoneSearchHit[]; failed?: boolean }) => setFound({ q: wanted, hits: body.hits, failed: body.failed === true, partial: body.failed === true }))
        // A lost connection or a refused request ends the wait too, and is said; a request replaced by newer typing does neither.
        .catch(() => { if (!controller.signal.aborted) setFound({ q: wanted, hits: [], failed: true }); });
    }, 250);
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [tenantId, open, wanted, attempt]);
  // The compact model's apps (People, Inbox, Projects ...): the open screen's first; with no query a short suggestion list. A query also matches the pages inside the apps.
  const apps = useMemo(() => {
    const sorted = [...appList].filter((app) => app.href && (tenantId || !notPersonalSearch.has(app.id))).sort((a, b) => Number(b.active) - Number(a.active));
    const named = wanted ? sorted.filter((app) => t(`phoneApps.${app.label}` as never).toLocaleLowerCase().includes(wanted.toLocaleLowerCase())) : sorted;
    return wanted ? named : named.slice(0, 8);
  }, [appList, tenantId, wanted, t]);
  const pages = useMemo(() => {
    if (!wanted) return [];
    const groups = filterPhoneSearch(tabs, query, (key) => t(key));
    return groups.flatMap((group) => group.items.filter((item) => tenantId || !/^\/account\/(?:churches|serving)/.test(item.href)).map((item) => ({ ...item, group: group.label })));
  }, [tabs, tenantId, query, wanted, t]);
  const records = found && found.q === wanted ? found.hits : [];
  // Until the answer for this text is in, nothing is "not found" yet.
  const loading = Boolean(tenantId) && wanted.length >= 2 && found?.q !== wanted;
  const failed = !loading && found?.q === wanted && found.failed === true;
  const partial = failed && found?.partial === true;
  const empty = !loading && !failed && apps.length === 0 && records.length === 0 && pages.length === 0;
  return { wanted, records, apps, pages, loading, failed, partial, empty, reset: () => setFound(null), retry: () => { setFound(null); setAttempt((n) => n + 1); } };
}

/** Under the results: still looking, some or all records could not be searched, or nothing found. */
export function SearchStatus({ results: { loading, failed, partial, empty, retry } }: { results: ReturnType<typeof useAppSearch> }) {
  const t = useTranslations("ComponentsAppShell");
  if (loading) return <div className="flex items-center justify-center gap-2 py-4 text-sm text-muted-foreground" data-search-loading=""><Spinner decorative />{t("phoneSearchLoading")}</div>;
  if (failed) return <div role="alert" className="flex flex-col items-center gap-2 py-4 text-center text-sm text-muted-foreground" data-search-failed={partial ? "partial" : ""}>{t(partial ? "phoneSearchPartialFailed" : "phoneSearchFailed")}<Button type="button" variant="outline" className="h-11 rounded-full px-5" onClick={retry}>{t("phoneSearchRetry")}</Button></div>;
  return empty ? <div role="status"><EmptyState icon={Search} size="compact" title={t("phoneSearchNoMatch")} /></div> : null;
}

/** The result groups inside a shadcn Command list. */
export function SearchResults({ results: { wanted, records, apps, pages }, done }: { results: ReturnType<typeof useAppSearch>; done: () => void }) {
  const t = useTranslations("ComponentsAppShell"), router = useRouter();
  // Enter reaches only onSelect (a click goes through the link too): unsaved changes ask first either way.
  const go = (href: string) => { if (!navigationBlocked(href)) router.push(href); };
  return <>
          {records.length > 0 && <CommandGroup heading={t("phoneSearchRecords")} data-search-group="records" className="p-0">
            {records.map((hit) => <CommandItem key={`${hit.kind}-${hit.id}`} value={`${hit.kind}-${hit.id}`} asChild onSelect={() => { done(); go(hit.href); }} className={rowClass}>
              <Link href={hit.href} onClick={() => done()} data-search-kind={hit.kind}><AppTile app={{ icon: recordIcon[hit.kind], tone: phoneAppPresentation(recordKindApp[hit.kind] ?? "more").tone }} />
                <span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-medium">{hit.title}</span><span className="block truncate text-xs text-[var(--hv-count)]">{t(`phoneSearchKinds.${hit.kind}`)}</span></span></Link>
            </CommandItem>)}
          </CommandGroup>}
          {apps.length > 0 && <CommandGroup heading={wanted ? t("phoneSearchApps") : t("phoneSuggested")} data-search-group="apps" className="p-0">
            {apps.map((app) => <CommandItem key={app.id} value={`app-${app.id}`} asChild onSelect={() => { done(); go(app.href!); }} className={rowClass}>
              <Link href={app.href!} onClick={() => done()} aria-current={app.active ? "page" : undefined}><AppTile app={app} />
                <span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-medium">{t(`phoneApps.${app.label}` as never)}</span><span className="block truncate text-xs text-[var(--hv-count)]">{t("phoneSearchApplication")}</span></span>
                <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-[var(--hv-count)]" /></Link>
            </CommandItem>)}
          </CommandGroup>}
          {pages.length > 0 && <CommandGroup heading={t("phoneSearchPages")} data-search-group="pages" className="p-0">
            {pages.map(({ id: page, href, label, icon: Icon, active, group }) => <CommandItem key={page} value={`page-${page}`} asChild onSelect={() => { done(); go(href); }} className={rowClass}>
              <Link href={href} onClick={() => done()} aria-current={active ? "page" : undefined}><AppTile app={{ icon: Icon, tone: "slate" }} />
                <span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-medium">{t(label)}</span><span className="block truncate text-xs text-[var(--hv-count)]">{t(group)}</span></span></Link>
            </CommandItem>)}
          </CommandGroup>}
  </>;
}

/**
 * The phone's global search (navigation reference "Search"): a full-height sheet. Without a query it suggests the open screen's apps first; with one it lists apps whose
 * names match and, for a ministry, the records this person can already read (people, organizations, tasks, projects, events, deals, forms, docs, files, communities, community posts; `/api/workspaces/:id/search`, each source with its
 * own permission check). Modules without a query are reachable as apps only.
 */
function PhoneSearchSheet({ tabs, tenantId, className, apps: appList }: { tabs: PhoneTab[]; tenantId?: string; className: string; apps: readonly PhoneApp[] }) {
  const t = useTranslations("ComponentsAppShell");
  const [open, setOpen] = useState(false), [query, setQuery] = useState(""), [keyboard, setKeyboard] = useState(false);
  const results = useAppSearch({ tabs, tenantId, apps: appList, open, query });
  const done = (value: boolean) => { setOpen(value); if (!value) { setQuery(""); results.reset(); setKeyboard(false); } };
  return <PhoneSheet open={open} onOpenChange={done}>
    <PhoneSheetTrigger asChild><button type="button" data-phone-search="" aria-label={t("phoneSearch")} className={cn(className, "flex h-11 min-w-0 flex-1 items-center gap-2 rounded-[12px] border-0 bg-[var(--hv-search-fill,var(--muted))] px-3 text-left text-base text-[var(--hv-tab)] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50")}><Search aria-hidden="true" className="size-[19px] shrink-0" /><span className="truncate">{t("phoneSearchPill")}</span></button></PhoneSheetTrigger>
    <PhoneSheetContent title={t("phoneSearchTitle")} closeLabel={t("phoneBack")} data-phone-search-menu="" className="pb-0">
      {/* shadcn Command (cmdk): the search field and the grouped list; the matching is ours (pages by name here, records from the server). */}
      <Command shouldFilter={false} data-keys={keyboard ? "" : undefined} onKeyDown={() => setKeyboard(true)} className="h-auto min-h-0 flex-1 bg-transparent">
        <CommandInput autoFocus aria-label={t("phoneSearch")} placeholder={t("phoneSearchHarvest")} value={query} onValueChange={setQuery}
          wrapperClassName="mb-2 h-11 rounded-[12px] border-0 bg-[var(--hv-field)]" />
        <CommandList className="max-h-none flex-1 overflow-y-auto pb-[calc(24px+env(safe-area-inset-bottom))]">
          <SearchResults results={results} done={() => done(false)} />
        </CommandList>
      </Command>
      <SearchStatus results={results} />
    </PhoneSheetContent>
  </PhoneSheet>;
}

export function PhoneSearch({ tabs, className = "ms-auto", pill = false, tenantId, apps = [] }: { tabs: PhoneTab[]; /** The compact model's apps the phone search suggests and matches (phone pill only). */ apps?: readonly PhoneApp[]; /** The ministry whose records the search reads (phone pill only). */ tenantId?: string; /** The reference's full-width search pill instead of the round icon. */ pill?: boolean; /** `ms-auto` pushes it to the right edge; the shell drops it when the bell sits before it. */ className?: string }) {
  const t = useTranslations("ComponentsAppShell");
  const [open, setOpen] = useState(false), [query, setQuery] = useState("");
  const id = useId();
  const shown = useMemo(() => filterPhoneSearch(tabs, query, (key) => t(key)), [tabs, query, t]);
  if (!tabs.length) return null;
  if (pill) return <PhoneSearchSheet tabs={tabs} tenantId={tenantId} className={className} apps={apps} />;
  return <Sheet open={open} onOpenChange={(value) => { setOpen(value); if (!value) setQuery(""); }}>
    <SheetTrigger asChild>{pill ? <button type="button" data-phone-search="" aria-label={t("phoneSearch")} className={cn(className, "flex h-11 min-w-0 flex-1 items-center gap-[9px] rounded-[12px] border-0 bg-[var(--hv-search-fill,var(--muted))] px-3 text-left text-sm text-[var(--hv-tab)] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50")}><Search aria-hidden="true" className="size-[19px] shrink-0" /><span className="truncate">{t("phoneSearchPill")}</span></button> : <PhoneRoundButton plain label={t("phoneSearch")} data-phone-search className={cn(className, "lg:hidden")}><Search aria-hidden="true" className="size-[18px] [[data-unified-phone]_&]:size-[21px] [[data-unified-phone]_&]:stroke-[1.75]" /></PhoneRoundButton>}</SheetTrigger>
    <SheetContent side="bottom" aria-describedby={undefined} data-phone-search-menu className="max-h-[85dvh] overflow-y-auto" onOpenAutoFocus={(event) => { event.preventDefault(); (event.currentTarget as HTMLElement | null)?.focus(); }}>
      <SheetHeader className="pb-0"><SheetTitle>{t("phoneSearch")}</SheetTitle></SheetHeader>
      <div className="px-4">
        <InputGroup className="w-full min-h-11">
          <InputGroupAddon><Search aria-hidden="true" /></InputGroupAddon>
          <InputGroupInput type="search" aria-label={t("phoneSearch")} placeholder={t("phoneSearchPlaceholder")} value={query} onChange={(event) => setQuery(event.target.value)} />
        </InputGroup>
      </div>
      <div className="flex flex-col gap-4 px-4 pb-4">
        {shown.length ? shown.map((group) => <section key={group.id} aria-labelledby={`${id}-${group.id}`} data-search-group={group.id}>
          <h3 id={`${id}-${group.id}`} className="mb-2 px-0.5 text-xs font-medium text-muted-foreground">{t(group.label)}</h3>
          <ul className="grid grid-cols-2 gap-2">
            {group.items.map(({ id: page, href, label, icon: Icon, active }) => <li key={page} className="min-w-0">
              <Button asChild variant="outline" className="h-auto min-h-11 w-full min-w-0 justify-start gap-2 whitespace-normal rounded-full bg-card px-3 py-2 text-start">
                <Link href={href} onClick={() => setOpen(false)} aria-current={active ? "page" : undefined}>
                  <Icon aria-hidden="true" className="size-[15px] shrink-0 text-muted-foreground" /><span className="min-w-0 [overflow-wrap:anywhere]">{t(label)}</span>
                </Link>
              </Button>
            </li>)}
          </ul>
        </section>) : <div role="status"><EmptyState icon={Search} size="compact" title={t("phoneSearchNoMatch")} /></div>}
      </div>
    </SheetContent>
  </Sheet>;
}
