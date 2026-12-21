"use client";
import { usePhoneList } from "@/hooks/use-phone-list";
import { useUnifiedPhone } from "@/hooks/use-unified-phone";
import Link from "next/link";
import { useState } from "react";
import { PhoneMoreSheet } from "@/components/phone-nav/phone-more-sheet";
import { useTranslations } from "next-intl";
import { ChevronRight, MessagesSquare, PenLine, Plus, Search, Settings, Trophy, UsersRound } from "lucide-react";
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from "@/components/ui/item";
import { communityPointsHref } from "@/lib/navigation";
import { DataTable, type DataTableColumn, type DataTableRow } from "@/components/data-table";
import { EmptyState } from "@/components/empty-state";
import { StatusBadge } from "@/components/status-badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { defineStatusTones } from "@/lib/status-tone";
import { memberInitials } from "@/lib/community-members";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { ChipRow } from "@/components/discover/discover-chips";
import { AppTile } from "@/components/phone-nav/app-dock";
import { phoneListFlat, phoneListSlot } from "@/components/phone-nav/phone-list-head";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { useOpenFromMinistry } from "@/components/communities/community-return";

/** The Created and Joined views as phone pills (the desktop shows them as ViewPills): links, the address is the state. */
export type CommunityViews = { created: string; joined: string; active: "created" | "joined" };

/**
 * The phone list header of both Communities views (founder rule, 5 Dec 2026), placed by the page's PhoneListHead: the search with the round add button
 * (Created, for managers: it opens the page's own create dialog through `?create=community`), the Created and Joined pills, then the count.
 * On unified phone, the ••• sheet is always available (with view switch links) and search uses the shared Input primitive.
 */
function CommunitiesPhoneHead({ views, query, onQuery, count, add, unified }: { views: CommunityViews; query: string; onQuery: (value: string) => void; count: number; add: string | null; unified: boolean }) {
  const t = useTranslations("CommunitiesPage"), v = useTranslations("ViewPills");
  const viewActions = ([
    { id: "created", label: v("created"), icon: PenLine, href: views.created, checked: views.active === "created" },
    { id: "joined", label: v("joined"), icon: UsersRound, href: views.joined, checked: views.active === "joined" },
  ] as const);
  return <div {...phoneListFlat} className="hidden phone-list:block" data-density="compact">
    {unified ? (
      <div {...phoneListSlot("lead")} className="relative">
        <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <Input type="search" value={query} onChange={(event) => onQuery(event.target.value)} aria-label={t("search")} placeholder={t("search")} className="min-h-11 rounded-[12px] border-border bg-card ps-9 dark:bg-card" />
      </div>
    ) : (
      <div {...phoneListSlot("lead")}><InputGroup className="w-full min-h-11"><InputGroupAddon><Search /></InputGroupAddon>
        <InputGroupInput type="search" className="min-h-11" value={query} onChange={(event) => onQuery(event.target.value)} placeholder={t("search")} aria-label={t("search")} /></InputGroup></div>
    )}
    {(add || unified) && <div data-list-actions {...phoneListSlot("actions")} className="flex shrink-0 items-center gap-1">
      <PhoneMoreSheet title={t("title")} actions={[...viewActions]} />
      {add && <PhoneRoundButton asChild label={t("newCommunity")} data-list-add><Link href={add} scroll={false}><Plus aria-hidden="true" className="size-5" /></Link></PhoneRoundButton>}</div>}
    <div {...phoneListSlot("chips")}><ChipRow label={v("communitiesLabel")} labelHidden className="mx-0 px-0" chips={(["created", "joined"] as const).map((id) => ({ id, label: v(id), href: views[id], active: views.active === id }))} /></div>
    <p data-phone-count {...phoneListSlot("count")} className="text-xs text-muted-foreground">{t("phoneCount", { count })}</p>
  </div>;
}
const matches = (name: string, query: string) => !query.trim() || name.toLowerCase().includes(query.trim().toLowerCase());

const communityTone = defineStatusTones({ published: "success", draft: "neutral", archived: "pending" });
/** `picture`: the community picture's image address (0188), or null for the initials. */
export type CommunityListItem = { id: string; name: string; status: "draft" | "published" | "archived"; visibility: "listed" | "unlisted" | "hidden"; picture: string | null };

