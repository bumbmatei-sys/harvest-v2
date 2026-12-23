/** U07 (founder approved, 23 Dec 2026): Settings > Automatic steps. Switch rows, "Stop all" and what ran. Harvest composition of the shared settings list. */
"use client";
import { useCallback, useEffect, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { CircleStop, FileText, ListChecks, Workflow, type LucideIcon } from "lucide-react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { EmptyState } from "@/components/empty-state";
import { SettingsList, type SettingsListRow } from "@/components/settings/settings-list";
import { Button } from "@/components/ui/button";
import { useRequest } from "@/hooks/use-request";
import type { AutomaticState, AutomaticStep } from "@/lib/automatic-steps";

const icons: Record<AutomaticStep, LucideIcon> = { followup_task: ListChecks, project_report: FileText };

export function AutomaticStepsScreen({ tenantId }: { tenantId: string }) {
  const t = useTranslations("AutomaticSteps"), format = useFormatter(), request = useRequest();
  const [state, setState] = useState<AutomaticState | null>(null), [failed, setFailed] = useState(""), [busy, setBusy] = useState(false), [stopping, setStopping] = useState(false);
  const endpoint = `/api/workspaces/${tenantId}/automatic-steps`;
  // Opening the screen also makes what is due.
  const load = useCallback(() => request<AutomaticState>(endpoint, { method: "POST" }).then((result) => { if (result.ok) { setState(result.data); setFailed(""); } else setFailed(result.error); }), [endpoint, request]);
  useEffect(() => { void load(); }, [load]);
  async function send(method: "PUT" | "DELETE", body?: object) {
    setBusy(true);
    const result = await request<AutomaticState>(endpoint, { method, ...(body ? { body } : {}) });
    if (result.ok) { setState(result.data); setFailed(""); } else setFailed(result.error);
    setBusy(false);
    return result.ok;
  }
  if (!state) return <div className="max-w-xl" data-settings-screen="ministry/automatic">
    {failed ? <div className="flex flex-wrap items-center gap-3"><p role="alert" className="text-sm text-destructive">{failed}</p><Button type="button" variant="outline" className="min-h-11" onClick={() => void load()}>{t("retry")}</Button></div>
      : <p role="status" className="text-sm text-muted-foreground">{t("loading")}</p>}
  </div>;
  const steps: SettingsListRow[] = state.steps.map(({ step, enabled }) => ({ id: step, kind: "switch", icon: icons[step], label: t(`steps.${step}`), checked: enabled, disabled: busy,
    onCheckedChange: (value) => void send("PUT", { step, enabled: value }) }));
  const history: SettingsListRow[] = state.runs.map((run) => {
    const base = { id: run.id, icon: icons[run.step], label: run.record?.title || t("removed"), detail: format.dateTime(new Date(run.ranAt), { dateStyle: "medium", timeStyle: "short" }) };
    return run.record ? { ...base, kind: "link", href: run.record.href } : { ...base, kind: "value" };
  });
  return <div className="max-w-xl" data-settings-screen="ministry/automatic">
    {failed && <p role="alert" className="mb-3 text-sm text-destructive">{failed}</p>}
    <SettingsList groups={[{ id: "steps", rows: steps }]} />
    <p className="st-note">{t("when")}</p>
    {state.steps.some((step) => step.enabled) && <SettingsList groups={[{ id: "stop", rows: [{ id: "stop-all", kind: "open", icon: CircleStop, label: t("stopAll"), destructive: true, disabled: busy, onSelect: () => setStopping(true) }] }]} />}
    {history.length ? <SettingsList groups={[{ id: "history", label: t("history"), rows: history }]} /> : <EmptyState size="compact" icon={Workflow} title={t("empty")} />}
    <ConfirmDialog open={stopping} onOpenChange={setStopping} title={t("stopTitle")} confirmLabel={t("stopAll")} cancelLabel={t("cancel")} failedLabel={t("stopFailed")}
      onConfirm={async () => { if (!await send("DELETE")) throw new Error(t("stopFailed")); setStopping(false); }} />
  </div>;
}
