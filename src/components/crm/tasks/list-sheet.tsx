/** Harvest-owned: the shared quick-create sheet with a name and the three list colors, as the radio group; no kit code of its own. */
"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Check } from "lucide-react";
import { QuickField, QuickSheet } from "@/components/quick-create/quick-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { useRequest } from "@/hooks/use-request";
import { TASK_PROJECT_NAME_MAX, taskProjectColors, type TaskProjectColor } from "@/lib/crm-tasks";
import { notify } from "@/lib/toast";

export type TaskList = { id: string; name: string; color: TaskProjectColor; version: number };

/** A new list, or one being renamed, recolored, archived or brought back. */
export function ListSheet({ tenantId, list, archived = false, onClose, onArchived }: { tenantId: string; list?: TaskList; archived?: boolean; onClose: () => void; /** The list was just archived, for a screen that shows only its tasks. */ onArchived?: () => void }) {
  const t = useTranslations("Tasks.lists"), router = useRouter(), request = useRequest();
  const [name, setName] = useState(list?.name ?? ""), [color, setColor] = useState<TaskProjectColor>(list?.color ?? taskProjectColors[0]);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const base = `/api/workspaces/${tenantId}/crm/task-projects`;
  async function send(body: Record<string, unknown>, done: string) {
    setBusy(true); setError("");
    const result = await request(list ? `${base}/${list.id}` : base, { method: list ? "PATCH" : "POST", body });
    setBusy(false);
    if (!result.ok) { setError(result.error); return false; }
    notify.success(done);
    onClose();
    router.refresh();
    return true;
  }
  const save = () => void send({ name: name.trim(), color, ...(list ? { version: list.version } : {}) }, list ? t("saved") : t("created"));
  const state = async (next: boolean) => { if (await send({ archived: next, version: list!.version }, next ? t("archivedDone") : t("restored")) && next) onArchived?.(); };
  return <QuickSheet formId="task-list" title={list ? t("editTitle") : t("newTitle")} submitLabel={list ? t("save") : t("create")} busyLabel={list ? t("save") : t("create")} busy={busy}
    submitDisabled={!name.trim()} error={error} onClose={onClose} onSubmit={save}
    secondary={list && <Button type="button" variant="secondary" disabled={busy} className="h-12 w-full text-sm font-semibold" onClick={() => void state(!archived)}>{archived ? t("restore") : t("archive")}</Button>}>
    <QuickField id="task-list-name" label={t("name")}><Input id="task-list-name" value={name} maxLength={TASK_PROJECT_NAME_MAX} required autoComplete="off" onChange={(event) => setName(event.target.value)} /></QuickField>
    <QuickField id="task-list-color" label={t("color")}>
      <RadioGroup id="task-list-color" aria-label={t("color")} value={color} onValueChange={(value) => setColor(value as TaskProjectColor)} className="flex gap-3">
        {taskProjectColors.map((option, index) => <RadioGroupItem key={option} value={option} aria-label={t("colorNumber", { number: index + 1 })}
          className="relative size-11 rounded-full border-0 data-[state=checked]:ring-2 data-[state=checked]:ring-ring data-[state=checked]:ring-offset-2 data-[state=checked]:ring-offset-background [&_[data-slot=radio-group-indicator]]:hidden" style={{ background: `var(--${option})` }}>
          <Check aria-hidden="true" className={color === option ? "mx-auto size-5 text-background" : "hidden"} />
        </RadioGroupItem>)}
      </RadioGroup>
    </QuickField>
  </QuickSheet>;
}
