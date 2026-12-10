"use client";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { MessagesSquare, Trophy } from "lucide-react";
import { communityPointsHref } from "@/lib/navigation";
import { DataTable, type DataTableColumn, type DataTableRow } from "@/components/data-table";
import { EmptyState } from "@/components/empty-state";
import { StatusBadge } from "@/components/status-badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { defineStatusTones } from "@/lib/status-tone";
import { memberInitials } from "@/lib/community-members";
import { Button } from "@/components/ui/button";

const communityTone = defineStatusTones({ published: "success", draft: "neutral", archived: "pending" });
/** `picture`: the community picture's image address (0188), or null for the initials. */
export type CommunityListItem = { id: string; name: string; status: "draft" | "published" | "archived"; visibility: "listed" | "unlisted" | "hidden"; picture: string | null };

/** The ministry's communities, as a table (cards on phones). Data and permissions come from the page. */
export function CommunitiesTable({ tenantId, communities, manage }: { tenantId: string; communities: CommunityListItem[]; manage: boolean }) {
  const t = useTranslations("CommunitiesPage");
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
  return <DataTable label={t("title")} columns={columns} rows={rows}
    empty={<EmptyState icon={MessagesSquare} title={t(manage ? "emptyManage" : "empty")} />} />;
}

export type JoinedCommunity = { slug: string; name: string; role: "owner" | "admin" | "moderator" | "contributor" | "member" };
/**
 * Communities the signed-in person joined, from any ministry (the Communities page's Joined view, founder 6 Dec 2026), in the same table. Each opens at
 * `openBase` (the ministry's address for it: in the ministry shell on the desktop, its own shell on phones). `explore` is where the empty state points.
 */
export function JoinedCommunitiesTable({ communities, explore, openBase }: { communities: JoinedCommunity[]; explore: string; openBase: string }) {
  const t = useTranslations("CommunitiesPage");
  const columns: DataTableColumn[] = [{ id: "name", header: t("name"), card: "title" }, { id: "role", header: t("role") }, { id: "open", header: t("open"), srOnlyHeader: true, align: "end", card: "actions" }];
  const rows: DataTableRow[] = communities.map((community) => ({ id: community.slug, label: community.name, cells: {
    name: <span className="inline-flex min-h-11 items-center gap-3 font-medium lg:min-h-0">
      <Avatar aria-hidden="true" className="rounded-lg border"><AvatarFallback className="rounded-lg text-xs font-semibold">{memberInitials(community.name)}</AvatarFallback></Avatar>{community.name}</span>,
    role: t(`roles.${community.role}`),
    open: <Button asChild size="sm" variant="outline" className="min-h-11 lg:min-h-9"><Link href={`${openBase}/${encodeURIComponent(community.slug)}/forum`} prefetch={false}>{t("open")}<span className="sr-only"> {community.name}</span></Link></Button>,
  } }));
  return <DataTable label={t("joinedTitle")} columns={columns} rows={rows}
    empty={<EmptyState icon={MessagesSquare} title={t("joinedEmpty")} action={<Button asChild className="min-h-11"><Link href={explore}>{t("explore")}</Link></Button>} />} />;
}
