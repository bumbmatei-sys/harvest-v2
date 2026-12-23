/** Harvest-owned composition: shadcn Item and Button; the covers are PlanCover. */
"use client";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Item, ItemActions, ItemContent, ItemDescription, ItemMedia, ItemTitle } from "@/components/ui/item";
import { PlanCover } from "./plan-cover";

export type PlanCard = { id: string; title: string; days: number; cover: string | null };
export const planHref = (id: string) => `/bible/plans/${id}`;

/** One plan in a list: a 76px cover, its days above the title and, where given, a pill that opens it. */
export function PlanRow({ plan, note, finished = false, start = true, compact = false }: { plan: PlanCard; note?: React.ReactNode; finished?: boolean; start?: boolean; compact?: boolean }) {
  const t = useTranslations("ReadingPlans");
  return <Item data-plan-row={plan.id} className="relative flex-nowrap gap-3 border-0 px-0 py-2">
    <ItemMedia className={compact ? "relative size-16 overflow-hidden rounded-xl" : "relative size-[76px] overflow-hidden rounded-xl"}>
      <PlanCover id={plan.id} title={plan.title} cover={plan.cover} />
      {finished && <span className="absolute inset-0 grid place-items-center"><span className="grid size-9 place-items-center rounded-full bg-primary text-primary-foreground"><Check aria-hidden="true" className="size-5" /></span></span>}
    </ItemMedia>
    <ItemContent className="min-w-0 gap-0.5">
      <ItemDescription className="text-xs">{t("days", { count: plan.days })}</ItemDescription>
      {/* The whole row opens the plan: the title's link covers it, so there is one link to name it. */}
      <ItemTitle className="line-clamp-2 w-full whitespace-normal"><Link href={planHref(plan.id)} prefetch={false} className="outline-none after:absolute after:inset-0 focus-visible:underline">{plan.title}</Link></ItemTitle>
      {note}
    </ItemContent>
    {start && <ItemActions className="relative"><Button asChild variant="secondary" size="sm" className="min-h-11 rounded-full px-4"><Link href={planHref(plan.id)} prefetch={false} tabIndex={-1} aria-hidden="true">{t("start")}</Link></Button></ItemActions>}
  </Item>;
}
