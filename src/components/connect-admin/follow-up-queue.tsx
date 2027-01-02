/** Derived from Shadcn UI Kit item tables15 (premium), registry retrieved 2026-11-16, approved 2026-11-16 (Kit PR 6). Visual reference only; local changes: docs/ui-sources.md. The look follows the approved drawings screens-4 `fu` and `dfu`: the shared phone header and drawer, chips, avatars and badges. */
"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ChevronRight, Clock, Ellipsis, Search, User } from "lucide-react";
import { builderFields, BuilderHeader } from "@/components/builder/builder-phone";
import { ChipRow } from "@/components/discover/discover-chips";
import { EmptyState } from "@/components/empty-state";
import { InitialsCircle } from "@/components/initials-circle";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { PhoneSheet, PhoneSheetCheck, PhoneSheetContent, phoneSheetOption } from "@/components/phone-nav/phone-sheet";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { FollowUpCaseState } from "@/lib/follow-up-cases";
import { queueHref, type QueueQuery, type QueueTab, type QueueView } from "@/lib/follow-up-ui";
import { cn } from "@/lib/utils";
import { FollowUpOpenButton } from "./follow-up-open-button";
import { stateBadge } from "./follow-up-badge";

export type QueueRow = { id: string; state: FollowUpCaseState; /** Null for someone who may not open the person. */ name: string | null; who: string; when: string; planned: string; /** "Asked on December 24". */ asked: string };

/**
 * The follow-up list: chips for all, new, mine and done, one row per case and cursor paging. Every state stays reachable from the menu. A person is
 * named only for who may open them; which cases appear is decided by the database policy, never by this component.
 */
