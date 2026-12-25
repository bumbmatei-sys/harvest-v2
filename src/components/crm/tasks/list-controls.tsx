/** Harvest-owned: the Tasks header's menu and buttons that lead to the task lists, and edit the list whose tasks are shown. Shared pieces only; no kit code. */
"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ListChecks, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { TaskQuery } from "@/lib/crm-tasks";
import { ShellHeaderPortal } from "@/components/shell-header-slot";
import { ListSheet, type TaskList } from "./list-sheet";
import { TaskMoreSheet } from "./task-toolbar";

export function TaskListControls({ tenantId, query, members, currentUserId, title, list, opened = false }: {
  /** One list's tasks are shown: on a phone the menu stands in the header, beside the list's name. */ opened?: boolean;
  tenantId: string; query: TaskQuery; members: { id: string; name: string }[]; currentUserId: string; title: string; /** The list being shown, when the reader may change it. */ list?: TaskList & { archived: boolean };
}) {
  const t = useTranslations("Tasks.lists"), router = useRouter(), [editing, setEditing] = useState(false);
  const base = `/workspaces/${tenantId}/crm/tasks`, listsHref = `${base}/lists`;
  const more = <TaskMoreSheet title={title} query={query} members={members} currentUserId={currentUserId} listsHref={listsHref} onEditList={list ? () => setEditing(true) : undefined} round={opened} />;
  return <>
    {opened ? <ShellHeaderPortal><div className="ms-auto lg:hidden">{more}</div></ShellHeaderPortal> : more}
    <div className="flex items-center gap-2 max-lg:hidden lg:me-2">
      {list && <Button variant="outline" onClick={() => setEditing(true)}><Pencil aria-hidden="true" />{t("edit")}</Button>}
      <Button asChild variant="outline"><Link href={listsHref} prefetch={false}><ListChecks aria-hidden="true" />{t("title")}</Link></Button>
    </div>
    {editing && list && <ListSheet tenantId={tenantId} list={list} archived={list.archived} onClose={() => setEditing(false)} onArchived={() => router.push(listsHref)} />}
  </>;
}
