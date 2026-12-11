/** Derived from Shadcn UI Kit item stat-card17 (premium), registry retrieved 2026-12-10, approved 2026-11-27 (Giving screens; reuse approved 10 Dec 2026 for the church network screens). Kit code; local changes: docs/ui-sources.md. */
"use client";

import { useTranslations } from "next-intl";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

/** A linked church's active outreach campaign count, the one figure the link shares with this (parent) ministry. `null` while it loads. */
export function ChurchOutreachCard({ name, count }: { name: string; count: number | "error" | null }) {
  const t = useTranslations("ChurchNetworkSettings.outreach");
  return (
    <Card className="w-full" data-church-outreach={name}>
      <CardHeader>
        <CardTitle className="text-sm"><h4 className="truncate">{name}</h4></CardTitle>
        <CardDescription className="text-xs">{t("description")}</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          {count === null ? <Skeleton className="h-8 w-24" />
            : count === "error" ? <p className="text-sm text-muted-foreground">{t("failed")}</p>
              : <p className="text-2xl font-semibold tracking-tight tabular-nums" data-outreach-count={count}>
                {count}
                <span className="text-muted-foreground ml-1.5 text-sm font-normal">{t("active", { count })}</span>
              </p>}
        </div>
      </CardContent>
    </Card>
  );
}
