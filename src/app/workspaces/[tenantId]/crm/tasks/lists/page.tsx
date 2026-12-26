import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AccessState } from "@/components/access-state";
import { TaskLists } from "@/components/crm/tasks/task-lists";
import { uuidInput } from "@/lib/contact-input";
import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { AccessError, can } from "@/server/permissions";
import { listTaskProjects } from "@/server/task-projects";
import { getWorkspace } from "@/server/workspaces";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Tasks");
  return { title: t("pageTitle", { page: t("lists.title") }) };
}

/** The ministry's task lists: each with its open tasks, and the archived ones below. A list of a project's department belongs to that project and is not here. */
export default async function TaskListsPage({ params }: { params: Promise<{ tenantId: string }> }) {
  const session = await pageSession(), { tenantId } = await params, db = getDb();
  if (!uuidInput.safeParse(tenantId).success) return <AccessState />;
  const denied = (error: unknown) => { if (error instanceof AccessError) return null; throw error; };
  const workspace = await getWorkspace(db, session.user.id, tenantId).catch(denied);
  if (!workspace) return <AccessState />;
  const [active, archived] = await Promise.all(["0", "1"].map((value) => listTaskProjects(db, session.user.id, tenantId, { archived: value }).catch(denied)));
  if (!active || !archived) return <AccessState />;
  const own = (found: NonNullable<typeof active>) => found.projects.filter((list) => !list.campaignId)
    .map(({ id, name, color, version, open, done }) => ({ id, name, color, version, open, done }));
  return <TaskLists tenantId={tenantId} lists={own(active)} archived={own(archived)} writable={can(workspace.role, "tasks:write")} />;
}
