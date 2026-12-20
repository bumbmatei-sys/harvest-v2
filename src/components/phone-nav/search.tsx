/** Derived from Shadcn UI Kit item sheet6 (free), registry retrieved 2026-12-01, approved 2026-12-01 (Harvest Mobile M1), composed like the create menu. Trigger: button-group15 outline round button (free, approved 2026-12-01); search: tables12 search InputGroup (premium, approved 2026-11-27); empty state: empty-state15 (premium, approved 2026-11-16). Local changes: docs/ui-sources.md. */
"use client";
import Link from "next/link";
import { useEffect, useId, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { Building2, FileText, FolderOpen, ListChecks, Search, UserRound, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { filterPhoneSearch, type PhoneTab } from "@/lib/navigation";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { EmptyState } from "@/components/empty-state";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { PhoneRoundButton } from "./create-button";
import { Command, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { useRouter } from "next/navigation";
import { PhoneSheet, PhoneSheetContent, PhoneSheetTrigger } from "./phone-sheet";
import type { PhoneSearchHit, PhoneSearchKind } from "@/server/phone-search";

/**
 * The phone header's search button and its bottom sheet (founder's prototype "Search Harvest"): every page this viewer can open from the phone
 * menu, grouped by section, filtered by tab, section and page name. Only pages the navigation registry already shows this viewer are listed.
 */
const recordIcon: Record<PhoneSearchKind, LucideIcon> = { person: UserRound, organization: Building2, task: ListChecks, doc: FileText, file: FolderOpen };
const rowClass = "min-h-14 gap-3 rounded-[12px] px-1 py-2 data-[selected=true]:bg-[var(--hv-icon-hover)]";
const tileClass = "grid size-10 shrink-0 place-items-center rounded-[11px] bg-[var(--hv-slot)] text-[var(--hv-tab)] [&_svg]:size-5 [&_svg]:stroke-[1.75]";

/**
 * The phone's global search (navigation reference "Search"): a full-height sheet. Without a query it suggests the open screen's apps first; with one it lists apps whose
 * names match and, for a ministry, the records this person can already read (people, organizations, tasks, docs, files; `/api/workspaces/:id/search`, each source with its
 * own permission check). Modules without a query are reachable as apps only.
 */
function PhoneSearchSheet({ tabs, tenantId, className }: { tabs: PhoneTab[]; tenantId?: string; className: string }) {
  const t = useTranslations("ComponentsAppShell");
  const [open, setOpen] = useState(false), [query, setQuery] = useState(""), [found, setFound] = useState<{ q: string; hits: PhoneSearchHit[] } | null>(null);
  const router = useRouter(), wanted = query.trim();
  useEffect(() => {
    if (!tenantId || !open || wanted.length < 2) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void fetch(`/api/workspaces/${tenantId}/search?q=${encodeURIComponent(wanted)}`, { signal: controller.signal, cache: "no-store" })
        .then((response) => (response.ok ? response.json() : { hits: [] })).then((body: { hits: PhoneSearchHit[] }) => setFound({ q: wanted, hits: body.hits })).catch(() => undefined);
    }, 250);
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [tenantId, open, wanted]);
  const apps = useMemo(() => {
    const groups = filterPhoneSearch(tabs, query, (key) => t(key));
    // The open screen's app comes first; with no query only a short suggestion list shows.
    const sorted = [...groups].sort((a, b) => Number(b.items.some((item) => item.active)) - Number(a.items.some((item) => item.active)));
    const items = sorted.flatMap((group) => group.items.map((item) => ({ ...item, group: group.label })));
    return wanted ? items : items.slice(0, 8);
  }, [tabs, query, wanted, t]);
  const records = found && found.q === wanted ? found.hits : [];
  const empty = apps.length === 0 && records.length === 0;
  const done = (value: boolean) => { setOpen(value); if (!value) { setQuery(""); setFound(null); } };
  return <PhoneSheet open={open} onOpenChange={done}>
    <PhoneSheetTrigger asChild><button type="button" data-phone-search="" aria-label={t("phoneSearch")} className={cn(className, "flex h-11 min-w-0 flex-1 items-center gap-[9px] rounded-[12px] border border-[var(--hv-search-line)] bg-[var(--hv-search)] px-3 text-left text-sm text-[var(--hv-tab)] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50")}><Search aria-hidden="true" className="size-[19px] shrink-0" /><span className="truncate">{t("phoneSearchPill")}</span></button></PhoneSheetTrigger>
    <PhoneSheetContent title={t("phoneSearchTitle")} closeLabel={t("phoneBack")} data-phone-search-menu="" className="h-[92dvh] max-h-[92dvh]">
      {/* shadcn Command (cmdk): the search field and the grouped list; the matching is ours (pages by name here, records from the server). */}
      <Command shouldFilter={false} className="h-auto min-h-0 flex-1 bg-transparent">
        <CommandInput autoFocus aria-label={t("phoneSearch")} placeholder={t("phoneSearchHarvest")} value={query} onValueChange={setQuery}
          wrapperClassName="mb-2 h-11 rounded-[12px] border border-[var(--hv-search-line)] bg-[var(--hv-search)]" />
        <CommandList className="max-h-none flex-1 overflow-y-auto">
          {records.length > 0 && <CommandGroup heading={t("phoneSearchRecords")} data-search-group="records" className="p-0">
            {records.map((hit) => { const Icon = recordIcon[hit.kind]; return <CommandItem key={`${hit.kind}-${hit.id}`} value={`${hit.kind}-${hit.id}`} asChild onSelect={() => { done(false); router.push(hit.href); }} className={rowClass}>
              <Link href={hit.href} onClick={() => done(false)} data-search-kind={hit.kind}><span className={tileClass}><Icon aria-hidden="true" /></span>
                <span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-medium">{hit.title}</span><span className="block truncate text-xs text-[var(--hv-count)]">{t(`phoneSearchKinds.${hit.kind}`)}</span></span></Link>
            </CommandItem>; })}
          </CommandGroup>}
          {apps.length > 0 && <CommandGroup heading={wanted ? t("phoneSearchApps") : t("phoneSuggested")} data-search-group="apps" className="p-0">
            {apps.map(({ id: page, href, label, icon: Icon, active, group }) => <CommandItem key={page} value={`app-${page}`} asChild onSelect={() => { done(false); router.push(href); }} className={rowClass}>
              <Link href={href} onClick={() => done(false)} aria-current={active ? "page" : undefined}><span className={tileClass}><Icon aria-hidden="true" /></span>
                <span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-medium">{t(label)}</span><span className="block truncate text-xs text-[var(--hv-count)]">{t(group)}</span></span></Link>
            </CommandItem>)}
          </CommandGroup>}
        </CommandList>
      </Command>
      {empty && <div role="status"><EmptyState icon={Search} size="compact" title={t("phoneSearchNoMatch")} /></div>}
    </PhoneSheetContent>
  </PhoneSheet>;
}

export function PhoneSearch({ tabs, className = "ms-auto", pill = false, tenantId }: { tabs: PhoneTab[]; /** The ministry whose records the search reads (phone pill only). */ tenantId?: string; /** The reference's full-width search pill instead of the round icon. */ pill?: boolean; /** `ms-auto` pushes it to the right edge; the shell drops it when the bell sits before it. */ className?: string }) {
  const t = useTranslations("ComponentsAppShell");
  const [open, setOpen] = useState(false), [query, setQuery] = useState("");
  const id = useId();
  const shown = useMemo(() => filterPhoneSearch(tabs, query, (key) => t(key)), [tabs, query, t]);
  if (!tabs.length) return null;
  if (pill) return <PhoneSearchSheet tabs={tabs} tenantId={tenantId} className={className} />;
  return <Sheet open={open} onOpenChange={(value) => { setOpen(value); if (!value) setQuery(""); }}>
    <SheetTrigger asChild>{pill ? <button type="button" data-phone-search="" aria-label={t("phoneSearch")} className={cn(className, "flex h-11 min-w-0 flex-1 items-center gap-[9px] rounded-[12px] border border-[var(--hv-search-line)] bg-[var(--hv-search)] px-3 text-left text-sm text-[var(--hv-tab)] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50")}><Search aria-hidden="true" className="size-[19px] shrink-0" /><span className="truncate">{t("phoneSearchPill")}</span></button> : <PhoneRoundButton plain label={t("phoneSearch")} data-phone-search className={cn(className, "lg:hidden")}><Search aria-hidden="true" className="size-[18px] [[data-unified-phone]_&]:size-[21px] [[data-unified-phone]_&]:stroke-[1.75]" /></PhoneRoundButton>}</SheetTrigger>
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
