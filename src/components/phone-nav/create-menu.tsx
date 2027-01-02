/** Derived from Shadcn UI Kit item sheet6 (free), registry retrieved 2026-12-01, approved 2026-12-01 (Harvest Mobile M1). Pills: button-group15 outline round button (free, approved 2026-12-01); search: tables12 search InputGroup (premium, approved 2026-11-27); empty state: empty-state15 (premium, approved 2026-11-16). Local changes: docs/ui-sources.md. */
"use client";
import { EarlyTap } from "@/components/early-tap";
import { navigationBlocked } from "@/hooks/use-unsaved-changes-guard";
import * as React from "react";
import Link from "next/link";
import { createContext, useContext, useId, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { ChevronRight, Search } from "lucide-react";
import { filterPhoneCreate, type PhoneCreateGroup, type PhoneCreateTone } from "@/lib/navigation";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { EmptyState } from "@/components/empty-state";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Command, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils";
import { PhoneCreateButton } from "./create-button";
import { AppTile } from "./app-dock";
import { createKindApp, phoneAppPresentation, phoneCreateOrder, phoneCreateRows } from "@/lib/phone-apps";
import { PhoneSheet, PhoneSheetContent } from "./phone-sheet";
import { QuickCreateHost } from "@/components/quick-create/quick-create-later";
import type { QuickCreate } from "@/lib/quick-create";

/** Icon tint per pill: the section accents (5.5:1 on every painted surface in every theme), in the prototype's order: sage, blue, violet, sand. */
const toneClass: Record<PhoneCreateTone, string> = { 0: "text-accent-sage", 1: "text-accent-blue", 2: "text-accent-violet", 3: "text-accent-sand" };

const QuickCreateOpener = createContext<((draft: QuickCreate) => void) | null>(null);

/** Holds the open quick-create form above the shell's Create menus: they come and go with the width (sidebar or dock), and an open form must not. */
export function QuickCreateProvider({ ministryName, children }: { ministryName?: string; children: React.ReactNode }) {
  const [quick, setQuick] = useState<QuickCreate | null>(null);
  return <QuickCreateOpener.Provider value={setQuick}>
    {children}
    <QuickCreateHost create={quick} ministryName={ministryName} onClose={() => setQuick(null)} />
  </QuickCreateOpener.Provider>;
}

/**
 * The + button and its bottom sheet: everything this viewer can create, from any tab, grouped like the founder's prototype (the current tab's
 * group first). The search field filters by group and label; each pill opens the existing create page or the list page's own create dialog.
 */
export function PhoneCreateMenu({ groups, trigger, side = "bottom", suggested, ministryName, personal = false }: {
  ministryName?: string;
  /** Kinds the open screen suggests (phone sheet only): grouped into a highlighted "Suggested here" section at the top. */
  suggested?: ReadonlySet<string>;
  /** The personal sheet (missing-screens reference, `create()`): a "Personal" line over plain rows with a chevron, suggested rows highlighted first; no search. */
  personal?: boolean;
  groups: PhoneCreateGroup[];
  /** The control that opens the menu (default: the phone dock's round + button). The desktop sidebar passes its Create button. */
  trigger?: React.ReactElement;
  /** Bottom sheet on phones; the desktop sidebar opens the same menu from the left, beside the sidebar. */
  side?: "bottom" | "left";
}) {
  const t = useTranslations("ComponentsAppShell");
  // Inside the app shell the form is held by QuickCreateProvider; elsewhere (the personal dock) by the menu itself.
  const shared = useContext(QuickCreateOpener);
  const [quick, setOwnQuick] = useState<QuickCreate | null>(null), setQuick = shared ?? setOwnQuick;
  const [open, setOpen] = useState(false), [query, setQuery] = useState(""), [phoneSheet, setPhoneSheet] = useState(false), [keyboard, setKeyboard] = useState(false);
  const id = useId(), router = useRouter();
  const shown = useMemo(() => filterPhoneCreate(groups, query, (key) => t(key)), [groups, query, t]);
  const wanted = query.trim().toLocaleLowerCase();
  const rows = useMemo(() => {
    const order = (id: string) => { const at = (phoneCreateOrder as readonly string[]).indexOf(id); return at < 0 ? phoneCreateOrder.length : at; };
    // The personal sheet says what a community row does ("Post in Discipleship"), not just the community's name.
    return groups.flatMap((group) => group.items.map((item) => ({ group, item, name: item.text ? (personal && group.id === "communityPost" ? t("createPostIn", { community: item.text }) : item.text) : t((phoneCreateRows[item.id]?.label ?? item.label) as never) })))
      .filter(({ group, name }) => !wanted || `${t(group.label)} ${name}`.toLocaleLowerCase().includes(wanted))
      .map((row, index) => ({ row, index })).sort((a, b) => Number(suggested?.has(b.row.item.id) ?? false) - Number(suggested?.has(a.row.item.id) ?? false)
        || order(a.row.item.id) - order(b.row.item.id) || a.index - b.index).map(({ row }) => row);
  }, [groups, wanted, t, suggested, personal]);
  const suggestedRows = useMemo(() => (!wanted && suggested?.size ? rows.filter(({ item }) => suggested.has(item.id)) : []), [rows, suggested, wanted]);
  const regularRows = useMemo(() => (suggestedRows.length ? rows.filter(({ item }) => !suggested?.has(item.id)) : rows), [rows, suggested, suggestedRows.length]);
  if (!groups.length) return null;
  const close = (value: boolean) => { setOpen(value); if (!value) { setQuery(""); setKeyboard(false); } };
  // The unified phone opens the same shared bottom sheet as every other menu (founder, 19 Dec 2026): decided when the menu opens, so nothing differs between server and client.
  const opener = trigger ?? <PhoneCreateButton label={t("phoneCreate")} />;
  const phoneOpener = side === "bottom" ? React.cloneElement(opener as React.ReactElement<{ onClick?: (event: React.MouseEvent) => void }>, { onClick: (event: React.MouseEvent) => {
    (opener.props as { onClick?: (event: React.MouseEvent) => void }).onClick?.(event);
    setPhoneSheet(document.querySelector("[data-unified-phone]") !== null && window.matchMedia("(max-width: 1023.98px)").matches);
  } }) : opener;
  const renderRow = ({ group, item, name }: (typeof rows)[number], highlighted: boolean) => {
    const kind = item.id, own = phoneCreateRows[kind];
    return <CommandItem key={`${group.id}-${kind}`} value={`${group.id}-${kind}`} asChild
      onSelect={() => { close(false); if (item.quick) setQuick(item.quick); else if (!navigationBlocked(item.href)) router.push(item.href); }}
      className={cn(
        "gap-3 rounded-[12px] hover:bg-[var(--hv-icon-hover)] data-[selected=true]:bg-transparent [[data-keys]_&]:data-[selected=true]:bg-[var(--hv-icon-hover)]",
        highlighted ? "min-h-14 px-2 py-2.5" : cn("min-h-14 py-[11px]", personal ? "px-0" : "px-1"),
      )}>
      <Link href={item.href} onClick={(event) => { close(false); if (item.quick) { event.preventDefault(); setQuick(item.quick); } }} data-create-kind={kind} data-create-group={group.id} data-suggested={highlighted ? "" : undefined} aria-label={name}>
        <AppTile app={{ icon: own?.icon ?? item.icon, tone: phoneAppPresentation(createKindApp[kind] ?? "communities").tone }} className={personal && !highlighted ? "size-8 rounded-[9px]" : highlighted ? "size-10 rounded-[12px]" : "size-[37px] rounded-[11px]"} />
        <span className="min-w-0 flex-1">
          <span className={cn("block truncate [overflow-wrap:anywhere]", highlighted ? "text-[15px] font-semibold text-foreground" : cn("font-medium", personal ? "text-sm" : "text-[15px]"))}>{name}</span>
          {(!personal || highlighted) && <span className="block truncate text-xs text-[var(--hv-count)]">{t.has(`createDescriptions.${kind}` as never) ? t(`createDescriptions.${kind}` as never) : t(group.label)}</span>}
        </span>
        {personal && <ChevronRight aria-hidden="true" className="text-muted-foreground size-4 shrink-0 rtl:rotate-180" />}
      </Link>
    </CommandItem>;
  };
  const list = <>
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
            {group.items.map(({ id: kind, href, label, text, icon: Icon, tone, quick: draft }) => <li key={kind} className="min-w-0">
              {/* button-group15's outline round button (the + trigger's own styling), stretched into a 44px pill like the prototype. */}
              <Button asChild variant="outline" className="h-auto min-h-11 w-full min-w-0 justify-start gap-2 whitespace-normal rounded-full bg-card px-3 py-2 text-start">
                <Link href={href} onClick={(event) => { setOpen(false); if (draft) { event.preventDefault(); setQuick(draft); } }} data-create-kind={kind}>
                  <Icon aria-hidden="true" className={`size-[15px] shrink-0 ${toneClass[tone]}`} /><span className="min-w-0 [overflow-wrap:anywhere]">{text ?? t(label)}</span>
                </Link>
              </Button>
            </li>)}
          </ul>
        </section>) : <div role="status"><EmptyState icon={Search} size="compact" title={t("createNoMatch")} /></div>}
      </div>
  </>;
  return <>
  {!shared && <QuickCreateHost create={quick} ministryName={ministryName} onClose={() => setOwnQuick(null)} />}
  <PhoneSheet open={open && phoneSheet} onOpenChange={close}>
    <PhoneSheetContent title={t("phoneCreate")} closeLabel={t("phoneBack")} className="pb-0" onOpenAutoFocus={(event) => { event.preventDefault(); (event.currentTarget as HTMLElement | null)?.focus(); }}>
      {/* shadcn Command (cmdk) draws the search and the list; the filtering is ours (group and label, `filterPhoneCreate`). */}
      <Command shouldFilter={false} data-keys={keyboard ? "" : undefined} onKeyDown={() => setKeyboard(true)} className="h-auto min-h-0 flex-1 bg-transparent">
        {personal ? <p className="text-muted-foreground mb-1 text-xs font-medium">{t("createPersonal")}</p>
          : <CommandInput aria-label={t("createSearch")} placeholder={t("createSearchPlaceholder")} value={query} onValueChange={setQuery} className="h-11"
            wrapperClassName="mb-2 h-11 rounded-[12px] border-0 bg-[var(--hv-field)]" />}
        <CommandList className="max-h-none flex-1 overflow-y-auto pb-[calc(24px+env(safe-area-inset-bottom))]">
          {suggestedRows.length > 0 && (
            <div data-suggested-section="" role="group" aria-labelledby={`${id}-suggested`} className="mb-2 rounded-[16px] border border-primary/20 bg-primary/[0.08] p-2">
              <p id={`${id}-suggested`} className="px-2 pt-1 pb-1 text-xs font-semibold text-primary">{t("phoneSuggestedHere")}</p>
              <div className="flex flex-col gap-0.5">
                {suggestedRows.map((row) => renderRow(row, true))}
              </div>
            </div>
          )}
          {suggestedRows.length > 0 && regularRows.length > 0 && <div className="my-2 border-t border-border" aria-hidden="true" />}
          {regularRows.map((row) => renderRow(row, false))}
        </CommandList>
      </Command>
      {rows.length === 0 && <div role="status"><EmptyState icon={Search} size="compact" title={t("createNoMatch")} /></div>}
    </PhoneSheetContent>
  </PhoneSheet>
  <Sheet open={open && !phoneSheet} onOpenChange={close}>
    <EarlyTap><SheetTrigger asChild>{phoneOpener}</SheetTrigger></EarlyTap>
    {/* Focus lands on the sheet, not the search field, so the phone keyboard does not cover the list when it opens. */}
    {/* Beside the sidebar it is the same centred window as every other create window, with its round close (founder, 24 Dec 2026).
        Focus lands on the sheet, not the search field, so the phone keyboard does not cover the list when it opens. */}
    {side === "left"
      ? <PhoneSheetContent title={t("phoneCreate")} closeLabel={t("phoneBack")} data-phone-create-menu onOpenAutoFocus={(event) => { event.preventDefault(); (event.currentTarget as HTMLElement | null)?.focus(); }}>
        <div className="-mx-4 flex flex-col gap-4">{list}</div>
      </PhoneSheetContent>
      : <SheetContent side={side} aria-describedby={undefined} data-phone-create-menu onOpenAutoFocus={(event) => { event.preventDefault(); (event.currentTarget as HTMLElement | null)?.focus(); }}>
        <SheetHeader className="pb-0"><SheetTitle>{t("phoneCreate")}</SheetTitle></SheetHeader>
        {list}
      </SheetContent>}
  </Sheet>
  </>;
}
