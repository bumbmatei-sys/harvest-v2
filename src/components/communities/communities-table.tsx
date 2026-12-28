"use client";
import { RestoreButton } from "./archive-community";
import { useNarrow } from "@/components/phone-nav/narrow";
import { useUnifiedMenu } from "@/components/phone-nav/unified-menu";
import { useRemembered } from "@/hooks/use-remembered";
import { usePhoneList } from "@/hooks/use-phone-list";
import Link from "next/link";
import { useState } from "react";
import { PhoneMoreSheet } from "@/components/phone-nav/phone-more-sheet";
import { useTranslations } from "next-intl";
import { Archive, Check, PenLine, Plus, Search, Settings, SlidersHorizontal, Trophy, UsersRound, X } from "lucide-react";
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from "@/components/ui/item";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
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
import { ChipRow, type Chip } from "@/components/discover/discover-chips";
import { useOneRowChips } from "@/components/phone-nav/tool-view-chips";
import { ToolRows } from "@/components/phone-nav/tool-rows";
import { toolView, useToolChips, type ToolView } from "@/components/phone-nav/tool-chips";
import { phoneListFlat, phoneListSlot } from "@/components/phone-nav/phone-list-head";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { useOpenFromMinistry } from "@/components/communities/community-return";

/** The Created and Joined views as chips: links, the address is the state. */
export type CommunityViews = { created: string; joined: string; /** Offered while the ministry has an archived community. */ archived?: string; active: "created" | "joined" | "archived" };

/**
 * The phone list header of both Communities views (founder rule, 5 Dec 2026), placed by the page's PhoneListHead: the search with the round add button
 * (Created, for managers: it opens the page's own create dialog through `?create=community`), the Created and Joined pills, then the count.
 * On unified phone, the ••• sheet is always available (with view switch links) and search uses the shared Input primitive.
 */
/** The desktop's one row: Created and Joined, then Recent after a thin line (Created only: joined rows carry no edit time). */
function useCommunityChips(views: CommunityViews, view: ToolView, onView: (view: ToolView) => void) {
  const v = useTranslations("ViewPills");
  return useOneRowChips((["created", "joined", "archived"] as const).filter((id) => views[id]).map((id) => ({ id, label: v(id), href: views[id]!, active: views.active === id })), view, onView, views.active === "created" ? ["recent"] : []);
}

function CommunitiesDesktopBar({ chips, label, query, onQuery, searchLabel }: { chips: Chip[]; label: string; query: string; onQuery: (value: string) => void; searchLabel: string }) {
  const crm = useTranslations("Crm");
  return <div className="flex flex-wrap items-center justify-between gap-2 phone-list:hidden lg:flex-nowrap">
    <ChipRow label={label} labelHidden className="mx-0 min-w-0 flex-1 px-0" chips={chips} />
    <div className="flex shrink-0 items-center gap-2 max-lg:w-full">
      <div className="relative w-full lg:w-64">
        <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <Input type="search" value={query} onChange={(event) => onQuery(event.target.value)} aria-label={searchLabel} placeholder={searchLabel} className="min-h-11 rounded-[12px] border-border bg-card ps-9 lg:h-9 lg:min-h-9 lg:rounded-md dark:bg-card" />
      </div>
      <Popover>
        <PopoverTrigger asChild>
          <Button type="button" variant="outline" size="icon" aria-label={crm("filters")} title={crm("filters")} className="size-9 shrink-0 max-lg:hidden"><SlidersHorizontal className="size-4" aria-hidden="true" /></Button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-48 p-1.5">
          <div className="flex flex-col gap-0.5">
            {chips.map((chip) => chip.href
              ? <Button key={chip.id} variant="ghost" size="sm" asChild className="justify-between font-normal"><Link href={chip.href}>{chip.label}{chip.active && <Check className="size-4" aria-hidden="true" />}</Link></Button>
              : <Button key={chip.id} type="button" variant="ghost" size="sm" className="justify-between font-normal" onClick={chip.onSelect}>{chip.label}{chip.active && <Check className="size-4" aria-hidden="true" />}</Button>)}
          </div>
        </PopoverContent>
      </Popover>
    </div>
  </div>;
}

