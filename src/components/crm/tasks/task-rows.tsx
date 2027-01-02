/** Derived from Shadcn UI Kit item todo-app6 (premium), registry retrieved 2026-11-16, approved 2026-11-16 (Kit PR 5). Visual reference only; local changes: docs/ui-sources.md. */
"use client";
import { useFormatter, useTranslations } from "next-intl";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { useClockLocale, useMinistryTimeZone } from "@/components/crm/ministry-time-zone";
import { useTaskUndo } from "@/components/crm/tasks/use-task-undo";
import { formatClock } from "@/lib/clock";
import { isOverdue, zonedDay, type TaskPriority, type TaskStatus } from "@/lib/crm-tasks";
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
  projectId?: string | null; projectName?: string | null; repeat?: string;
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
  const timeZone = useMinistryTimeZone(), clockLocale = useClockLocale();
  const router = useRouter();
  const crmRequest = useCrmRequest();
  const { completed } = useTaskUndo(tenantId);
  // A tick shows at once. It holds only for the row version it was made on: after the reload (and after an Undo) the server's row speaks.
  const [pending, setPending] = useState<Record<string, { status: TaskStatus; version: number }>>({}), [error, setError] = useState(""), [stale, setStale] = useState(false);
  async function toggle(task: TaskRowData, done: boolean) {
    const status: TaskStatus = done ? "done" : "open";
    setPending((current) => ({ ...current, [task.id]: { status, version: task.version } })); setError("");
    const result = await crmRequest(`/api/workspaces/${tenantId}/crm/tasks/${task.id}`, { method: "PATCH", body: { status, version: task.version } });
    if (!result.ok) {
      setPending((current) => { const next = { ...current }; delete next[task.id]; return next; });
      setError(result.error); setStale(result.details?.reason === "stale");
      return;
    }
    if (done) completed({ id: task.id, status: task.status }, result.data as { version: number; nextTaskId?: string; noNext?: "project" | "column" });
    router.refresh();
  }
  const base = `/workspaces/${tenantId}/crm`;
  const today = zonedDay(new Date(now), timeZone), tomorrow = new Date(Date.parse(`${today}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  const clock = (at: Date) => formatClock(at, clockLocale, timeZone);
  const shortDay = (at: Date) => format.dateTime(at, { month: "short", day: "numeric", timeZone });
  // The phone row's end (navigation reference): "Overdue", the time today, "Tomorrow", else the day. Days are the task time zone's, as the Due filters are.
  const dueEnd = (dueAt: TaskRowData["dueAt"], overdue: boolean) => {
    if (!dueAt) return null;
    const at = new Date(dueAt), day = zonedDay(at, timeZone);
    if (overdue) return t("overdue");
    if (day === today) return clock(at);
    if (day === tomorrow) return t("phoneTomorrow");
    return shortDay(at);
  };
  // The task sheet's due text keeps the day and the time; an overdue one still says when it was due.
  const dueFull = (dueAt: TaskRowData["dueAt"], overdue: boolean) => {
    if (!dueAt) return null;
    const at = new Date(dueAt), day = zonedDay(at, timeZone);
    if (overdue) return `${t("overdue")} · ${shortDay(at)}, ${clock(at)}`;
    return `${day === today ? t("phoneToday") : day === tomorrow ? t("phoneTomorrow") : shortDay(at)} · ${clock(at)}`;
  };
  return <div className="space-y-2">
    {error && <p role="alert" className="flex flex-wrap items-center gap-2 text-xs text-destructive">{error}{stale && <Button size="sm" variant="outline" className="min-h-11 lg:min-h-7" onClick={() => { setError(""); setStale(false); setPending({}); router.refresh(); }}>{t("reload")}</Button>}</p>}
    <ul className="divide-y" aria-label={label}>{tasks.map((task) => {
      const ticked = pending[task.id]?.version === task.version ? pending[task.id] : undefined;
      const status = ticked?.status ?? task.status, overdue = isOverdue(status, task.dueAt, new Date(now));
      const links = [
        !hide.includes("contact") && task.contactId && task.contactName ? { href: `${base}/people/${task.contactId}`, label: task.contactName } : null,
        !hide.includes("company") && task.companyId && task.companyName ? { href: `${base}/companies/${task.companyId}`, label: task.companyName } : null,
        !hide.includes("deal") && task.opportunityId && task.dealName ? { href: `${base}/deals/${task.opportunityId}`, label: task.dealName } : null,
      ].filter((item): item is { href: string; label: string } => !!item);
      // Phone list (navigation reference): one quiet line under the title (project or linked record, another assignee, a high priority) and the due
      // time at the end; the whole row opens the task sheet, the check stays above that cover.
      const context = [task.repeat && task.repeat !== "none" ? t(`repeatLine.${task.repeat}` as "repeatLine.daily") : null, task.projectName, ...links.map((link) => link.label), task.assigneeUserId && task.assigneeUserId !== currentUserId ? task.assigneeName : null, task.priority === "high" ? t("priorities.high") : null]
        .filter(Boolean).join(" · ");
      const end = dueEnd(task.dueAt, overdue);
      const line = [dueFull(task.dueAt, overdue), task.repeat && task.repeat !== "none" ? t(`repeatLine.${task.repeat}` as "repeatLine.daily") : null, task.projectName, task.priority === "none" ? null : t(`phonePriority.${task.priority}`), task.assigneeUserId && task.assigneeUserId !== currentUserId ? task.assigneeName : null]
        .filter(Boolean).join(" · ");
      const sheetLinks = [
        task.contactId && task.contactName ? { href: `${base}/people/${task.contactId}`, label: task.contactName, kind: "person" as const } : null,
        task.companyId && task.companyName ? { href: `${base}/companies/${task.companyId}`, label: task.companyName, kind: "company" as const } : null,
        task.opportunityId && task.dealName ? { href: `${base}/deals/${task.opportunityId}`, label: task.dealName, kind: "deal" as const } : null,
      ].filter((item) => item !== null);
      return <li key={task.id} className="relative flex min-w-0 items-start gap-3 py-3 first:pt-0 last:pb-0 max-lg:min-h-11 phone-list:min-h-12 phone-list:items-center phone-list:first:py-3 phone-list:last:py-3">
        <Checkbox className="relative z-10 mt-0.5 size-5 rounded-full border-muted-foreground/50 max-lg:after:absolute max-lg:after:-inset-3 max-lg:after:content-['']" checked={status === "done"} disabled={!writable || ticked !== undefined} aria-label={status === "done" ? t("reopenTask", { task: task.title }) : t("completeTask", { task: task.title })}
          onCheckedChange={(checked) => void toggle(task, checked === true)} />
        <div className="min-w-0 flex-1">
          <p className={cn("text-sm font-medium [overflow-wrap:anywhere]", status === "done" && "text-muted-foreground line-through")}>{task.title}</p>
          {context && <p data-task-context className="mt-0.5 hidden truncate text-xs text-muted-foreground phone-list:block">{context}</p>}
          <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground phone-list:hidden">
            {task.dueAt && <time dateTime={new Date(task.dueAt).toISOString()} className={cn(overdue && "text-warning")}>{t("dueOn", { date: `${format.dateTime(new Date(task.dueAt), { year: "numeric", month: "short", day: "numeric", timeZone })}, ${clock(new Date(task.dueAt))}` })}</time>}
            {overdue && <StatusBadge tone="warning" label={t("overdue")} />}
            {task.priority !== "none" && <StatusBadge tone={priorityTone(task.priority)} label={t(`priorities.${task.priority}`)} dot />}
            <span>{task.assigneeUserId ? task.assigneeUserId === currentUserId ? t("assignedToYou") : t("assignedTo", { name: task.assigneeName ?? t("formerMember") }) : t("unassigned")}</span>
            {links.map((link) => <Link key={link.href} href={link.href} className="relative z-10 max-w-full truncate hover:text-foreground hover:underline">{link.label}</Link>)}
          </div>
        </div>
        {end && <span data-task-end className={cn("hidden shrink-0 self-center text-xs text-muted-foreground phone-list:block", overdue && "text-destructive")}>{end}</span>}
        <TaskDialog tenantId={tenantId} members={members} currentUserId={currentUserId} rowCover readOnly={!writable}
          sheet={{ done: status === "done", busy: ticked !== undefined, line, links: sheetLinks, onToggle: () => void toggle(task, status !== "done") }} task={{
          id: task.id, version: task.version, projectId: task.projectId, title: task.title, body: task.body, priority: task.priority, dueAt: task.dueAt, assigneeUserId: task.assigneeUserId,
          contact: task.contactId ? { id: task.contactId, label: task.contactName ?? t("unavailableRecord") } : null,
          company: task.companyId ? { id: task.companyId, label: task.companyName ?? t("unavailableRecord") } : null,
          deal: task.opportunityId ? { id: task.opportunityId, label: task.dealName ?? t("unavailableRecord") } : null,
        }} />
      </li>;
    })}</ul>
  </div>;
}
