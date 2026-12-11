/** Harvest-owned: no kit code of its own. The round More button is button-group15's PhoneRoundButton (approved 2026-12-01) opening the shared DropdownMenu, as the other phone lists' More menus (Ledger, Volunteers). Notes: docs/ui-sources.md. */
"use client";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { CalendarDays, CalendarRange, Ellipsis, List, Rows3 } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";

/** Phones only: the event views (list, month, week, day) in the list header's More menu; desktop keeps its view switcher. */
export function EventsPhoneMenu({ base, month, date }: { base: string; month: string; date: string }) {
  const t = useTranslations("Events");
  const views = [
    { id: "list", href: base, icon: List, label: t("list") },
    { id: "calendar", href: `${base}?view=calendar&month=${month}`, icon: CalendarDays, label: t("month") },
    { id: "week", href: `${base}?view=week&date=${date}`, icon: CalendarRange, label: t("week") },
    { id: "day", href: `${base}?view=day&date=${date}`, icon: Rows3, label: t("day") },
  ];
  return <DropdownMenu>
    <DropdownMenuTrigger asChild><PhoneRoundButton label={t("moreActions")} className="lg:hidden" data-events-more=""><Ellipsis aria-hidden="true" className="size-5" /></PhoneRoundButton></DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="w-52">
      <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">{t("viewLabel")}</DropdownMenuLabel>
      {views.map((view) => <DropdownMenuItem key={view.id} asChild className="min-h-11"><Link href={view.href} prefetch={false}><view.icon aria-hidden="true" />{view.label}</Link></DropdownMenuItem>)}
    </DropdownMenuContent>
  </DropdownMenu>;
}
