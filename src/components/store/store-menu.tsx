/** Harvest-owned composition, no kit code: the computer's way between the Store pages (and Created | Purchased) from the page header's "…" menu, with Back on the pages that are not the lists. */
"use client";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ArrowLeft, Check, Ellipsis } from "lucide-react";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { ShellHeaderPortal } from "@/components/shell-header-slot";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { UpLink } from "@/components/shared/up-link";

export type StoreEntry = { id: string; label: string; href: string; active: boolean };

export function StoreMenu({ pages, views = [], back }: { pages: StoreEntry[]; views?: StoreEntry[]; back?: string }) {
  const t = useTranslations("ComponentsAppShell");
  const item = (entry: StoreEntry) => <DropdownMenuItem key={entry.id} asChild className="min-h-11">
    <Link href={entry.href} aria-current={entry.active ? "page" : undefined}><span className="min-w-0 flex-1 truncate">{entry.label}</span>{entry.active && <Check aria-hidden="true" />}</Link></DropdownMenuItem>;
  return <ShellHeaderPortal><div className="ms-auto flex items-center gap-2 max-lg:hidden" data-store-menu="">
    {back && <PhoneRoundButton asChild label={t("phoneBack")}><UpLink href={back}><ArrowLeft aria-hidden="true" className="size-5 rtl:rotate-180" /></UpLink></PhoneRoundButton>}
    <DropdownMenu><DropdownMenuTrigger asChild><PhoneRoundButton label={t("products")}><Ellipsis aria-hidden="true" className="size-5" /></PhoneRoundButton></DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">{pages.map(item)}{views.length > 0 && <><DropdownMenuSeparator />{views.map(item)}</>}</DropdownMenuContent></DropdownMenu>
  </div></ShellHeaderPortal>;
}