function CommunitiesPhoneHead({ views, query, onQuery, count, add, view, onView }: { views: CommunityViews; query: string; onQuery: (value: string) => void; count: number; add: string | null; view: ToolView; onView: (view: ToolView) => void }) {
  // Drawn only in the phone list, where the server already knows which menu the page has.
  const unified = useUnifiedMenu();
  const t = useTranslations("CommunitiesPage"), v = useTranslations("ViewPills");
  // The unified phone (founder's navigation reference): All and Recent (joined rows carry no edit time); Joined shows as a chip that returns to Created.
  const tool = useToolChips<never>({ view, onView, recent: views.active === "created", filters: [], filter: null, onFilter: () => {} });
  const unifiedChips = views.active === "created" ? tool.chips : [...tool.chips, { id: views.active, label: v(views.active), icon: X, active: true, removable: true, testId: "tool-filter", href: views.created }];
  const viewActions = ([
    { id: "created", label: v("created"), icon: PenLine, href: views.created, checked: views.active === "created" },
    { id: "joined", label: v("joined"), icon: UsersRound, href: views.joined, checked: views.active === "joined" },
    ...(views.archived ? [{ id: "archived", label: v("archived"), icon: Archive, href: views.archived, checked: views.active === "archived" }] : []),
  ] as const);
  return <div {...phoneListFlat} className="hidden phone-list:block" data-density="compact">
    {unified ? (
      <div {...phoneListSlot("lead")} className="relative">
        <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <Input type="search" value={query} onChange={(event) => onQuery(event.target.value)} aria-label={t("phoneSearch")} placeholder={t("phoneSearch")} className="min-h-11 rounded-[12px] border-border bg-card ps-10 dark:bg-card" />
      </div>
    ) : (
      <div {...phoneListSlot("lead")}><InputGroup className="w-full min-h-11"><InputGroupAddon><Search /></InputGroupAddon>
        <InputGroupInput type="search" className="min-h-11" value={query} onChange={(event) => onQuery(event.target.value)} placeholder={t("search")} aria-label={t("search")} /></InputGroup></div>
    )}
    {(add || unified) && <div data-list-actions {...phoneListSlot("actions")} className="flex shrink-0 items-center gap-1">
      <PhoneMoreSheet pin="communities" title={t("title")} actions={[...viewActions]} />
      {add && <PhoneRoundButton asChild label={t("newCommunity")} data-list-add><Link href={add} scroll={false}><Plus aria-hidden="true" className="size-5" /></Link></PhoneRoundButton>}</div>}
    <div {...phoneListSlot("chips")}><ChipRow label={v("communitiesLabel")} labelHidden className="mx-0 px-0" chips={views.archived && views.active !== "joined" ? [{ id: "active", label: v("active"), active: views.active === "created", href: views.created }, { id: "archived", label: v("archived"), active: views.active === "archived", href: views.archived }]
      : unified ? unifiedChips : (["created", "joined"] as const).map((id) => ({ id, label: v(id), href: views[id], active: views.active === id }))} /></div>
    <p data-phone-count {...phoneListSlot("count")} className="text-xs text-muted-foreground"><span className="[[data-unified-phone]_&]:sr-only">{t("phoneCount", { count })}</span></p>
  </div>;
}
const matches = (name: string, query: string) => !query.trim() || name.toLowerCase().includes(query.trim().toLowerCase());

const communityTone = defineStatusTones({ published: "success", draft: "neutral", archived: "pending" });
/** `picture`: the community picture's image address (0188), or null for the initials. */
export type CommunityListItem = { id: string; name: string; status: "draft" | "published" | "archived"; visibility: "listed" | "unlisted" | "hidden"; picture: string | null; /** Active members; null where 1 to 4 are withheld (the small-group rule). */ memberCount: number | null; updatedAt: string };

