"use client";

import { Megaphone } from "lucide-react";
import { useTranslations } from "next-intl";
import { Skeleton } from "@/components/ui/skeleton";

/** A linked church's active outreach campaign count, the one figure the link shares with this (parent) ministry, as a Settings row: tile, name, what it counts and the number. `null` while it loads. */
export function ChurchOutreachCard({ name, count }: { name: string; count: number | "error" | null }) {
  const t = useTranslations("ChurchNetworkSettings.outreach");
  return <div className="st-item" data-church-outreach={name}>
    <span className="st-tile"><Megaphone aria-hidden="true" className="size-[18px]" /></span>
    <span className="st-grow"><span className="st-title">{name}</span><span className="st-detail">{t("description")}</span></span>
    {count === null ? <Skeleton className="h-5 w-16" />
      : count === "error" ? <span className="st-value">{t("failed")}</span>
        : <span className="st-value tabular-nums" data-outreach-count={count}>{count} {t("active", { count })}</span>}
  </div>;
}
