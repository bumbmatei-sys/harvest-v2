import type { Metadata } from "next";
import { getFormatter, getTranslations } from "next-intl/server";
import Link from "next/link";
import { ListChecks } from "lucide-react";
import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { getWorkspace } from "@/server/workspaces";
import { runDueSteps } from "@/server/automatic-words";
import { listTasks, taskBucketCounts, getTask } from "@/server/crm-tasks";
import { AccessError, can } from "@/server/permissions";
import { uuidInput } from "@/lib/contact-input";
import { parseTaskQuery, taskQuery, taskQueryParams } from "@/lib/crm-tasks";
import { AccessState } from "@/components/access-state";
import { RecordPagination } from "@/components/crm/record-pagination";
import { TaskDialog } from "@/components/crm/tasks/task-dialog";
import { TaskRows } from "@/components/crm/tasks/task-rows";
import { TaskToolbar } from "@/components/crm/tasks/task-toolbar";
import { TaskListControls } from "@/components/crm/tasks/list-controls";
import { listTaskProjects } from "@/server/task-projects";
import { EmptyState } from "@/components/empty-state";
import { PhoneListHead, phoneListBody, phoneListFlat, phoneListSlot } from "@/components/phone-nav/phone-list-head";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Tasks");
  return { title: t("pageTitle", { page: t("tasks") }) };
}