export function FollowUpQueue({ tenantId, rows, views, states, query, nextCursor, hasCursor, manage }: {
  tenantId: string; rows: QueueRow[]; views: QueueView[]; states: QueueTab[]; query: QueueQuery; nextCursor: string | null; hasCursor: boolean; manage: boolean;
}) {
  const t = useTranslations("FollowUp"), common = useTranslations("ComponentsAppShell");
  const router = useRouter();
  const [menu, setMenu] = useState(false);
  const urlQuery = query.q ?? "";
  const [search, setSearch] = useState(urlQuery), [seen, setSeen] = useState(urlQuery), [sent, setSent] = useState(urlQuery);
  // Keep the field in sync with URL changes (chips clearing q, browser Back) without overwriting newer typing.
  if (urlQuery !== seen) { setSeen(urlQuery); if (urlQuery !== sent) { setSearch(urlQuery); setSent(urlQuery); } }
  const base = `/workspaces/${tenantId}/connect/follow-up`, campaign = query.campaign;
  const to = (next: Partial<QueueQuery>) => queueHref(base, { state: "all", campaign, ...next });
  // Chips narrow by what is to be done; a campaign's list is narrowed by state only, from the menu.
  const chips = [{ id: "all", label: t("tabs.all"), active: query.state === "all" && !query.view, href: to({}) },
    ...(campaign ? [] : views.map((view) => ({ id: view, label: t(`views.${view}`), active: query.view === view, href: to({ view }) })))];
  // The server searches every case this person may see, not only the rows on screen; the page follows the typing.
  // The same shortening the page does, or a longer text would never match it and the page would read itself again and again.
  const wanted = search.trim().slice(0, 100).trim();
  useEffect(() => {
    if (campaign || wanted === sent) return;
    const timer = setTimeout(() => { setSent(wanted); router.replace(queueHref(base, { ...query, q: wanted || undefined, cursor: undefined }), { scroll: false }); }, 300);
    return () => clearTimeout(timer);
  }, [wanted, sent, query, base, campaign, router]);
  const shown = rows;
  const filtered = query.state !== "all" || query.view !== undefined || campaign !== undefined;
  const badge = (state: FollowUpCaseState) => { const look = stateBadge(state); return <Badge className={cn("shrink-0", look.className)}>{t(`badges.${look.label}`)}</Badge>; };
  // A flex column, so the gap also follows the header, which sits in a `contents` wrapper.
  return <div className="flex flex-col gap-3 max-lg:pb-8 lg:gap-4" data-phone-fullscreen="" data-builder-screen="" data-tablet-screen="list">
    <div className="contents lg:hidden"><BuilderHeader title={t("title")} backHref={`/workspaces/${tenantId}/home`} menu={<PhoneRoundButton label={t("more")} onClick={() => setMenu(true)} data-follow-up-menu=""><Ellipsis aria-hidden="true" className="size-5" /></PhoneRoundButton>} /></div>
    <div className="flex items-center justify-between gap-3 max-lg:hidden">
      <h1 className="text-2xl font-bold tracking-tight">{t("title")}</h1>
      <div className="flex items-center gap-2">{campaign && <Button asChild variant="outline" size="sm"><Link href={queueHref(base, { state: query.state })}>{t("allCampaigns")}</Link></Button>}
        <PhoneRoundButton label={t("more")} onClick={() => setMenu(true)} data-follow-up-menu=""><Ellipsis aria-hidden="true" className="size-5" /></PhoneRoundButton></div>
    </div>
    <div className="flex flex-wrap items-center gap-2">
      {!campaign && <div className={cn("relative w-full lg:w-64", builderFields)}><Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input maxLength={100} aria-label={t("searchPeople")} placeholder={t("searchPeople")} value={search} onChange={(event) => setSearch(event.target.value)} className="h-11! ps-9! max-lg:rounded-[13px]! max-lg:bg-card! max-lg:shadow-search lg:h-10!" /></div>}
      <div className="min-w-0 flex-1"><ChipRow label={t("filterByState")} labelHidden className="mx-0 px-0" chips={chips} /></div>
    </div>
    {campaign && <p className="text-sm text-muted-foreground">{t("campaignFilter")}</p>}
    {shown.length ? <ul aria-label={t("queueLabel")} className="overflow-hidden rounded-2xl border bg-card shadow-soft" data-follow-up-rows="">{shown.map((row) => <li key={row.id} className="border-b border-[var(--hv-row-line)] last:border-b-0">
      <Link href={`${base}/${row.id}`} data-case={row.id} className="flex min-h-16 items-center gap-3 px-4 py-2 outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50">
        <InitialsCircle name={row.name ?? "?"}>{row.name ? undefined : <User aria-hidden="true" className="size-4" />}</InitialsCircle>
        <span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-semibold">{row.name ?? t("request")}</span>
          {/* Who and when are never cut: a long badge beside them makes the line wrap. */}
          <span className="block text-xs break-words text-muted-foreground lg:hidden">{[row.who, row.when, row.planned].filter(Boolean).join(", ")}</span>
          <span className="block truncate text-xs text-muted-foreground max-lg:hidden">{row.planned || row.asked}</span></span>
        <span className="w-40 shrink-0 truncate text-sm text-muted-foreground max-lg:hidden">{row.who || t("nobodyYet")}</span>
        <span className="w-32 shrink-0 truncate text-sm text-muted-foreground max-lg:hidden">{row.when}</span>
        <span className="flex shrink-0 justify-end lg:w-40">{badge(row.state)}</span>
        <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground max-lg:hidden" />
      </Link></li>)}</ul>
      : <EmptyState icon={Clock} title={wanted ? t("noMatch") : filtered ? t("emptyFiltered") : manage ? t("emptyManage") : t("emptyMember")} description={!filtered && !wanted && manage ? t("emptyManageHelp") : undefined}
        action={filtered ? <Button asChild variant="outline" size="responsive"><Link href={base}>{t("showAll")}</Link></Button> : undefined} />}
    {(nextCursor || hasCursor) && <nav aria-label={t("pages")} className="flex flex-wrap items-center justify-between gap-2">
      {hasCursor ? <Button asChild variant="outline" size="responsive"><Link href={queueHref(base, { ...query, cursor: undefined })}>{t("firstPage")}</Link></Button> : <span />}
      {nextCursor ? <Button asChild variant="outline" size="responsive"><Link href={queueHref(base, { ...query, cursor: nextCursor })}>{t("nextPage")}</Link></Button> : null}
    </nav>}
    <PhoneSheet open={menu} onOpenChange={setMenu}>
      {menu && <PhoneSheetContent fit title={t("title")} closeLabel={common("phoneBack")} className="max-h-[90dvh] overflow-y-auto" data-follow-up-menu-drawer="">
        {manage && <div className="py-1"><FollowUpOpenButton tenantId={tenantId} /></div>}
        {campaign && <Link href={queueHref(base, { state: query.state })} className={phoneSheetOption}>{t("allCampaigns")}</Link>}
        <nav aria-label={t("allStates")}>{states.map((state) => <Link key={state} href={to({ state })} onClick={() => setMenu(false)} aria-current={query.state === state ? "page" : undefined} className={phoneSheetOption}>
          {state === "all" ? t("tabs.all") : t(`states.${state}`)}<PhoneSheetCheck show={query.state === state} /></Link>)}</nav>
      </PhoneSheetContent>}
    </PhoneSheet>
  </div>;
}
