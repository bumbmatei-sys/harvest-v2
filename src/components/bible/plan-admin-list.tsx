/** Harvest-owned composition, no kit code of its own: the shell header slot, PhoneRoundButton, the shared Home rows (HomeLine, HomeTile) and EmptyState. Notes: docs/ui-sources.md. */
"use client";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { BookOpenCheck, Plus } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { HomeLine, HomeTile } from "@/components/home/home-group";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { ShellHeaderPortal } from "@/components/shell-header-slot";
import { Button } from "@/components/ui/button";

export const planStatusKey = { draft: "statusDraft", submitted: "statusSubmitted", approved: "statusApproved", rejected: "statusRejected", suspended: "statusSuspended" } as const;

export function PlanAdminList({ base, plans }: { base: string; plans: { id: string; title: string; days: number; status: keyof typeof planStatusKey }[] }) {
  const t = useTranslations("ReadingPlanEditor");
  return <div className="mx-auto w-full max-w-2xl min-w-0 space-y-4">
    <ShellHeaderPortal><div className="ms-auto lg:hidden"><PhoneRoundButton asChild label={t("newPlan")}><Link href={`${base}/new`} prefetch={false}><Plus aria-hidden="true" className="size-5" /></Link></PhoneRoundButton></div></ShellHeaderPortal>
    <div className="flex items-end justify-between gap-3 max-lg:sr-only">
      <h1 className="max-lg:sr-only text-page-title font-semibold tracking-tight">{t("title")}</h1>
      <Button asChild className="min-h-11 max-lg:hidden"><Link href={`${base}/new`} prefetch={false}><Plus aria-hidden="true" />{t("newPlan")}</Link></Button>
    </div>
    {plans.length === 0 ? <EmptyState icon={BookOpenCheck} headingLevel={2} title={t("empty")} action={<Button asChild className="min-h-11"><Link href={`${base}/new`} prefetch={false}>{t("newPlan")}</Link></Button>} />
      : <ul>{plans.map((plan) => <li key={plan.id}><HomeLine href={`${base}/${plan.id}`} title={plan.title} subtitle={t("listLine", { days: plan.days, status: t(planStatusKey[plan.status]) })} left={<HomeTile app="bible" />} /></li>)}</ul>}
  </div>;
}
