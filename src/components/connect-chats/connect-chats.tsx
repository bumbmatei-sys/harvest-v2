"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { CheckCheck, MessageCircle, Plus, Search, X } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ChatListRow } from "@/components/chat/chat-list-row";
import DmNewMessageDialog from "@/components/communities/chat/dm-new-message-dialog";
import { ChipRow } from "@/components/discover/discover-chips";
import { EmptyState } from "@/components/empty-state";
import { HomeGroup } from "@/components/home/home-group";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { PhoneMoreSheet } from "@/components/phone-nav/phone-more-sheet";
import { PageChips } from "@/components/shell/page-chips";
import { PhoneListHead, phoneListSlot } from "@/components/phone-nav/phone-list-head";
import { PhoneSheet, PhoneSheetContent, phoneSheetOption } from "@/components/phone-nav/phone-sheet";
import { avatarTone } from "@/lib/avatar-tone";
import { inboxStamp } from "@/lib/inbox-time";
import { browserTimeZone } from "@/lib/social/time";
import { memberInitials } from "@/lib/community-members";
import { harvestHref, harvestReadEndpoint, type HarvestRow } from "@/lib/harvest-inbox";
import { searchIncludes } from "@/lib/search-fold";
import { useServerRows } from "@/hooks/use-server-rows";

type Filter = "all" | "direct" | "unread" | "community";

/**
 * The personal Connect screen (missing-screens reference, Personal → Connect): search with •••, Direct, Unread and Community chips, and the foldable Chats list across the
 * person's communities (coloured initials; the time as an accent badge while unread). Each row opens the community's own private message or chat screen; a new private
 * message goes through the communities' own dialog, and Mark all read uses their own read routes. Times are in the viewer's zone.
 */
