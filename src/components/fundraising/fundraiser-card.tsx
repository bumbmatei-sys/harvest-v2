/** Derived from Shadcn UI Kit item list-block22 (premium), registry retrieved 2026-12-10, approved 2026-12-01 (Harvest Mobile M4c). Kit code; local changes: docs/ui-sources.md. */
"use client";

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { Globe, HandHeart } from "lucide-react";

import { cn } from "@/lib/utils";

import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  CardAction,
} from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { formatCents, progressPercent, type FundraisingRow, type FundraisingStatus } from "@/lib/fundraising";

const statusDot: Record<FundraisingStatus, string> = {
  draft: "bg-muted-foreground",
  published: "bg-success",
  closed: "bg-warning",
  archived: "bg-muted-foreground",
};
/**
 * One fundraising campaign on a phone: list-block22's card (Card with a header, CardAction status badge with its dot, the Progress bar and a muted
 * footer line) under the prototype's cover band. The whole card opens the campaign (the title link is stretched over it). Raised and the bar are
 * shown to owners and admins only; everyone else sees the goal.
 */
export function FundraiserCard({ row, href, label }: { row: FundraisingRow; href: string; label: string }) {
  const t = useTranslations("Fundraising"), locale = useLocale();
  const totals = row.totals, percent = totals ? progressPercent(totals.raisedCents, row.goalCents) : null;
  const Icon = row.campaignId ? Globe : HandHeart;
  return (
    <Card className="relative h-full gap-0 overflow-hidden py-0" data-fundraiser-card={row.id}>
      <div aria-hidden="true" className="bg-muted text-muted-foreground flex h-[6.5rem] items-center justify-center border-b">
        <Icon className="size-8 stroke-[1.2]" />
      </div>
      <CardHeader className="pt-4">
        <CardTitle className="min-w-0 truncate"><Link href={href} className="outline-none after:absolute after:inset-0 after:content-[''] focus-visible:underline">{row.title}</Link></CardTitle>
        {row.summary && <CardDescription className="line-clamp-2 text-xs">{row.summary}</CardDescription>}
        <CardAction>
          <Badge variant="outline">
            <span className={cn("size-1.5 rounded-full", statusDot[row.status])} />
            {label}
          </Badge>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-2 pt-3 pb-4">
        {percent !== null && <Progress value={Math.min(percent, 100)} className="h-1.5" aria-label={t("stats.ofGoal", { percent })} />}
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium tabular-nums">{totals ? formatCents(totals.raisedCents, row.currency, locale) : formatCents(row.goalCents, row.currency, locale)}</span>
          <span className="text-muted-foreground tabular-nums">{totals ? t("stats.ofLimit", { limit: formatCents(row.goalCents, row.currency, locale) }) : t("stats.goal")}</span>
        </div>
      </CardContent>
    </Card>
  );
}