/** The ministry's communities, as a table (cards on legacy phones, flat rows on unified phone). Data and permissions come from the page. */
export function CommunitiesTable({ tenantId, communities: all, manage, views }: { tenantId: string; communities: CommunityListItem[]; manage: boolean; views: CommunityViews }) {
  const t = useTranslations("CommunitiesPage"), v = useTranslations("ViewPills");
  const [query, setQuery] = useRemembered<string>("search", ""), communities = all.filter((community) => matches(community.name, query)), phoneList = usePhoneList(), menu = useUnifiedMenu();
  const [view, setView] = useState<ToolView>("all");
  const inView = new Set(toolView(communities, view, (community) => community.updatedAt).map((community) => community.id)), shownRows = communities.filter((community) => inView.has(community.id));
  const chips = useCommunityChips(views, view, setView);
  const columns: DataTableColumn[] = [
    { id: "name", header: t("name"), card: "title" }, { id: "status", header: t("status") }, { id: "visibility", header: t("visibility") }, { id: "points", header: t("points"), align: "end" },
  ];
  const rows: DataTableRow[] = shownRows.map((community) => ({ id: community.id, label: community.name, cells: {
    name: <Link className="inline-flex min-h-11 items-center gap-3 font-medium underline-offset-4 hover:underline lg:min-h-0" href={`/workspaces/${tenantId}/communities/${community.id}/edit`}>
      <Avatar aria-hidden="true" className="rounded-lg border">
        {community.picture && <AvatarImage src={community.picture} alt="" className="object-cover" data-community-picture />}
        <AvatarFallback className="rounded-lg text-xs font-semibold">{memberInitials(community.name)}</AvatarFallback>
      </Avatar>{community.name}</Link>,
    status: <StatusBadge tone={communityTone(community.status)} label={t(`statuses.${community.status}`)} />,
    visibility: t(`visibilities.${community.visibility}`),
    points: <Link className="text-muted-foreground hover:text-foreground inline-flex min-h-11 items-center gap-2 text-sm underline-offset-4 hover:underline lg:min-h-0" href={communityPointsHref(tenantId, community.id)} prefetch={false}><Trophy aria-hidden="true" className="size-4" />{t("points")}</Link>,
  } }));
  const empty = query.trim() && all.length ? <EmptyState icon={Search} title={t("noMatches")} size="compact" /> : <EmptyState illustration="emptyCommunity" title={t(views.archived ? "emptyActive" : manage ? "emptyManage" : "empty")}
    action={manage && !views.archived && <Button asChild className="lg:hidden"><Link href={`${views.created}?create=community`} scroll={false}><Plus aria-hidden="true" />{t("newCommunity")}</Link></Button>} />;
  // Phones (Harvest Mobile M8; unified phone uses the shared ToolRows; legacy phone keeps list-block29 cards). Desktop keeps the table.
  return <>
    <CommunitiesPhoneHead views={views} query={query} onQuery={setQuery} count={shownRows.length} add={manage ? `${views.created}?create=community` : null} view={view} onView={setView} />
    <div {...phoneListFlat} className="hidden phone-list:block">{communities.length ? (
      menu ? (
        <ToolRows app="communities" label={t("title")} data-community-rows="" rows={shownRows.map((community) => ({
          id: community.id, title: community.name, href: `/workspaces/${tenantId}/communities/${community.id}/edit`, data: { "data-community-row": community.id },
          subtitle: [community.status !== "published" && t(`statuses.${community.status}`), community.memberCount !== null && t("memberCount", { count: community.memberCount }), community.visibility !== "listed" && t(`visibilities.${community.visibility}`)],
          media: community.picture ? <Avatar aria-hidden="true" className="size-6 shrink-0 rounded-[7px] border">
            <AvatarImage src={community.picture} alt="" className="object-cover" data-community-picture />
            <AvatarFallback className="rounded-[7px] text-xs font-semibold">{memberInitials(community.name)}</AvatarFallback></Avatar> : undefined,
        }))} />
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
    <CommunitiesDesktopBar chips={chips} label={v("communitiesLabel")} query={query} onQuery={setQuery} searchLabel={t("search")} />
    <div className="phone-list:hidden"><DataTable label={t("title")} columns={columns} rows={rows} empty={!phoneList && empty} /></div>
  </>;
}

export type JoinedCommunity = { slug: string; name: string; role: "owner" | "admin" | "moderator" | "contributor" | "member" };
/**
 * Communities the signed-in person joined, from any ministry (the Communities page's Joined view, founder 6 Dec 2026), in the same table (the shared tool rows on unified phone). Each opens at
 * `openBase` (the ministry's address for it: in the ministry shell on the desktop, its own shell on phones). `explore` is where the empty state points.
 */
export function JoinedCommunitiesTable({ communities: all, explore, openBase, views }: { communities: JoinedCommunity[]; explore: string; openBase: string; views: CommunityViews }) {
  const t = useTranslations("CommunitiesPage"), v = useTranslations("ViewPills"), chips = useCommunityChips(views, "all", () => {});
  const [query, setQuery] = useRemembered<string>("search", ""), communities = all.filter((community) => matches(community.name, query)), open = useOpenFromMinistry(), unified = useUnifiedMenu(), phoneRows = useNarrow() && unified;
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
    <CommunitiesPhoneHead views={views} query={query} onQuery={setQuery} count={communities.length} add={null} view="all" onView={() => {}} />
    {unified && (
      <div {...phoneListFlat} className="hidden phone-list:block">{communities.length ? (
        <ToolRows app="communities" label={t("joinedTitle")} data-community-rows="" rows={communities.map((community) => ({
          id: community.slug, title: community.name, href: `${openBase}/${encodeURIComponent(community.slug)}/forum`, data: { "data-community-row": community.slug },
          subtitle: [t(`roles.${community.role}`)], openLabel: `${t("open")} ${community.name}`,
          onNavigate: (event) => open(event, community.slug, `${openBase}/${encodeURIComponent(community.slug)}`),
        }))} />
      ) : phoneRows && empty}</div>
    )}
    <CommunitiesDesktopBar chips={chips} label={v("communitiesLabel")} query={query} onQuery={setQuery} searchLabel={t("search")} />
    <div className={unified ? "phone-list:hidden" : undefined}><DataTable label={t("joinedTitle")} columns={columns} rows={rows} empty={!phoneRows && empty} /></div>
  </>;
}

/** Communities > Archived: each with Bring back (ministry owners only). */
export function ArchivedCommunitiesTable({ tenantId, communities, owner, views }: { tenantId: string; communities: CommunityListItem[]; owner: boolean; views: CommunityViews }) {
  const t = useTranslations("CommunitiesPage"), [query, setQuery] = useRemembered<string>("search", ""), [view, setView] = useState<ToolView>("all"), chips = useCommunityChips(views, view, setView);
  const shown = communities.filter((community) => matches(community.name, query));
  return <>
    <CommunitiesPhoneHead views={views} query={query} onQuery={setQuery} count={shown.length} add={null} view={view} onView={setView} />
    <CommunitiesDesktopBar chips={chips} label={t("title")} query={query} onQuery={setQuery} searchLabel={t("search")} />
    {shown.length ? <ItemGroup className="gap-2" aria-label={t("title")} data-archived-communities="">
      {shown.map((community) => <Item key={community.id} role="listitem" variant="outline" className="min-h-16 flex-wrap rounded-2xl bg-card shadow-soft">
        <ItemMedia><Avatar aria-hidden="true" className="size-14 rounded-[12px] border">
          {community.picture && <AvatarImage src={community.picture} alt="" className="object-cover" />}
          <AvatarFallback className="rounded-[12px] text-sm font-semibold">{memberInitials(community.name)}</AvatarFallback></Avatar></ItemMedia>
        <ItemContent className="min-w-0 gap-1"><ItemTitle className="truncate"><Link href={`/workspaces/${tenantId}/communities/${community.id}/edit`} className="underline-offset-4 hover:underline">{community.name}</Link></ItemTitle>
          {community.memberCount !== null && <ItemDescription className="text-xs">{t("memberCount", { count: community.memberCount })}</ItemDescription>}</ItemContent>
        {owner && <ItemActions><RestoreButton tenantId={tenantId} community={community} /></ItemActions>}
      </Item>)}
    </ItemGroup> : <EmptyState icon={Search} size="compact" title={t("noMatches")} />}
  </>;
}
