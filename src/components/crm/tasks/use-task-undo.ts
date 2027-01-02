"use client";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCrmRequest } from "../request";
import { notify } from "@/lib/toast";
import { readAgainIfReachable } from "@/hooks/use-once";

/** Deleting and completing a task apply at once; each leaves an Undo on screen. Both use the task's own versioned endpoint and permissions. */
export function useTaskUndo(tenantId: string) {
  const t = useTranslations("Tasks");
  const router = useRouter();
  const crmRequest = useCrmRequest();
  const patch = (id: string, body: Record<string, unknown>) => crmRequest(`/api/workspaces/${tenantId}/crm/tasks/${id}`, { method: "PATCH", body });
  const offer = (title: string, undo: () => Promise<void>) => notify.success(title, { duration: 10_000, action: { label: t("undo"), onClick: () => void undo() } });

  /** Archives the task. Returns the server's refusal, or null once it is deleted. */
  async function remove(task: { id: string; version: number }) {
    const result = await patch(task.id, { archived: true, version: task.version });
    if (!result.ok) return result;
    const { version } = result.data as { version: number };
    offer(t("deletedToast"), async () => {
      const back = await patch(task.id, { archived: false, version });
      if (back.ok) router.refresh(); else { notify.error(back.error); void readAgainIfReachable(() => router.refresh()); }
    });
    router.refresh();
    return null;
  }

  /** After a completion: Undo reopens it as it was, and for a repeating task removes the next occurrence, in one server call (all or nothing). */
  function completed(task: { id: string; status: string }, done: { version: number; nextTaskId?: string; noNext?: "project" | "column" }) {
    offer(t(done.noNext === "column" ? "completedNoNextColumn" : done.noNext ? "completedNoNext" : "completedToast"), async () => {
      const back = await crmRequest(`/api/workspaces/${tenantId}/crm/tasks/${task.id}/undo-completion`, { method: "POST",
        body: { status: task.status === "in_progress" ? "in_progress" : "open", version: done.version, ...(done.nextTaskId ? { nextTaskId: done.nextTaskId } : {}) } });
      if (back.ok) router.refresh(); else { notify.error(back.error); void readAgainIfReachable(() => router.refresh()); }
    });
  }
  return { remove, completed };
}
