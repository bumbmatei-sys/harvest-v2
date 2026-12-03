/** Derived from Shadcn UI Kit item sheet6 (free), registry retrieved 2026-12-01, approved 2026-12-01 (Harvest Mobile M1). Pills: button-group15 outline round button (free, approved 2026-12-01); search: tables12 search InputGroup (premium, approved 2026-11-27); empty state: empty-state15 (premium, approved 2026-11-16). Local changes: docs/ui-sources.md. */
"use client";
import Link from "next/link";
import { useId, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { Search } from "lucide-react";
import { filterPhoneCreate, type PhoneCreateGroup, type PhoneCreateTone } from "@/lib/navigation";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { EmptyState } from "@/components/empty-state";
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
      {/* tables12's search InputGroup (as in the fundraising list), 44px on phones. */}
      <div className="px-4">
        <InputGroup className="w-full min-h-11">
          <InputGroupAddon><Search aria-hidden="true" /></InputGroupAddon>
          <InputGroupInput type="search" aria-label={t("createSearch")} placeholder={t("createSearchPlaceholder")} value={query} onChange={(event) => setQuery(event.target.value)} />
        </InputGroup>
      </div>
      <div className="flex flex-col gap-4 px-4 pb-4">
        {shown.length ? shown.map((group) => <section key={group.id} aria-labelledby={`${id}-${group.id}`} data-create-group={group.id}>
          <h3 id={`${id}-${group.id}`} className="mb-2 px-0.5 text-xs font-medium text-muted-foreground">{t(group.label)}</h3>
          <ul className="grid grid-cols-2 gap-2">
            {group.items.map(({ id: kind, href, label, icon: Icon, tone }) => <li key={kind} className="min-w-0">
              {/* button-group15's outline round button (the + trigger's own styling), stretched into a 44px pill like the prototype. */}
              <Button asChild variant="outline" className="h-auto min-h-11 w-full min-w-0 justify-start gap-2 whitespace-normal rounded-full bg-card px-3 py-2 text-start">
                <Link href={href} onClick={() => setOpen(false)} data-create-kind={kind}>
                  <Icon aria-hidden="true" className={`size-[15px] shrink-0 ${toneClass[tone]}`} /><span className="min-w-0 [overflow-wrap:anywhere]">{t(label)}</span>
                </Link>
              </Button>
            </li>)}
          </ul>
        </section>) : <div role="status"><EmptyState icon={Search} size="compact" title={t("createNoMatch")} /></div>}
      </div>
    </SheetContent>
  </Sheet>;
}
