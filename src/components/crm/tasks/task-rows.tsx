/** Derived from Shadcn UI Kit item todo-app6 (premium), registry retrieved 2026-11-16, approved 2026-11-16 (Kit PR 5). Visual reference only; local changes: docs/ui-sources.md. */
"use client";
import { useFormatter, useTranslations } from "next-intl";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { useMinistryTimeZone } from "@/components/crm/ministry-time-zone";
import { isOverdue, type TaskPriority, type TaskStatus } from "@/lib/crm-tasks";
import { Button } from "@/components/ui/button";
import { defineStatusTones } from "@/lib/status-tone";
import { StatusBadge } from "@/components/status-badge";
import { Checkbox } from "@/components/ui/checkbox";
import { useCrmRequest } from "../request";
import { TaskDialog } from "./task-dialog";

const priorityTone = defineStatusTones({ none: "neutral", low: "neutral", medium: "warning", high: "danger" });

export type TaskRowData = {
  id: string; version: number; title: string; body: string; status: TaskStatus; priority: TaskPriority; dueAt: Date | string | null;
  assigneeUserId: string | null; assigneeName: string | null; contactId: string | null; contactName: string | null;
  companyId: string | null; companyName: string | null; opportunityId: string | null; dealName: string | null;
};

/**
 * Task rows with a completion checkbox (Space toggles it from the keyboard). The toggle
 * applies at once and is sent with the task's version; a refusal (for example a stale
 * version) puts it back and says why, with a Reload for conflicts.
 */
export function TaskRows({ tenantId, tasks, members, currentUserId, writable, now, hide = [], label }: {
  tenantId: string; tasks: TaskRowData[]; members: { id: string; name: string }[]; currentUserId: string; writable: boolean; now: string;
  hide?: ("contact" | "company" | "deal")[]; label: string;
}) {
  const t = useTranslations("Tasks");
  const format = useFormatter();
  const timeZone = useMinistryTimeZone();
  const router = useRouter();
  const crmRequest = useCrmRequest();
  const [pending, setPending] = useState<Record<string, TaskStatus>>({}), [error, setError] = useState(""), [stale, setStale] = useState(false);
  async function toggle(task: TaskRowData, done: boolean) {
    const status: TaskStatus = done ? "done" : "open";
    setPending((current) => ({ ...current, [task.id]: status })); setError("");
    const result = await crmRequest(`/api/workspaces/${tenantId}/crm/tasks/${task.id}`, { method: "PATCH", body: { status, version: task.version } });
    if (!result.ok) {
      setPending((current) => { const next = { ...current }; delete next[task.id]; return next; });
      setError(result.error); setStale(result.details?.reason === "stale");
      return;
    }
    router.refresh();
  }
  const base = `/workspaces/${tenantId}/crm`;
  return <div className="space-y-2">
    {error && <p role="alert" className="flex flex-wrap items-center gap-2 text-xs text-destructive">{error}{stale && <Button size="sm" variant="outline" className="h-7" onClick={() => { setError(""); setStale(false); setPending({}); router.refresh(); }}>{t("reload")}</Button>}</p>}
    <ul className="divide-y" aria-label={label}>{tasks.map((task) => {
      const status = pending[task.id] ?? task.status, overdue = isOverdue(status, task.dueAt, new Date(now));
      const links = [
        !hide.includes("contact") && task.contactId && task.contactName ? { href: `${base}/people/${task.contactId}`, label: task.contactName } : null,
        !hide.includes("company") && task.companyId && task.companyName ? { href: `${base}/companies/${task.companyId}`, label: task.companyName } : null,
        !hide.includes("deal") && task.opportunityId && task.dealName ? { href: `${base}/deals/${task.opportunityId}`, label: task.dealName } : null,
      ].filter((item): item is { href: string; label: string } => !!item);
      // Phone list (prototype): a round check, and the whole row opens the task instead of the pencil; the check and links stay above that cover.
      return <li key={task.id} className="relative flex min-w-0 items-start gap-3 py-3 first:pt-0 last:pb-0 max-lg:min-h-11">
        <Checkbox className="relative z-10 mt-0.5 border-muted-foreground/50 phone-list:size-5 phone-list:rounded-full max-lg:after:absolute max-lg:after:-inset-3 max-lg:after:content-['']" checked={status === "done"} disabled={!writable || task.id in pending} aria-label={status === "done" ? t("reopenTask", { task: task.title }) : t("completeTask", { task: task.title })}
          onCheckedChange={(checked) => void toggle(task, checked === true)} />
        <div className="min-w-0 flex-1">
          <p className={cn("text-sm font-medium [overflow-wrap:anywhere]", status === "done" && "text-muted-foreground line-through")}>{task.title}</p>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            {task.dueAt && <time dateTime={new Date(task.dueAt).toISOString()} className={cn(overdue && "text-warning")}>{t("dueOn", { date: format.dateTime(new Date(task.dueAt), { dateStyle: "medium", timeStyle: "short", timeZone }) })}</time>}
            {overdue && <StatusBadge tone="warning" label={t("overdue")} />}
            {task.priority !== "none" && <StatusBadge tone={priorityTone(task.priority)} label={t(`priorities.${task.priority}`)} dot />}
            <span>{task.assigneeUserId ? task.assigneeUserId === currentUserId ? t("assignedToYou") : t("assignedTo", { name: task.assigneeName ?? t("formerMember") }) : t("unassigned")}</span>
            {links.map((link) => <Link key={link.href} href={link.href} className="relative z-10 max-w-full truncate hover:text-foreground hover:underline">{link.label}</Link>)}
          </div>
        </div>
        {writable && <TaskDialog tenantId={tenantId} members={members} currentUserId={currentUserId} rowCover task={{
          id: task.id, version: task.version, title: task.title, body: task.body, priority: task.priority, dueAt: task.dueAt, assigneeUserId: task.assigneeUserId,
          contact: task.contactId ? { id: task.contactId, label: task.contactName ?? t("unavailableRecord") } : null,
          company: task.companyId ? { id: task.companyId, label: task.companyName ?? t("unavailableRecord") } : null,
          deal: task.opportunityId ? { id: task.opportunityId, label: task.dealName ?? t("unavailableRecord") } : null,
        }} />}
      </li>;
    })}</ul>
  </div>;
}
