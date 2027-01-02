/** Harvest-owned composition of the shared header slot, ToolRows and the list sheet, after the approved drawing (missing-screens, "lists"). No kit code. */
"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { ListChecks, Plus } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { ToolRow, ToolRows } from "@/components/personal/tool-screen";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { ShellHeaderPortal } from "@/components/shell-header-slot";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { phoneAppPresentation } from "@/lib/phone-apps";
import { ListSheet, taskListShade, type TaskList } from "./list-sheet";

type Row = TaskList & { open: number; done: number };
/** The drawn light grey of an archived list's dot. */
const archivedShade = "color-mix(in oklab, var(--muted-foreground) 55%, var(--card))";

export function TaskLists({ tenantId, lists, archived, writable }: { tenantId: string; lists: Row[]; archived: Row[]; writable: boolean }) {
  const t = useTranslations("Tasks.lists"), tasks = `/workspaces/${tenantId}/crm/tasks`;
  const [sheet, setSheet] = useState<{ list?: Row; archived?: boolean } | null>(null);
  const tile = phoneAppPresentation("tasks");
  const dot = (color: string) => <span aria-hidden="true" className="mx-2 size-3.5 shrink-0 rounded-full" style={{ background: color }} />;
  const card = "gap-0 overflow-hidden px-3.5 py-0 shadow-soft";
  return <div className="mx-auto w-full max-w-2xl space-y-3" data-task-lists="">
    {writable && <ShellHeaderPortal><PhoneRoundButton label={t("new")} onClick={() => setSheet({})} className="ms-auto lg:hidden" data-list-add=""><Plus aria-hidden="true" className="size-5" /></PhoneRoundButton></ShellHeaderPortal>}
    <div className="flex items-center justify-between gap-3 max-lg:sr-only">
      <h1 className="text-page-title font-semibold tracking-tight">{t("title")}</h1>
      {writable && <Button className="max-lg:hidden" onClick={() => setSheet({})}><Plus aria-hidden="true" />{t("new")}</Button>}
    </div>
    {lists.length ? <Card className={card}><ToolRows label={t("title")}>
      {lists.map((list) => <ToolRow key={list.id} compact app={tile} picture={dot(taskListShade[list.color].shade)} title={list.name} titleClassName="text-base font-semibold" subtitle={t("openCount", { count: list.open })} href={`${tasks}?project=${list.id}&assignee=any`} />)}
    </ToolRows></Card> : <EmptyState icon={ListChecks} title={t("empty")} action={writable ? <Button variant="outline" className="max-lg:min-h-11" onClick={() => setSheet({})}>{t("new")}</Button> : undefined} />}
    {archived.length > 0 && <section aria-label={t("archived")} className="space-y-2">
      <h2 className="px-1 pt-2 text-sm font-medium text-muted-foreground">{t("archived")}</h2>
      <Card className={card}><ToolRows label={t("archived")}>
        {archived.map((list) => writable
          ? <ToolRow key={list.id} compact app={tile} picture={dot(archivedShade)} title={list.name} titleClassName="text-base font-semibold" subtitle={t("doneCount", { count: list.done })} onOpen={() => setSheet({ list, archived: true })} />
          : <ToolRow key={list.id} compact app={tile} picture={dot(archivedShade)} title={list.name} titleClassName="text-base font-semibold" subtitle={t("doneCount", { count: list.done })} href={`${tasks}?project=${list.id}&assignee=any&status=all`} />)}
      </ToolRows></Card>
    </section>}
    {sheet && <ListSheet key={sheet.list?.id ?? "new"} tenantId={tenantId} list={sheet.list} archived={sheet.archived} onClose={() => setSheet(null)} />}
  </div>;
}
