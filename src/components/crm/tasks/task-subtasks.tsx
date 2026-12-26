"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { TASK_SUBTASK_MAX, type TaskRepeat } from "@/lib/crm-tasks";
import { useCrmRequest } from "../request";

export type Subtask = { id?: string; title: string; done: boolean };
/** What a task holds beyond its list row: the checklist and how it repeats. */
export type TaskDetail = { version: number; status: string; repeat: TaskRepeat; subtasks: (Subtask & { id: string })[] };

/**
 * Reads them when `open`. Null while loading, after a refusal and once closed, so an earlier read is never edited or saved: a new read clears
 * the old one first, and only the latest answer counts.
 */
export function useTaskDetail(tenantId: string, taskId: string | null, open: boolean) {
  const crmRequest = useCrmRequest();
  const [detail, setDetail] = useState<(TaskDetail & { taskId: string }) | null>(null), [failed, setFailed] = useState("");
  const latest = useRef(0);
  const read = useCallback(async () => {
    if (!taskId) return;
    const ticket = ++latest.current;
    setDetail(null); setFailed("");
    const result = await crmRequest<TaskDetail>(`/api/workspaces/${tenantId}/crm/tasks/${taskId}`, { method: "GET" });
    if (ticket !== latest.current) return;
    if (result.ok) setDetail({ ...result.data, taskId }); else setFailed(result.error);
  }, [crmRequest, tenantId, taskId]);
  useEffect(() => {
    if (!open) return;
    const reads = latest;
    void Promise.resolve().then(read);
    return () => { reads.current++; setDetail(null); };
  }, [open, read]);
  return { detail: detail && detail.taskId === taskId ? detail : null, failed, reload: read, setDetail };
}

/** The checklist of the task form: a line per subtask (tick, title, remove) and add. The tick is the desktop's way to check one off. */
export function SubtaskFields({ value, onChange }: { value: Subtask[]; onChange: (next: Subtask[]) => void }) {
  const t = useTranslations("Tasks");
  return <Field className="gap-2"><FieldLabel>{t("subtasks")}</FieldLabel>
    {value.map((item, index) => <div key={item.id ?? `new-${index}`} className="flex items-center gap-2">
      {/* 44px hit area around the small box. */}
      <label className="-mx-1.5 flex size-11 shrink-0 items-center justify-start ps-1.5 lg:mx-0 lg:size-9 lg:ps-0"><Checkbox className="size-5 rounded-full border-muted-foreground max-lg:!min-h-0" aria-label={t("subtaskDone", { number: index + 1 })} checked={item.done} onCheckedChange={(checked) => onChange(value.map((other, at) => at === index ? { ...other, done: checked === true } : other))} /></label>
      <Input className="min-w-0" aria-label={t("subtaskNumber", { number: index + 1 })} value={item.title} maxLength={200} onChange={(event) => onChange(value.map((other, at) => at === index ? { ...other, title: event.target.value } : other))}
        // Enter adds the next line instead of saving the whole task.
        onKeyDown={(event) => { if (event.key !== "Enter") return; event.preventDefault(); if (item.title.trim() && value.length < TASK_SUBTASK_MAX) onChange([...value, { title: "", done: false }]); }}
        autoFocus={!item.id && !item.title} />
      <Button type="button" variant="ghost" size="icon" className="-ms-1.5 -me-3 size-11 shrink-0 lg:mx-0 lg:size-9" aria-label={t("removeSubtask", { number: index + 1 })} onClick={() => onChange(value.filter((_, at) => at !== index))}><X aria-hidden="true" /></Button>
    </div>)}
    {value.length < TASK_SUBTASK_MAX && <Button type="button" variant="outline" data-form-row="" className="min-h-11 self-start lg:min-h-9" onClick={() => onChange([...value, { title: "", done: false }])}><Plus aria-hidden="true" />{t("addSubtask")}</Button>}
  </Field>;
}

/** The task sheet's checklist: each tick saves the list under the task's version. */
export function SubtaskTicks({ tenantId, taskId, detail, writable, onSaved, onRefused }: { tenantId: string; taskId: string; detail: TaskDetail; writable: boolean; onSaved: (version: number, subtasks: TaskDetail["subtasks"]) => void; onRefused: (error: string) => void }) {
  const t = useTranslations("Tasks"), crmRequest = useCrmRequest(), router = useRouter();
  const [busy, setBusy] = useState(false);
  async function tick(id: string, done: boolean) {
    const next = detail.subtasks.map((item) => item.id === id ? { ...item, done } : item);
    setBusy(true);
    const result = await crmRequest<{ version: number }>(`/api/workspaces/${tenantId}/crm/tasks/${taskId}`, { method: "PATCH", body: { version: detail.version, subtasks: next.map((item) => ({ id: item.id, title: item.title, done: item.done })) } });
    setBusy(false);
    if (!result.ok) { onRefused(result.error); return; }
    onSaved(result.data.version, next);
    router.refresh();
  }
  return <ul aria-label={t("subtasks")} className="mt-3 divide-y" data-task-subtasks="">
    {detail.subtasks.map((item) => <li key={item.id}>
      <label className="flex min-h-11 items-center gap-3 py-1">
        <Checkbox className="size-5 rounded-full border-muted-foreground" checked={item.done} disabled={!writable || busy} onCheckedChange={(value) => void tick(item.id, value === true)} />
        <span className={item.done ? "min-w-0 text-sm text-muted-foreground line-through [overflow-wrap:anywhere]" : "min-w-0 text-sm [overflow-wrap:anywhere]"}>{item.title}</span>
      </label>
    </li>)}
  </ul>;
}