/** The ministry's communities, as a table (cards on legacy phones, flat rows on unified phone). Data and permissions come from the page. */
export function CommunitiesTable({ tenantId, communities: all, manage, views }: { tenantId: string; communities: CommunityListItem[]; manage: boolean; views: CommunityViews }) {
  const t = useTranslations("CommunitiesPage");
  const [query, setQuery] = useState(""), communities = all.filter((community) => matches(community.name, query)), phoneList = usePhoneList(), unified = useUnifiedPhone();
  const columns: DataTableColumn[] = [
    { id: "name", header: t("name"), card: "title" }, { id: "status", header: t("status") }, { id: "visibility", header: t("visibility") }, { id: "points", header: t("points"), align: "end" },
  ];
  const rows: DataTableRow[] = communities.map((community) => ({ id: community.id, label: community.name, cells: {
    name: <Link className="inline-flex min-h-11 items-center gap-3 font-medium underline-offset-4 hover:underline lg:min-h-0" href={`/workspaces/${tenantId}/communities/${community.id}/edit`}>
      <Avatar aria-hidden="true" className="rounded-lg border">
        {community.picture && <AvatarImage src={community.picture} alt="" className="object-cover" data-community-picture />}
        <AvatarFallback className="rounded-lg text-xs font-semibold">{memberInitials(community.name)}</AvatarFallback>
      </Avatar>{community.name}</Link>,
    status: <StatusBadge tone={communityTone(community.status)} label={t(`statuses.${community.status}`)} />,
    visibility: t(`visibilities.${community.visibility}`),
    points: <Link className="text-muted-foreground hover:text-foreground inline-flex min-h-11 items-center gap-2 text-sm underline-offset-4 hover:underline lg:min-h-0" href={communityPointsHref(tenantId, community.id)} prefetch={false}><Trophy aria-hidden="true" className="size-4" />{t("points")}</Link>,
  } }));
  const empty = query.trim() && all.length ? <EmptyState icon={Search} title={t("noMatches")} size="compact" /> : <EmptyState icon={MessagesSquare} title={t(manage ? "emptyManage" : "empty")} />;
  // Phones (Harvest Mobile M8; unified phone uses flat divided Item rows with AppTile, StatusBadge and ChevronRight; legacy phone keeps list-block29 cards). Desktop keeps the table.
  return <>
    <CommunitiesPhoneHead views={views} query={query} onQuery={setQuery} count={communities.length} add={manage ? `${views.created}?create=community` : null} unified={unified} />
    <div {...phoneListFlat} className="hidden phone-list:block">{communities.length ? (
      unified ? (
        <ItemGroup className="gap-0" role="list" aria-label={t("title")} data-community-rows="">
          {communities.map((community) => <div key={community.id} role="listitem" className="border-b last:border-b-0" data-community-row={community.id}>
            <Item asChild size="sm" variant="outline" className="min-h-16 w-full flex-nowrap rounded-none border-0 px-0 py-2.5 text-start">
              <Link href={`/workspaces/${tenantId}/communities/${community.id}/edit`}>
                {community.picture ? (
                  <Avatar aria-hidden="true" className="size-10 shrink-0 rounded-xl border">
                    <AvatarImage src={community.picture} alt="" className="object-cover" data-community-picture />
                    <AvatarFallback className="rounded-xl text-xs font-semibold">{memberInitials(community.name)}</AvatarFallback>
                  </Avatar>
                ) : (
                  <AppTile app={{ icon: MessagesSquare, tone: "lime" }} className="size-10 rounded-xl [&>svg]:size-[18px]" />
                )}
                <ItemContent className="min-w-0 flex-1 gap-0.5">
                  <ItemTitle className="block w-full truncate">{community.name}</ItemTitle>
                  <ItemDescription className="truncate text-xs">{t(`visibilities.${community.visibility}`)}</ItemDescription>
                </ItemContent>
                <ItemActions className="shrink-0 gap-2">
                  <StatusBadge tone={communityTone(community.status)} label={t(`statuses.${community.status}`)} />
                  <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground" />
                </ItemActions>
              </Link>
            </Item>
          </div>)}
        </ItemGroup>
      ) : (
        <ItemGroup className="gap-3" aria-label={t("title")} data-community-rows="">
          {communities.map((community) => <div key={community.id} role="listitem" data-community-row={community.id}>
            <Item asChild variant="outline" className="min-h-16 rounded-2xl bg-card shadow-soft"><Link href={`/workspaces/${tenantId}/communities/${community.id}/edit`}>
              <ItemMedia className="self-start"><Avatar aria-hidden="true" className="size-10 rounded-[10px] border">
                {community.picture && <AvatarImage src={community.picture} alt="" className="object-cover" data-community-picture />}
                <AvatarFallback className="rounded-[10px] text-xs font-semibold">{memberInitials(community.name)}</AvatarFallback></Avatar></ItemMedia>
              <ItemContent className="min-w-0 gap-1">
                <ItemTitle className="w-full min-w-0 justify-between gap-2"><span className="truncate">{community.name}</span><StatusBadge tone={communityTone(community.status)} label={t(`statuses.${community.status}`)} /></ItemTitle>
                <ItemDescription className="truncate text-xs">{t(`visibilities.${community.visibility}`)}</ItemDescription>
              </ItemContent>
              <ItemActions><Settings aria-hidden="true" className="size-4 text-muted-foreground" /></ItemActions>
            </Link></Item>
          </div>)}
        </ItemGroup>
      )
    ) : phoneList && empty}</div>
    <div className="phone-list:hidden"><DataTable label={t("title")} columns={columns} rows={rows} empty={!phoneList && empty} /></div>
  </>;
}

