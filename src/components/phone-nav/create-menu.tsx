/** Derived from Shadcn UI Kit item sheet6 (free), registry retrieved 2026-12-01, approved 2026-12-01 (Harvest Mobile M1). Local changes: docs/ui-sources.md. */
"use client";
import Link from "next/link";
import { useId, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { Search } from "lucide-react";
import { filterPhoneCreate, type PhoneCreateGroup, type PhoneCreateTone } from "@/lib/navigation";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { PhoneCreateButton } from "./create-button";

/** Icon tint per pill, from the theme's series tokens (3:1 non-text contrast in every palette), in the prototype's order: sage, blue, violet, sand. */
// TODO(themes PR): move these tints to the accent tokens the upcoming themes PR adds (founder, 3 Dec 2026); until then they stay on the existing --chart-* tokens.
const toneClass: Record<PhoneCreateTone, string> = { 0: "text-chart-2", 1: "text-chart-3", 2: "text-chart-5", 3: "text-chart-1" };

/**
 * The + button and its bottom sheet: everything this viewer can create, from any tab, grouped like the founder's prototype (the current tab's
 * group first). The search field filters by group and label; each pill opens the existing create page or the list page's own create dialog.
 */
export function PhoneCreateMenu({ groups }: { groups: PhoneCreateGroup[] }) {
  const t = useTranslations("ComponentsAppShell");
  const [open, setOpen] = useState(false), [query, setQuery] = useState("");
  const id = useId();
  const shown = useMemo(() => filterPhoneCreate(groups, query, (key) => t(key)), [groups, query, t]);
  if (!groups.length) return null;
  return <Sheet open={open} onOpenChange={(value) => { setOpen(value); if (!value) setQuery(""); }}>
    <SheetTrigger asChild><PhoneCreateButton label={t("phoneCreate")} /></SheetTrigger>
    {/* Focus lands on the sheet, not the search field, so the phone keyboard does not cover the list when it opens. */}
    <SheetContent side="bottom" aria-describedby={undefined} data-phone-create-menu onOpenAutoFocus={(event) => { event.preventDefault(); (event.currentTarget as HTMLElement | null)?.focus(); }}>
      <SheetHeader className="pb-0"><SheetTitle>{t("phoneCreate")}</SheetTitle></SheetHeader>
      <div className="relative mx-4">
        <Search aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input type="search" className="min-h-11 ps-9" aria-label={t("createSearch")} placeholder={t("createSearchPlaceholder")} value={query} onChange={(event) => setQuery(event.target.value)} />
      </div>
      <div className="flex flex-col gap-4 px-4 pb-4">
        {shown.length ? shown.map((group) => <section key={group.id} aria-labelledby={`${id}-${group.id}`} data-create-group={group.id}>
          <h3 id={`${id}-${group.id}`} className="mb-2 px-0.5 text-xs font-medium text-muted-foreground">{t(group.label)}</h3>
          <ul className="grid grid-cols-2 gap-2">
            {group.items.map(({ id: kind, href, label, icon: Icon, tone }) => <li key={kind} className="min-w-0">
              <Link href={href} onClick={() => setOpen(false)} data-create-kind={kind}
                className="flex min-h-11 w-full min-w-0 items-center gap-2 rounded-full border bg-card px-3 py-2 text-start text-sm font-medium outline-none transition-colors hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50">
                <Icon aria-hidden="true" className={`size-[15px] shrink-0 ${toneClass[tone]}`} /><span className="min-w-0 [overflow-wrap:anywhere]">{t(label)}</span>
              </Link>
            </li>)}
          </ul>
        </section>) : <p role="status" className="px-1 py-4 text-center text-sm text-muted-foreground">{t("createNoMatch")}</p>}
      </div>
    </SheetContent>
  </Sheet>;
}
