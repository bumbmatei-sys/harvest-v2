"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { Hash, MessageCircle, Plus } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { ChatListRow } from "@/components/chat/chat-list-row";
import DmNewMessageDialog from "@/components/communities/chat/dm-new-message-dialog";
import { ChipRow } from "@/components/discover/discover-chips";
import { EmptyState } from "@/components/empty-state";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { ToolScreen } from "@/components/personal/tool-screen";
import { PhoneSheet, PhoneSheetContent, phoneSheetOption } from "@/components/phone-nav/phone-sheet";
import { avatarTone } from "@/lib/avatar-tone";
import { memberInitials } from "@/lib/community-members";
import { harvestHref, type HarvestRow } from "@/lib/harvest-inbox";

type Filter = "all" | "direct" | "unread" | "community";

/**
 * The personal Connect screen (navigation reference, Personal → Connect): a Chats list across the person's communities with Direct, Unread and Community chips, a round new-chat
 * button, and rows with the time and an unread badge. Each row opens the community's own private message or chat screen; nothing is written here except a new private message,
 * which goes through the communities' own dialog.
 */
export function ConnectChats({ rows, communities }: { rows: HarvestRow[]; communities: { slug: string; name: string }[] }) {
  const t = useTranslations("MyConnect"), shell = useTranslations("ComponentsAppShell"), format = useFormatter(), router = useRouter();
  const [filter, setFilter] = useState<Filter>("all"), [query, setQuery] = useState(""), [picking, setPicking] = useState(false), [slug, setSlug] = useState<string | null>(null);
  const needle = query.trim().toLocaleLowerCase();
  const shown = rows.filter((row) => (filter === "all" || (filter === "direct" ? row.kind === "dm" : filter === "unread" ? row.unread > 0 : row.kind === "channel"))
    && (!needle || `${row.title} ${row.preview ?? ""} ${row.communityName}`.toLocaleLowerCase().includes(needle)));
  const chips = (["all", "direct", "unread", "community"] as const).map((id) => ({ id, label: t(`chips.${id}`), active: filter === id, onSelect: () => setFilter(id) }));
  const when = (at: string | null) => { if (!at) return null; const date = new Date(at); return format.dateTime(date, new Date().toDateString() === date.toDateString() ? { hour: "numeric", minute: "2-digit" } : { month: "short", day: "numeric" }); };
  const startChat = () => { if (communities.length === 1) setSlug(communities[0].slug); else setPicking(true); };
  const newChat = communities.length > 0 && <PhoneRoundButton label={t("newChat")} onClick={startChat}><Plus aria-hidden="true" className="size-5" /></PhoneRoundButton>;
  return <div className="space-y-4">
    {/* Desktop: the page name with the new-chat button. Phones: the personal tool screen's search, new chat and chips. */}
    <div className="flex items-center justify-between gap-3 max-lg:sr-only">
      <h1 className="text-page-title font-semibold tracking-tight">{t("title")}</h1>
      <div className="max-lg:hidden">{newChat}</div>
    </div>
    <ToolScreen search={{ value: query, onChange: setQuery, label: t("search"), placeholder: t("search") }} moreTitle={t("title")} trailing={newChat || undefined}>
    <ChipRow label={t("chipsLabel")} labelHidden chips={chips} className="mx-0 px-0" />
    {shown.length === 0 ? <EmptyState icon={MessageCircle} title={t(rows.length === 0 ? "empty" : "emptyFiltered")} description={rows.length === 0 ? t("emptyDescription") : undefined} />
      : <ul aria-label={t("title")} className="flex flex-col">{shown.map((row) => {
        const unread = row.unread > 0, title = row.title || t("formerMember"), time = when(row.at);
        return <ChatListRow key={row.key} active={null} onSelect={() => router.push(harvestHref(row))} className="pe-0" buttonClassName="min-h-14 items-start gap-3 px-0 py-2"
          nameClassName={unread ? "text-sm font-semibold" : "text-sm font-medium"} buttonProps={{ "data-testid": "chat-row", "data-kind": row.kind, "data-unread": unread }}
          avatar={<Avatar className="mt-0.5 size-8" aria-hidden="true" data-avatar-tone={avatarTone(row.key)}><AvatarFallback className="bg-transparent text-xs text-foreground">{row.kind === "channel" ? <Hash className="size-4" aria-hidden="true" /> : memberInitials(title)}</AvatarFallback></Avatar>}
          name={title.replace(/^#/, "")}
          time={time && <time dateTime={row.at ?? undefined} className="text-muted-foreground shrink-0 text-xs tabular-nums">{time}</time>}
          preview={<span className="text-muted-foreground line-clamp-2 min-w-0 flex-1 text-xs leading-snug">{row.preview ?? t(unread ? "channelUnread" : "channelIn", { count: row.unread, community: row.communityName })}</span>}
          trailing={<span className="ms-auto flex shrink-0 items-center gap-1.5 self-start pt-0.5">
            {unread ? <Badge variant="secondary" className="h-5 min-w-5 rounded-full border-0 bg-[color:var(--hv-filter-on)] px-2 text-xs font-medium text-[color:color-mix(in_srgb,var(--primary)_45%,var(--foreground))]" data-testid="unread-badge" aria-label={t("unreadCount", { count: row.unread })}>{row.unread}</Badge>
              : <span className="text-muted-foreground text-xs" data-testid="row-caption">{t(row.kind === "dm" ? "direct" : "community")}</span>}
          </span>} />;
      })}</ul>}
    </ToolScreen>

    <PhoneSheet open={picking} onOpenChange={setPicking}>
      <PhoneSheetContent title={t("pickCommunity")} closeLabel={shell("phoneBack")} className="max-h-[92dvh]" data-connect-picker>
        <div className="flex flex-col pb-2">{communities.map((community) => <button key={community.slug} type="button" className={phoneSheetOption} onClick={() => { setPicking(false); setSlug(community.slug); }}>{community.name}</button>)}</div>
      </PhoneSheetContent>
    </PhoneSheet>
    {slug && <DmNewMessageDialog key={slug} open onOpenChange={(open) => { if (!open) setSlug(null); }} slug={slug} onStarted={(id) => { setSlug(null); router.push(`/communities/${slug}/messages?c=${id}`); }} />}
  </div>;
}