export function ConnectChats({ rows: initial, communities, views = false }: { /** Communities is the other view of Connect (off: chats alone). */ views?: boolean; rows: HarvestRow[]; communities: { slug: string; name: string }[] }) {
  const t = useTranslations("MyConnect"), shell = useTranslations("ComponentsAppShell"), format = useFormatter(), router = useRouter();
  const [rows, setRows] = useServerRows(initial), [filter, setFilter] = useState<Filter>("all"), [picking, setPicking] = useState(false), [slug, setSlug] = useState<string | null>(null);
  const [text, setText] = useState(""), [open, setOpen] = useState(true), [readFailed, setReadFailed] = useState(false);
  // The viewer's own zone and day are known only in the browser.
  const [clock, setClock] = useState<{ now: Date; timeZone: string } | null>(null);
  useEffect(() => { const tick = () => setClock({ now: new Date(), timeZone: browserTimeZone() }); tick(); const timer = setInterval(tick, 60_000); return () => clearInterval(timer); }, []);
  const wanted = text.trim().toLocaleLowerCase();
  const shown = rows.filter((row) => (filter === "all" || (filter === "direct" ? row.kind === "dm" : filter === "unread" ? row.unread > 0 : row.kind === "channel"))
    && (!wanted || [row.title, row.preview ?? "", row.communityName].some((value) => searchIncludes(value, wanted))));
  const chips = (["all", "direct", "unread", "community"] as const).map((id) => ({ id, label: t(`chips.${id}`), active: filter === id, onSelect: () => setFilter(id) }));
  const when = (at: string | null) => {
    if (!at || !clock) return null;
    const date = new Date(at), stamp = inboxStamp(date, clock.now, clock.timeZone);
    return stamp === "yesterday" ? t("yesterday") : format.dateTime(date, stamp);
  };
  const startChat = () => { if (communities.length === 1) setSlug(communities[0].slug); else setPicking(true); };
  const unreadRows = rows.filter((row) => row.unread > 0);
  async function markAllRead() {
    setReadFailed(false);
    const done = await Promise.all(unreadRows.map((row) => fetch(harvestReadEndpoint(row), { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ upTo: row.latestRev }) }).then((response) => response.ok, () => false)));
    const marked = new Set(unreadRows.filter((_, index) => done[index]).map((row) => row.key));
    setRows((current) => current.map((row) => marked.has(row.key) ? { ...row, unread: 0 } : row));
    if (marked.size < unreadRows.length) setReadFailed(true);
  }
  const actions = [
    { id: "new", label: t("newChat"), icon: Plus, onSelect: startChat, hidden: communities.length === 0 },
    { id: "read", label: t("markAllRead"), icon: CheckCheck, onSelect: () => void markAllRead(), hidden: unreadRows.length === 0 },
  ];
  // The list screens' header (founder rule): the search stays pinned in the band under the title.
  return <div className="space-y-4 [--phone-list-top:calc(env(safe-area-inset-top)+57px)]" data-phone-shell="list" data-unified-phone="">
    {views && <PageChips pair="connect" current="chats" phone />}
    <PhoneListHead className="flex min-w-0 flex-col gap-3">
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-3 max-lg:contents">
        <h1 className="text-page-title font-semibold tracking-tight max-lg:sr-only">{t("pageTitle")}</h1>
        {views && <PageChips pair="connect" current="chats" />}
      </div>
      <div role="search" className="min-w-0" {...phoneListSlot("lead")}>
          <InputGroup className="h-11 rounded-[12px]">
            <InputGroupAddon><Search aria-hidden="true" /></InputGroupAddon>
            <InputGroupInput type="search" aria-label={t("search")} placeholder={t("searchPlaceholder")} value={text} maxLength={120} onChange={(event) => setText(event.target.value)} className="h-11 [&::-webkit-search-cancel-button]:hidden" />
            {text && <InputGroupAddon align="inline-end"><InputGroupButton size="icon-xs" className="size-11" aria-label={t("clearSearch")} onClick={() => setText("")}><X aria-hidden="true" /></InputGroupButton></InputGroupAddon>}
          </InputGroup>
      </div>
      {actions.some((action) => !action.hidden) && <div className="flex" {...phoneListSlot("actions")}><PhoneMoreSheet title={t("pageTitle")} actions={actions} className="flex" /></div>}
      <div {...phoneListSlot("chips")} className="mb-0!"><ChipRow label={t("chipsLabel")} labelHidden chips={chips} className="mx-0 px-0" /></div>
    </PhoneListHead>
    {readFailed && <p role="alert" className="text-destructive text-sm">{t("markFailed")}</p>}
    <HomeGroup id="connect-chats" title={t("title")} open={open} onOpenChange={setOpen} action={communities.length > 0 && rows.length > 0 ? { label: t("newChat"), onClick: startChat } : undefined}>
      {rows.length === 0 ? <EmptyState illustration="emptyMessages" title={t("empty")} action={communities.length > 0 ? <Button type="button" size="responsive" onClick={startChat}>{t("newChat")}</Button>
        : <Button asChild size="responsive"><Link href="/discover?type=community" prefetch={false}>{t("discover")}</Link></Button>} />
        : shown.length === 0 ? <EmptyState icon={MessageCircle} title={t("emptyFiltered")} />
        : <ul aria-label={t("title")} className="flex flex-col divide-y divide-[var(--hv-row-line)]">{shown.map((row) => {
          const unread = row.unread > 0, title = (row.title || t("formerMember")).replace(/^#/, ""), time = when(row.at), tone = avatarTone(row.key);
          return <ChatListRow key={row.key} active={null} onSelect={() => router.push(harvestHref(row))} className="pe-0" buttonClassName="min-h-[65px] items-center gap-3 px-0 py-2"
            nameClassName={unread ? "text-sm font-semibold" : "text-sm font-[550]"} buttonProps={{ "data-testid": "chat-row", "data-kind": row.kind, "data-unread": unread }}
            avatar={<Avatar className="size-8" aria-hidden="true"><AvatarFallback className="text-xs font-semibold text-[var(--hv-avatar-tone-fg)]" style={{ background: `var(--hv-avatar-${tone})` }}>{memberInitials(title)}</AvatarFallback></Avatar>}
            name={title}
            preview={<span className="text-muted-foreground min-w-0 flex-1 truncate text-xs">{row.preview ?? t(unread ? "channelUnread" : "channelIn", { count: row.unread, community: row.communityName })}</span>}
            end={(unread || time) && <span>
              {unread ? <Badge variant="secondary" className="h-5 rounded-[7px] border-0 bg-[color:var(--hv-filter-on)] px-2 text-xs font-medium tabular-nums text-[color:color-mix(in_srgb,var(--primary)_45%,var(--foreground))]" data-testid="unread-badge">{time ? <time dateTime={row.at ?? undefined}>{time}</time> : <span aria-hidden="true">{row.unread}</span>}<span className="sr-only">{t("unreadCount", { count: row.unread })}</span></Badge>
                : <time dateTime={row.at ?? undefined} className="text-muted-foreground text-xs tabular-nums" data-testid="row-caption">{time}</time>}
            </span>} />;
        })}</ul>}
    </HomeGroup>

    <PhoneSheet open={picking} onOpenChange={setPicking}>
      <PhoneSheetContent title={t("pickCommunity")} closeLabel={shell("phoneBack")} className="max-h-[92dvh]" data-connect-picker data-sheet-tall="">
        <div className="flex flex-col pb-2">{communities.map((community) => <button key={community.slug} type="button" className={phoneSheetOption} onClick={() => { setPicking(false); setSlug(community.slug); }}>{community.name}</button>)}</div>
      </PhoneSheetContent>
    </PhoneSheet>
    {slug && <DmNewMessageDialog key={slug} open onOpenChange={(open) => { if (!open) setSlug(null); }} slug={slug} onStarted={(id) => { setSlug(null); router.push(`/communities/${slug}/messages?c=${id}`); }} />}
  </div>;
}