export type JoinedCommunity = { slug: string; name: string; role: "owner" | "admin" | "moderator" | "contributor" | "member" };
/**
 * Communities the signed-in person joined, from any ministry (the Communities page's Joined view, founder 6 Dec 2026), in the same table (flat rows on unified phone). Each opens at
 * `openBase` (the ministry's address for it: in the ministry shell on the desktop, its own shell on phones). `explore` is where the empty state points.
 */
export function JoinedCommunitiesTable({ communities: all, explore, openBase, views }: { communities: JoinedCommunity[]; explore: string; openBase: string; views: CommunityViews }) {
  const t = useTranslations("CommunitiesPage");
  const [query, setQuery] = useState(""), communities = all.filter((community) => matches(community.name, query)), open = useOpenFromMinistry(), unified = useUnifiedPhone();
  const columns: DataTableColumn[] = [{ id: "name", header: t("name"), card: "title" }, { id: "role", header: t("role") }, { id: "open", header: t("open"), srOnlyHeader: true, align: "end", card: "actions" }];
  const rows: DataTableRow[] = communities.map((community) => ({ id: community.slug, label: community.name, cells: {
    name: <span className="inline-flex min-h-11 items-center gap-3 font-medium lg:min-h-0">
      <Avatar aria-hidden="true" className="rounded-lg border"><AvatarFallback className="rounded-lg text-xs font-semibold">{memberInitials(community.name)}</AvatarFallback></Avatar>{community.name}</span>,
    role: t(`roles.${community.role}`),
    open: <Button asChild size="sm" variant="outline" className="min-h-11 lg:min-h-9"><Link href={`${openBase}/${encodeURIComponent(community.slug)}/forum`} prefetch={false}
      onClick={(event) => open(event, community.slug, `${openBase}/${encodeURIComponent(community.slug)}`)}>{t("open")}<span className="sr-only"> {community.name}</span></Link></Button>,
  } }));
  const empty = query.trim() && all.length ? <EmptyState icon={Search} title={t("noMatches")} size="compact" />
    : <EmptyState illustration="emptyCommunity" title={t("joinedEmpty")} action={<Button asChild className="min-h-11"><Link href={explore}>{t("explore")}</Link></Button>} />;
  return <>
    <CommunitiesPhoneHead views={views} query={query} onQuery={setQuery} count={communities.length} add={null} unified={unified} />
    {unified && (
      <div {...phoneListFlat} className="hidden phone-list:block">{communities.length ? (
        <ItemGroup className="gap-0" role="list" aria-label={t("joinedTitle")} data-community-rows="">
          {communities.map((community) => <div key={community.slug} role="listitem" className="border-b last:border-b-0" data-community-row={community.slug}>
            <Item asChild size="sm" variant="outline" className="min-h-16 w-full flex-nowrap rounded-none border-0 px-0 py-2.5 text-start">
              <Link href={`${openBase}/${encodeURIComponent(community.slug)}/forum`} prefetch={false}
                onClick={(event) => open(event, community.slug, `${openBase}/${encodeURIComponent(community.slug)}`)}>
                <span className="sr-only">{t("open")} </span>
                <AppTile app={{ icon: MessagesSquare, tone: "lime" }} className="size-10 rounded-xl [&>svg]:size-[18px]" />
                <ItemContent className="min-w-0 flex-1 gap-0.5">
                  <ItemTitle className="block w-full truncate">{community.name}</ItemTitle>
                  <ItemDescription className="truncate text-xs">{t(`roles.${community.role}`)}</ItemDescription>
                </ItemContent>
                <ItemActions className="shrink-0">
                  <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground" />
                </ItemActions>
              </Link>
            </Item>
          </div>)}
        </ItemGroup>
      ) : empty}</div>
    )}
    <div className={unified ? "phone-list:hidden" : undefined}><DataTable label={t("joinedTitle")} columns={columns} rows={rows} empty={!unified && empty} /></div>
  </>;
}
