"use client";
import { usePhoneList } from "@/hooks/use-phone-list";
import Link from "next/link";
import { useState } from "react";
import { PhoneMoreSheet } from "@/components/phone-nav/phone-more-sheet";
import { useTranslations } from "next-intl";
import { MessagesSquare, Plus, Search, Settings, Trophy } from "lucide-react";
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from "@/components/ui/item";
import { communityPointsHref } from "@/lib/navigation";
import { DataTable, type DataTableColumn, type DataTableRow } from "@/components/data-table";
import { EmptyState } from "@/components/empty-state";
import { StatusBadge } from "@/components/status-badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { defineStatusTones } from "@/lib/status-tone";
import { memberInitials } from "@/lib/community-members";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { ChipRow } from "@/components/discover/discover-chips";
import { phoneListFlat, phoneListSlot } from "@/components/phone-nav/phone-list-head";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { useOpenFromMinistry } from "@/components/communities/community-return";

/** The Created and Joined views as phone pills (the desktop shows them as ViewPills): links, the address is the state. */
export type CommunityViews = { created: string; joined: string; active: "created" | "joined" };

/**
 * The phone list header of both Communities views (founder rule, 5 Dec 2026), placed by the page's PhoneListHead: the search with the round add button
 * (Created, for managers: it opens the page's own create dialog through `?create=community`), the Created and Joined pills, then the count.
 */
function CommunitiesPhoneHead({ views, query, onQuery, count, add }: { views: CommunityViews; query: string; onQuery: (value: string) => void; count: number; add: string | null }) {
  const t = useTranslations("CommunitiesPage"), v = useTranslations("ViewPills");
  return <div {...phoneListFlat} className="hidden phone-list:block" data-density="compact">
    <div {...phoneListSlot("lead")}><InputGroup className="w-full min-h-11"><InputGroupAddon><Search /></InputGroupAddon>
      <InputGroupInput type="search" className="min-h-11" value={query} onChange={(event) => onQuery(event.target.value)} placeholder={t("search")} aria-label={t("search")} /></InputGroup></div>
    {add && <div data-list-actions {...phoneListSlot("actions")} className="flex items-center gap-1">
      <PhoneMoreSheet title={t("title")} />
      <PhoneRoundButton asChild label={t("newCommunity")} data-list-add><Link href={add} scroll={false}><Plus aria-hidden="true" className="size-5" /></Link></PhoneRoundButton></div>}
    <div {...phoneListSlot("chips")}><ChipRow label={v("communitiesLabel")} labelHidden className="mx-0 px-0" chips={(["created", "joined"] as const).map((id) => ({ id, label: v(id), href: views[id], active: views.active === id }))} /></div>
    <p data-phone-count {...phoneListSlot("count")} className="text-muted-foreground">{t("phoneCount", { count })}</p>
  </div>;
}
const matches = (name: string, query: string) => !query.trim() || name.toLowerCase().includes(query.trim().toLowerCase());

const communityTone = defineStatusTones({ published: "success", draft: "neutral", archived: "pending" });
/** `picture`: the community picture's image address (0188), or null for the initials. */
export type CommunityListItem = { id: string; name: string; status: "draft" | "published" | "archived"; visibility: "listed" | "unlisted" | "hidden"; picture: string | null };

/** The ministry's communities, as a table (cards on phones). Data and permissions come from the page. */
export function CommunitiesTable({ tenantId, communities: all, manage, views }: { tenantId: string; communities: CommunityListItem[]; manage: boolean; views: CommunityViews }) {
  const t = useTranslations("CommunitiesPage");
  const [query, setQuery] = useState(""), communities = all.filter((community) => matches(community.name, query)), phoneList = usePhoneList();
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
  // Phones (Harvest Mobile M8; list-block29 rows through the shared Item parts, as the QR & links rows): picture, name, "visibility · status" and the
  // settings mark; the row opens the community's editor, whose More menu holds Points. Desktop keeps the table.
  return <>
    <CommunitiesPhoneHead views={views} query={query} onQuery={setQuery} count={communities.length} add={manage ? `${views.created}?create=community` : null} />
    <div {...phoneListFlat} className="hidden phone-list:block">{communities.length ? <ItemGroup className="gap-3" aria-label={t("title")} data-community-rows="">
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
    </ItemGroup> : phoneList && empty}</div>
    <div className="phone-list:hidden"><DataTable label={t("title")} columns={columns} rows={rows} empty={!phoneList && empty} /></div>
  </>;
}

export type JoinedCommunity = { slug: string; name: string; role: "owner" | "admin" | "moderator" | "contributor" | "member" };
/**
 * Communities the signed-in person joined, from any ministry (the Communities page's Joined view, founder 6 Dec 2026), in the same table. Each opens at
 * `openBase` (the ministry's address for it: in the ministry shell on the desktop, its own shell on phones). `explore` is where the empty state points.
 */
export function JoinedCommunitiesTable({ communities: all, explore, openBase, views }: { communities: JoinedCommunity[]; explore: string; openBase: string; views: CommunityViews }) {
  const t = useTranslations("CommunitiesPage");
  const [query, setQuery] = useState(""), communities = all.filter((community) => matches(community.name, query)), open = useOpenFromMinistry();
  const columns: DataTableColumn[] = [{ id: "name", header: t("name"), card: "title" }, { id: "role", header: t("role") }, { id: "open", header: t("open"), srOnlyHeader: true, align: "end", card: "actions" }];
  const rows: DataTableRow[] = communities.map((community) => ({ id: community.slug, label: community.name, cells: {
    name: <span className="inline-flex min-h-11 items-center gap-3 font-medium lg:min-h-0">
      <Avatar aria-hidden="true" className="rounded-lg border"><AvatarFallback className="rounded-lg text-xs font-semibold">{memberInitials(community.name)}</AvatarFallback></Avatar>{community.name}</span>,
    role: t(`roles.${community.role}`),
    open: <Button asChild size="sm" variant="outline" className="min-h-11 lg:min-h-9"><Link href={`${openBase}/${encodeURIComponent(community.slug)}/forum`} prefetch={false}
      onClick={(event) => open(event, community.slug, `${openBase}/${encodeURIComponent(community.slug)}`)}>{t("open")}<span className="sr-only"> {community.name}</span></Link></Button>,
  } }));
  return <>
    <CommunitiesPhoneHead views={views} query={query} onQuery={setQuery} count={communities.length} add={null} />
    <DataTable label={t("joinedTitle")} columns={columns} rows={rows}
      empty={query.trim() && all.length ? <EmptyState icon={Search} title={t("noMatches")} size="compact" />
        : <EmptyState illustration="emptyCommunity" title={t("joinedEmpty")} action={<Button asChild className="min-h-11"><Link href={explore}>{t("explore")}</Link></Button>} />} />
  </>;
}
