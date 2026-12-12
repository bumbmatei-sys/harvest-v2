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

/** Icon tint per pill: the section accents (5.5:1 on every painted surface in every theme), in the prototype's order: sage, blue, violet, sand. */
const toneClass: Record<PhoneCreateTone, string> = { 0: "text-accent-sage", 1: "text-accent-blue", 2: "text-accent-violet", 3: "text-accent-sand" };

/**
 * The + button and its bottom sheet: everything this viewer can create, from any tab, grouped like the founder's prototype (the current tab's
 * group first). The search field filters by group and label; each pill opens the existing create page or the list page's own create dialog.
 */
export function PhoneCreateMenu({ groups, trigger, side = "bottom" }: {
  groups: PhoneCreateGroup[];
  /** The control that opens the menu (default: the phone dock's round + button). The desktop sidebar passes its Create button. */
  trigger?: React.ReactElement;
  /** Bottom sheet on phones; the desktop sidebar opens the same menu from the left, beside the sidebar. */
  side?: "bottom" | "left";
}) {
  const t = useTranslations("ComponentsAppShell");
  const [open, setOpen] = useState(false), [query, setQuery] = useState("");
  const id = useId();
  const shown = useMemo(() => filterPhoneCreate(groups, query, (key) => t(key)), [groups, query, t]);
  if (!groups.length) return null;
  return <Sheet open={open} onOpenChange={(value) => { setOpen(value); if (!value) setQuery(""); }}>
    <SheetTrigger asChild>{trigger ?? <PhoneCreateButton label={t("phoneCreate")} />}</SheetTrigger>
    {/* Focus lands on the sheet, not the search field, so the phone keyboard does not cover the list when it opens. */}
    <SheetContent side={side} aria-describedby={undefined} data-phone-create-menu className={side === "left" ? "overflow-y-auto" : undefined} onOpenAutoFocus={(event) => { event.preventDefault(); (event.currentTarget as HTMLElement | null)?.focus(); }}>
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
            {group.items.map(({ id: kind, href, label, text, icon: Icon, tone }) => <li key={kind} className="min-w-0">
              {/* button-group15's outline round button (the + trigger's own styling), stretched into a 44px pill like the prototype. */}
              <Button asChild variant="outline" className="h-auto min-h-11 w-full min-w-0 justify-start gap-2 whitespace-normal rounded-full bg-card px-3 py-2 text-start">
                <Link href={href} onClick={() => setOpen(false)} data-create-kind={kind}>
                  <Icon aria-hidden="true" className={`size-[15px] shrink-0 ${toneClass[tone]}`} /><span className="min-w-0 [overflow-wrap:anywhere]">{text ?? t(label)}</span>
                </Link>
              </Button>
            </li>)}
          </ul>
        </section>) : <div role="status"><EmptyState icon={Search} size="compact" title={t("createNoMatch")} /></div>}
      </div>
    </SheetContent>
  </Sheet>;
}
