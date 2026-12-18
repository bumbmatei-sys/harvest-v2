"use client";
/** The channel list on phones (founder mockup, docs/design/communities-phone): heading, Mark all read, tinted channel tiles with the last message and unread badges, and the Community card. */
import { useTranslations } from "next-intl";
import { Ic, Section, type IconName } from "@/components/communities/phone/ui";
import { useCommunityPhone } from "@/components/communities/phone/phone-chrome";
import { communityPhone } from "@/lib/theme-registry";
import type { ChatChannel } from "@/lib/chat-view";
import { ChannelOptions, type ChannelManage } from "./channel-list";

export function PhoneChannels({ channels, previews, onSelect, onMarkAllRead, manage }: { channels: ChatChannel[]; previews: Record<string, string>; onSelect: (id: string) => void; onMarkAllRead: () => void; /** Hosts: each row gets the channel menu (edit, move, archive, delete). */ manage?: ChannelManage }) {
  const t = useTranslations("CommunityPhone.chat"), chat = useTranslations("CommunityChat"), phone = useCommunityPhone();
  const unread = channels.some((channel) => channel.mute !== "all" && channel.unread > 0);
  return <div className="cp cp-main min-h-0 flex-1 overflow-y-auto lg:hidden" style={{ minHeight: 0 }} data-phone-channels="">
    <h1 className="cp-h1">{t("title")}</h1><p className="cp-p cp-sub">{t("subtitle")}</p>
    <Section title={t("channels")} right={unread ? <button type="button" className="cp-btn cp-link" onClick={onMarkAllRead}>{t("markAllRead")}</button> : undefined} />
    <nav aria-label={chat("channels")} className="cp-card">{channels.length ? channels.map((channel, index) => {
      const tone = communityPhone.channels[index % 5], count = channel.mute === "none" ? channel.unread : channel.mute === "mentions_only" ? channel.mentions : 0;
      const icon: IconName = channel.accessMode === "all" ? "chat" : "shield";
      const row = <button key={channel.id} type="button" className="cp-item cp-btn" onClick={() => onSelect(channel.id)}>
        <span className="cp-tile" style={{ background: tone[0], color: tone[1] }}>{channel.emoji ? <span aria-hidden="true">{channel.emoji}</span> : <Ic name={icon} />}</span>
        <span className="cp-grow"><strong>{channel.name}</strong><small className="cp-small">{previews[channel.id] ?? channel.description ?? ""}</small></span>
        {count > 0 ? <span className="cp-badge" aria-label={t("unread", { count })}>{count > 99 ? t("many") : count}</span> : <Ic name="right" />}</button>;
      return manage ? <div key={channel.id} className="cp-between" style={{ gap: 0, borderTop: index ? "1px solid var(--cp-line-soft)" : undefined }}><div className="cp-grow" style={{ display: "contents" }}>{row}</div><ChannelOptions channel={channel} manage={manage} index={manage.order.indexOf(channel.id)} /></div> : row;
    }) : <p className="cp-p cp-pad">{t("none")}</p>}</nav>
    {phone && <><Section title={t("community")} /><div className="cp-card">
      <button type="button" className="cp-item cp-btn" onClick={() => phone.open("members")}><Ic name="people" /><span className="cp-grow"><strong>{t("members")}</strong></span><Ic name="right" /></button>
      <button type="button" className="cp-item cp-btn" onClick={() => phone.open("rules")}><Ic name="shield" /><span className="cp-grow"><strong>{t("rules")}</strong></span><Ic name="right" /></button>
      {(phone.invite || phone.link) && <button type="button" className="cp-item cp-btn" onClick={() => phone.open("invite")}><Ic name="link" /><span className="cp-grow"><strong>{t("invite")}</strong></span><Ic name="right" /></button>}
    </div></>}
  </div>;
}
