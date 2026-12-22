/** Harvest-owned composition, no kit code of its own: the shared Home group and rows (HomeGroup, HomeLine, HomeTile) and EmptyState. Notes: docs/ui-sources.md. */
"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { BookOpen } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { HomeGroup, HomeLine, HomeTile } from "@/components/home/home-group";

export type PlanRow = { id: string; title: string; subtitle: string };

function Group({ id, title, rows }: { id: string; title: string; rows: PlanRow[] }) {
  const [open, setOpen] = useState(true);
  return <HomeGroup id={id} title={title} open={open} onOpenChange={setOpen}>
    <ul>{rows.map((row) => <li key={row.id}><HomeLine href={`/bible/plans/${row.id}`} title={row.title} subtitle={row.subtitle} left={<HomeTile app="bible" />} /></li>)}</ul>
  </HomeGroup>;
}

export function PlanList({ yours, others }: { yours: PlanRow[]; others: PlanRow[] }) {
  const t = useTranslations("ReadingPlans");
  if (!yours.length && !others.length) return <EmptyState icon={BookOpen} headingLevel={2} title={t("empty")} />;
  return <>
    {yours.length > 0 && <Group id="yours" title={t("yours")} rows={yours} />}
    {others.length > 0 && <Group id="plans" title={t("all")} rows={others} />}
  </>;
}
