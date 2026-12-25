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

/** The drawn shade of each stored color (missing-screens, "lists"): green, blue and violet. */
export const taskListShade: Record<TaskProjectColor, { shade: string; name: "green" | "blue" | "violet" }> = {
  "accent-support-1": { shade: "var(--hv-tile-green)", name: "green" },
  "accent-support-2": { shade: "var(--hv-tile-blue)", name: "blue" },
  "accent-support-3": { shade: "var(--hv-tile-violet)", name: "violet" },
};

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
  // Archive and Bring back keep what was typed: the name and color go with them.
  const state = async (next: boolean) => { if (await send({ name: name.trim() || list!.name, color, archived: next, version: list!.version }, next ? t("archivedDone") : t("restored")) && next) onArchived?.(); };
  return <QuickSheet formId="task-list" title={list ? t("editTitle") : t("newTitle")} submitLabel={list ? t("save") : t("create")} busyLabel={list ? t("save") : t("create")} busy={busy}
    submitDisabled={!name.trim()} error={error} onClose={onClose} onSubmit={save}
    secondary={list && <Button type="button" variant="secondary" disabled={busy} size="lg" data-form-button="" className="h-12 w-full text-sm font-semibold" onClick={() => void state(!archived)}>{archived ? t("restore") : t("archive")}</Button>}>
    <QuickField id="task-list-name" label={t("name")}><Input id="task-list-name" value={name} maxLength={TASK_PROJECT_NAME_MAX} required autoComplete="off" onChange={(event) => setName(event.target.value)} /></QuickField>
    <QuickField id="task-list-color" label={t("color")}>
      <RadioGroup id="task-list-color" aria-label={t("color")} value={color} onValueChange={(value) => setColor(value as TaskProjectColor)} className="flex gap-3">
        {/* The check lies over the circle: the shared radio item draws only its own dot inside. */}
        {taskProjectColors.map((option) => <span key={option} className="relative flex">
          <RadioGroupItem value={option} aria-label={t(`colors.${taskListShade[option].name}`)} className="size-11 border-0 [&_[data-slot=radio-group-indicator]]:hidden" style={{ background: taskListShade[option].shade }} />
          {color === option && <Check aria-hidden="true" data-list-color-check="" className="pointer-events-none absolute top-1/2 left-1/2 size-5 -translate-x-1/2 -translate-y-1/2 text-[var(--hv-tile-fg)]" />}
        </span>)}
      </RadioGroup>
    </QuickField>
  </QuickSheet>;
}
