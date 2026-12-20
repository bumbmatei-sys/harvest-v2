/** Derived from Shadcn UI Kit item sheet6 (free), registry retrieved 2026-12-01, approved 2026-12-01 (Harvest Mobile M1), composed like the create menu. Trigger: button-group15 outline round button (free, approved 2026-12-01); search: tables12 search InputGroup (premium, approved 2026-11-27); empty state: empty-state15 (premium, approved 2026-11-16). Local changes: docs/ui-sources.md. */
"use client";
import Link from "next/link";
import { useId, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { filterPhoneSearch, type PhoneTab } from "@/lib/navigation";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { EmptyState } from "@/components/empty-state";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { PhoneRoundButton } from "./create-button";

/**
 * The phone header's search button and its bottom sheet (founder's prototype "Search Harvest"): every page this viewer can open from the phone
 * menu, grouped by section, filtered by tab, section and page name. Only pages the navigation registry already shows this viewer are listed.
 */
export function PhoneSearch({ tabs, className = "ms-auto", pill = false }: { tabs: PhoneTab[]; /** The reference's full-width search pill instead of the round icon. */ pill?: boolean; /** `ms-auto` pushes it to the right edge; the shell drops it when the bell sits before it. */ className?: string }) {
  const t = useTranslations("ComponentsAppShell");
  const [open, setOpen] = useState(false), [query, setQuery] = useState("");
  const id = useId();
  const shown = useMemo(() => filterPhoneSearch(tabs, query, (key) => t(key)), [tabs, query, t]);
  if (!tabs.length) return null;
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
