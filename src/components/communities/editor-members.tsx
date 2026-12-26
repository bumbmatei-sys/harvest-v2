/** Reuse only: the community editor's soft row card (channel-row.tsx), Avatar, DropdownMenu and ChipRow; no kit code in this file. Notes: docs/ui-sources/932.md. */
"use client";
import { MemberInitials } from "@/components/communities/member-initials";
import Link from "next/link";
import { useId, useState } from "react";
import { useTranslations } from "next-intl";
import { MoreHorizontal, Search, UserRound } from "lucide-react";
import { channelCard, rowLine } from "@/components/communities/channel-row";
import { useSupportAccess } from "@/components/communities/support-access-switch";
import { ChipRow } from "@/components/discover/discover-chips";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { activeTab, filterMembers, statusTabs } from "@/lib/community-members";

export type EditorMember = { id: string; name: string; role: string; status: string; /** Set where support threads can be given to this person. */ support?: boolean; profileHref?: string };

/** One member: round initials, the name with the role in grey under it, and a menu where there is something to do. */
function Row({ slug, member }: { slug: string; member: EditorMember }) {
  const t = useTranslations("CommunityEditor"), support = useTranslations("CommunitySupport"), id = useId();
  const access = useSupportAccess(slug, member.id, !!member.support);
  const name = member.name.trim() || t("unnamed"), role = t(`roles.${member.role as "owner"}`);
  const menu = member.profileHref !== undefined || member.support !== undefined;
  return <li className={rowLine} data-member-row={member.id}>
    <Avatar className="size-9"><AvatarFallback aria-hidden="true"><MemberInitials name={member.name} /></AvatarFallback></Avatar>
    <span className="min-w-0 flex-1"><span id={id} className="block truncate text-[15px] font-medium">{name}</span>
      <span className="block truncate text-[13px] text-muted-foreground">{member.status === "active" ? role : t("memberLine", { role, status: t(`memberStatuses.${member.status as "active"}`) })}</span></span>
    {menu && <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild><Button type="button" variant="ghost" size="icon" className="size-11 rounded-full" aria-label={t("memberActions", { name })}><MoreHorizontal aria-hidden="true" /></Button></DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {member.profileHref && <DropdownMenuItem asChild className="min-h-11"><Link href={member.profileHref} prefetch={false}><UserRound aria-hidden="true" />{t("viewProfile")}</Link></DropdownMenuItem>}
        {member.support !== undefined && <DropdownMenuCheckboxItem className="min-h-11" checked={access.on} disabled={access.busy} onCheckedChange={(on) => void access.change(on)} data-support-access={member.id}>{support("supportAccess")}</DropdownMenuCheckboxItem>}
      </DropdownMenuContent>
    </DropdownMenu>}
  </li>;
}

/** The community's people in the editor, as rows: "Invite people" first, then everyone. */
export function EditorMembers({ slug, members, invite }: { slug: string; members: EditorMember[]; invite: React.ReactNode }) {
  const t = useTranslations("CommunityScreens.members"), statuses = useTranslations("CommunityEditor.memberStatuses");
  const [query, setQuery] = useState(""), [picked, setStatus] = useState("all");
  const tabs = statusTabs(members), status = activeTab(tabs, picked);
  const shown = filterMembers(members, query).filter((member) => status === "all" || member.status === status);
  return <div className="space-y-3">
    <InputGroup className="min-h-11"><InputGroupAddon><Search aria-hidden="true" /></InputGroupAddon>
      <InputGroupInput type="search" aria-label={t("search")} placeholder={t("search")} value={query} onChange={(event) => setQuery(event.target.value)} /></InputGroup>
    {tabs.length > 2 && <ChipRow label={t("statusTabs")} labelHidden className="mx-0 px-0" chips={tabs.map((tab) => ({ id: tab.value, label: tab.value === "all" ? t("all") : statuses(tab.value as "active"), count: tab.count, active: tab.value === status, onSelect: () => setStatus(tab.value) }))} />}
    <ul className={channelCard} aria-label={t("listLabel")}>
      <li className="border-b border-[var(--hv-row-line)] last:border-b-0">{invite}</li>
      {shown.map((member) => <Row key={member.id} slug={slug} member={member} />)}
    </ul>
    {shown.length === 0 && <p className="text-sm text-muted-foreground" role="status">{t("emptyManage")}</p>}
  </div>;
}
