"use client";
/** The Messages list on phones (founder mockup): heading with New, search, and rows with the person, time and unread badge. */
import { useState } from "react";
import { useTranslations } from "next-intl";
import { dayKey } from "@/lib/event-view";
import { useMoment, useReaderZone } from "@/components/reader-zone";
import { Ava, Ic } from "@/components/communities/phone/ui";
import { dmName, type DmConversation } from "@/lib/dm-view";

export function PhoneDmList({ chats, current, blockedIds, onSelect, onNew, support, children }: { chats: DmConversation[]; current?: string; blockedIds: ReadonlySet<string>; onSelect: (id: string) => void; onNew?: () => void;
  /** The "Community support" row (members: their conversation with the hosts; hosts: the inbox). */ support?: { title: string; line: string; unread: number; openLabel: string; onOpen: () => void }; children?: React.ReactNode }) {
  const t = useTranslations("CommunityDm"), p = useTranslations("CommunityPhone.messages"), moment = useMoment(), readerZone = useReaderZone();
  const [query, setQuery] = useState("");
  const showSupport = !!support && (!query.trim() || support.title.toLowerCase().includes(query.trim().toLowerCase()));
  const shown = chats.filter((chat) => dmName(chat, t("formerMember")).toLowerCase().includes(query.trim().toLowerCase()));
  return <div className="cp cp-main min-h-0 flex-1 overflow-y-auto lg:hidden" style={{ minHeight: 0 }} data-phone-messages="">
    <div className="cp-between"><div><h1 className="cp-h1">{p("title")}</h1><p className="cp-p cp-sub">{p("subtitle")}</p></div>
      {onNew && <button type="button" className="cp-btn cp-primary" onClick={onNew}><Ic name="pen" />{p("new")}</button>}</div>
    <div className="cp-search"><Ic name="search" /><input className="cp-field" type="search" aria-label={t("search")} placeholder={p("search")} value={query} onChange={(event) => setQuery(event.target.value)} /></div>
    {shown.length || showSupport ? <nav aria-label={t("messages")} className="cp-card">
      {shown.map((chat) => {
      const name = dmName(chat, t("formerMember")), when = chat.lastMessageAt ? new Date(chat.lastMessageAt) : null, same = when && dayKey(when.toISOString(), readerZone) === dayKey(new Date().toISOString(), readerZone);
      const unread = chat.muted ? 0 : chat.unread, blocked = !!chat.otherId && blockedIds.has(chat.otherId);
      return <button key={chat.id} type="button" className="cp-item cp-btn" aria-current={chat.id === current ? "page" : undefined} onClick={() => onSelect(chat.id)}>
        <Ava id={chat.otherId ?? chat.id} name={name} />
        <span className="cp-grow"><strong>{name}</strong><small className="cp-small">{blocked ? t("blockedShort") : !chat.canSend && !chat.preview ? t("readOnlyShort") : chat.preview || p("start")}</small></span>
        <span style={{ display: "flex", alignItems: "flex-end", flexDirection: "column", gap: 5 }}>
          {when && <small className="cp-small" style={{ fontSize: 12, margin: 0 }}><time dateTime={when.toISOString()}>{moment(when, same ? { timeStyle: "short" } : { dateStyle: "medium" })}</time></small>}
          {unread > 0 && <span className="cp-badge" aria-label={t("unreadCount", { count: unread })}>{unread > 99 ? t("many") : unread}</span>}</span></button>;
    })}
      {support && showSupport && <button type="button" className="cp-item cp-btn" data-support-row="" onClick={support.onOpen}>
        <Ava id="community-support" name={support.title} />
        <span className="cp-grow"><strong>{support.title}</strong><small className="cp-small">{support.line}</small></span>
        {support.unread > 0 && <span className="cp-badge" aria-label={t("unreadCount", { count: support.unread })}>{support.unread > 99 ? t("many") : support.unread}</span>}</button>}
    </nav> : <div className="cp-card cp-empty"><Ic name="mail" /><h3 className="cp-h3">{p("noneTitle")}</h3><p className="cp-p">{chats.length ? p("noneFound") : p(onNew ? "none" : "noneClosed")}</p></div>}
    {children}
  </div>;
}
