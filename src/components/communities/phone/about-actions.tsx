"use client";
/** Rows on the About screen that open the community's sheets (founder mockup): a host or member profile, rules, members, notifications and the invite link. */
import { useTranslations } from "next-intl";
import { Ava, Row } from "./ui";
import { SheetButton, useCommunityPhone } from "./phone-chrome";
import { Ic } from "./ui";
import type { DirectoryMember } from "@/server/community-forum";

export function ProfileRow({ member, label }: { member: DirectoryMember; label: string }) {
  return <SheetButton sheet={`profile:${member.userId}`} className="cp-item cp-btn"><Ava id={member.userId} name={member.name} /><span className="cp-grow"><strong>{member.name}</strong><small className="cp-small">{label}</small></span><Ic name="right" /></SheetButton>;
}

export function InfoRows() {
  const t = useTranslations("CommunityPhone.sheet"), phone = useCommunityPhone();
  if (!phone) return null;
  return <>
    <Row icon="shield" title={t("rules")} onClick={() => phone.open("rules")} />
    <Row icon="people" title={t("members")} onClick={() => phone.open("members")} />
    {phone.notifications && <Row icon="bell" title={t("notifications")} onClick={() => phone.open("notifications")} />}
    {(phone.invite || phone.link) && <Row icon="link" title={t("invite")} onClick={() => phone.open("invite")} />}
  </>;
}