/** Tasks: everyone's open tasks by default; every filter is URL state. */
export default async function TasksPage({ params, searchParams }: { params: Promise<{ tenantId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const t = await getTranslations("Tasks");
  const format = await getFormatter();
  const session = await pageSession(), { tenantId } = await params;
  if (!uuidInput.safeParse(tenantId).success) return <AccessState />;
  const parsed = parseTaskQuery(await searchParams);
  const query = parsed.success ? parsed.data : taskQuery.parse({});
  const db = getDb();
  const workspace = await getWorkspace(db, session.user.id, tenantId).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; });
  if (!workspace) return <AccessState />;
  await runDueSteps(db, session.user.id, tenantId, workspace.role);
  const result = await listTasks(db, session.user.id, tenantId, query).catch((error: unknown) => {
    if (error instanceof AccessError && error.status === 400) return listTasks(db, session.user.id, tenantId, taskQuery.parse({})).then((data) => ({ ...data, notice: true }));
    throw error;
  });
  // One task by its address (a notification opens exactly it). One the member may not read, or that is gone, opens nothing.
  const asked = uuidInput.safeParse((await searchParams).task);
  const linked = asked.success ? await getTask(db, session.user.id, tenantId, asked.data).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; }) : null;
  const counts = await taskBucketCounts(db, session.user.id, tenantId, query).catch(() => undefined);
  // One list's tasks: the page is named after it, and writers edit it here. A project department's list is edited with its project.
  const list = uuidInput.safeParse(query.project).success
    ? (await Promise.all(["0", "1"].map((archived) => listTaskProjects(db, session.user.id, tenantId, { archived }).then((found) => found.projects))).then((found) => found.flat()).catch(() => []))
      .find((item) => item.id === query.project)
    : undefined;
  const heading = list?.name ?? t("tasks");
  const writable = can(workspace.role, "tasks:write"), base = `/workspaces/${tenantId}/crm/tasks`;
  const mine = query.assignee === "me" || query.assignee === session.user.id;
  const filtered = (query.assignee !== "any" && !mine) || query.status !== "open" || !!query.due || !!query.related || !!query.q;
  // Phone list (founder, 5 Dec 2026): PhoneListHead puts the search with the round add button first, then the chips, then the count line.
  return <PhoneListHead className="space-y-4">
    <div {...phoneListFlat} className="flex flex-wrap items-center justify-between gap-3 max-lg:flex-nowrap">
      <div {...phoneListFlat}>
        <h1 className="flex items-center gap-2.5 text-page-title font-semibold tracking-tight">{heading}<Badge variant="secondary" className="rounded-md tabular-nums">{format.number(result.total, "integer")}</Badge></h1>
        <p data-phone-count {...phoneListSlot("count")} className="mt-0.5 text-xs text-muted-foreground lg:hidden [[data-unified-phone]_&]:sr-only">{t("phoneCount", { count: result.total })}</p></div>
      {/* An opened list's menu stands in the header, so no column is kept for it beside the search. */}
      <div {...(list ? {} : phoneListSlot("actions"))} className="flex shrink-0 items-center"><TaskListControls tenantId={tenantId} opened={!!list} title={heading} query={query} members={result.members} currentUserId={session.user.id}
        list={list && writable && !list.campaignId ? { id: list.id, name: list.name, color: list.color, version: list.version, archived: list.archivedAt !== null } : undefined} />
        {writable && <TaskDialog tenantId={tenantId} members={result.members} currentUserId={session.user.id} listId={list && !list.archivedAt ? list.id : undefined} phoneTrigger />}</div>
    </div>
    {linked && writable && <TaskDialog key={linked.id} tenantId={tenantId} members={result.members} currentUserId={session.user.id} deepLink task={{ id: linked.id, version: linked.version, projectId: linked.projectId, title: linked.title, body: linked.body, priority: linked.priority, dueAt: linked.dueAt, assigneeUserId: linked.assigneeUserId,
      contact: linked.contactId ? { id: linked.contactId, label: linked.contactName ?? t("unavailableRecord") } : null,
      company: linked.companyId ? { id: linked.companyId, label: linked.companyName ?? t("unavailableRecord") } : null,
      deal: linked.opportunityId ? { id: linked.opportunityId, label: linked.dealName ?? t("unavailableRecord") } : null }} />}
    {(!parsed.success || "notice" in result) && <Alert variant="destructive"><AlertDescription>{t("invalidFiltersNotice")}</AlertDescription></Alert>}
    {!writable && <Alert><AlertDescription>{t("viewOnlyTasks")}</AlertDescription></Alert>}
    <TaskToolbar query={query} members={result.members} currentUserId={session.user.id} counts={counts} />
    <div {...phoneListBody}>
    {result.tasks.length ? <div className="space-y-3">
      <Card className="py-4 phone-list:border-0 phone-list:bg-transparent phone-list:py-0 phone-list:shadow-none"><CardContent className="px-4 phone-list:px-0">
        <TaskRows tenantId={tenantId} tasks={result.tasks} members={result.members} currentUserId={session.user.id} writable={writable} now={result.now} label={t("taskList")} />
      </CardContent></Card>
      <RecordPagination base={base} params={taskQueryParams({ ...query, page: 1 }).toString()} page={result.page} total={result.total} label={t("taskPages")} />
    </div> : <EmptyState solid className="lg:min-h-[280px]" headingLevel={2}
      {...(result.empty ? { illustration: "emptyTasks" as const } : { icon: ListChecks })}
      title={result.empty ? t("noTasksYet") : filtered ? t("noMatchingTasks") : mine ? t("nothingAssignedToYou") : t("noOpenTasks")}
      description={result.empty ? t(writable ? "noTasksYetHelp" : "noTasksYetViewer") : filtered ? t("noMatchingTasksHelp") : mine ? t("nothingAssignedToYouHelp") : t("noOpenTasksHelp")}
      action={result.empty ? (writable ? <TaskDialog tenantId={tenantId} members={result.members} currentUserId={session.user.id} listId={list && !list.archivedAt ? list.id : undefined} variant="outline" /> : undefined)
        : <Button variant="outline" className="max-lg:min-h-11" asChild><Link href={filtered || mine ? base : `${base}?status=all`}>{filtered ? t("resetFilters") : mine ? t("showEveryonesTasks") : t("showCompletedToo")}</Link></Button>} />}
    </div>
  </PhoneListHead>;
}
