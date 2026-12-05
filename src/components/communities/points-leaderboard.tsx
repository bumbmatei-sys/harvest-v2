"use client";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { Trophy } from "lucide-react";
import { DataTable, type DataTableColumn, type DataTableRow } from "@/components/data-table";
import { EmptyState } from "@/components/empty-state";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { memberInitials } from "@/lib/community-members";

export type LeaderboardEntry = { userId: string; name: string; points: number; level: number; href: string; self: boolean };

/** The leaderboard on the shared table (cards on phones): rank, member, level, points. The server already left out hidden and former members. */
export function PointsLeaderboard({ entries }: { entries: LeaderboardEntry[] }) {
  const t = useTranslations("CommunityPoints.leaderboard"), level = useTranslations("CommunityPoints"), format = useFormatter();
  const columns: DataTableColumn[] = [
    { id: "rank", header: t("rank"), showFrom: "@md", card: "hidden" }, { id: "name", header: t("member"), card: "title" },
    { id: "level", header: t("level") }, { id: "points", header: t("points"), align: "end" },
  ];
  const rows: DataTableRow[] = entries.map((entry, index) => {
    const name = entry.name.trim() || t("unnamed");
    return { id: entry.userId, label: name, cells: {
      rank: <span className="tabular-nums">{format.number(index + 1)}</span>,
      name: <span className="flex min-w-0 items-center gap-3"><span className="text-muted-foreground hidden w-5 shrink-0 text-sm tabular-nums group-data-[layout=cards]/results:inline">{format.number(index + 1)}</span><Avatar size="default"><AvatarFallback aria-hidden="true">{memberInitials(entry.name)}</AvatarFallback></Avatar>
        <span className="flex min-w-0 flex-wrap items-center gap-2"><Link href={entry.href} prefetch={false} aria-label={t("viewProfileOf", { name })} className="flex min-h-11 min-w-0 items-center break-words font-medium hover:underline">{name}</Link>
          {entry.self && <Badge variant="secondary">{t("you")}</Badge>}</span></span>,
      level: <Badge variant="outline">{level("level", { level: entry.level })}</Badge>,
      points: <span className="font-medium tabular-nums">{format.number(entry.points)}</span>,
    } };
  });
  return <DataTable label={t("label")} columns={columns} rows={rows} empty={<EmptyState icon={Trophy} title={t("empty")} size="compact" />} />;
}
