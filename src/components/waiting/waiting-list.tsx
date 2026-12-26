/** Harvest-owned composition of the approved follow-up list's parts (drawings u07-waiting and screens-4 `fu`): shared header, sheet, initials, badge. */
"use client";
import Link from "next/link";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { ChevronRight, Ellipsis, Hourglass, Search, User } from "lucide-react";
import { builderFields, BuilderHeader } from "@/components/builder/builder-phone";
import { ChipRow } from "@/components/discover/discover-chips";
import { EmptyState } from "@/components/empty-state";
import { InitialsCircle } from "@/components/initials-circle";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { PhoneSheet, PhoneSheetCheck, PhoneSheetContent, phoneSheetOption } from "@/components/phone-nav/phone-sheet";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { waitingKinds, type WaitingKind, type WaitingRow } from "@/lib/waiting";
import { cn } from "@/lib/utils";

const tabPaths = { followUp: "follow-up", links: "links", responses: "responses", waiting: "waiting", referrals: "referrals" } as const;

export function WaitingList({ tenantId, rows, kind, tabs }: { tenantId: string; rows: (Omit<WaitingRow, "since"> & { when: string })[]; kind?: WaitingKind; tabs: (keyof typeof tabPaths)[] }) {
  const t = useTranslations("Waiting"), common = useTranslations("ComponentsAppShell");
  const [menu, setMenu] = useState(false), [search, setSearch] = useState("");
  const base = `/workspaces/${tenantId}/connect/waiting`, wanted = search.trim().toLocaleLowerCase();
  // A team invitation is told by the role it offers; every other row by what was asked.
  const about = (row: { kind: WaitingKind; about: string }) => row.kind === "team" && row.about ? t(`roles.${row.about}` as never) : row.about;
  const shown = wanted ? rows.filter((row) => `${row.name ?? t("unnamed")} ${about(row)}`.toLocaleLowerCase().includes(wanted)) : rows;
  return <div className="flex flex-col gap-3 max-lg:pb-8 lg:gap-4" data-phone-fullscreen="" data-builder-screen="" data-tablet-screen="list">
    <div className="contents lg:hidden"><BuilderHeader title={t("title")} backHref={`/workspaces/${tenantId}/home`} menu={<PhoneRoundButton label={t("filter")} onClick={() => setMenu(true)} data-waiting-menu=""><Ellipsis aria-hidden="true" className="size-5" /></PhoneRoundButton>} /></div>
    <h1 className="text-2xl font-bold tracking-tight max-lg:hidden">{t("title")}</h1>
    <div className="flex flex-wrap items-center gap-2 max-lg:hidden">
      <div className={cn("relative w-64", builderFields)}><Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input aria-label={t("search")} placeholder={t("search")} value={search} onChange={(event) => setSearch(event.target.value)} className="h-10! ps-9!" /></div>
      <div className="min-w-0 flex-1"><ChipRow label={t("tabsLabel")} labelHidden className="mx-0 px-0" chips={tabs.map((tab) => ({ id: tab, label: t(`tabs.${tab}`), active: tab === "waiting", href: `/workspaces/${tenantId}/connect/${tabPaths[tab]}` }))} /></div>
    </div>
    {shown.length ? <ul aria-label={t("title")} className="overflow-hidden rounded-2xl border bg-card shadow-soft" data-waiting-rows="">{shown.map((row) => <li key={`${row.kind}:${row.id}`} className="relative after:absolute after:inset-x-4 after:bottom-0 after:h-px after:bg-[var(--hv-row-line)] last:after:hidden">
      <Link href={row.href} prefetch={false} data-waiting={row.kind} className="flex min-h-16 items-center gap-3 px-4 py-2 outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50">
        <InitialsCircle name={row.name ?? "?"}>{row.name ? undefined : <User aria-hidden="true" className="size-4" />}</InitialsCircle>
        <span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-semibold">{row.name ?? t("unnamed")}</span>
          {/* What was asked may be cut short; the day never is. */}
          <span className="flex text-xs text-muted-foreground">{about(row) ? <><span className="truncate">{t("aboutThen", { about: about(row) })}</span><span className="shrink-0 whitespace-pre">{t("thenSince", { date: row.when })}</span></>
            : <span>{t("since", { date: row.when })}</span>}</span></span>
        <Badge variant="secondary" className="shrink-0 lg:w-24 lg:justify-center">{t(`kinds.${row.kind}`)}</Badge>
        <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground max-lg:hidden" />
      </Link></li>)}</ul>
      : <EmptyState illustration={wanted || kind ? undefined : "emptyWaiting"} icon={Hourglass} title={wanted ? t("noMatch") : kind ? t("emptyKind") : t("empty")}
        action={kind && !wanted ? <Button asChild variant="outline" size="responsive"><Link href={base}>{t("showAll")}</Link></Button> : undefined} />}
    <PhoneSheet open={menu} onOpenChange={setMenu}>
      {menu && <PhoneSheetContent fit title={t("title")} closeLabel={common("phoneBack")} data-waiting-filters="">
        <nav aria-label={t("filter")}>{[undefined, ...waitingKinds].map((value) => <Link key={value ?? "all"} href={value ? `${base}?kind=${value}` : base} onClick={() => setMenu(false)}
          aria-current={kind === value ? "page" : undefined} className={phoneSheetOption}>{value ? t(`kinds.${value}`) : t("all")}<PhoneSheetCheck show={kind === value} /></Link>)}</nav>
      </PhoneSheetContent>}
    </PhoneSheet>
  </div>;
}
