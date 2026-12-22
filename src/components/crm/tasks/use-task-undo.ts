"use client";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCrmRequest } from "../request";
import { notify } from "@/lib/toast";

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
      if (!back.ok) notify.error(back.error);
      router.refresh();
    });
    router.refresh();
    return null;
  }

  /** After a completion: Undo reopens it as it was. A repeating task's next occurrence, just made, is deleted first so the series has one open. */
  function completed(task: { id: string; status: string }, done: { version: number; nextTaskId?: string }) {
    offer(t("completedToast"), async () => {
      const next = done.nextTaskId ? await patch(done.nextTaskId, { archived: true, version: 1 }) : null;
      const back = next && !next.ok ? next : await patch(task.id, { status: task.status, version: done.version });
      if (!back.ok) notify.error(back.error);
      router.refresh();
    });
  }
  return { remove, completed };
}
