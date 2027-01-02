/** U07 (founder approved, 23 Dec 2026): Settings > Automatic steps. Switch rows, "Stop all" and what ran. Harvest composition of the shared settings list. */
"use client";
import { useCallback, useEffect, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { CircleStop, FileText, HandHeart, ListChecks, type LucideIcon } from "lucide-react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { AppTile } from "@/components/phone-nav/app-dock";
import { SettingsList, type SettingsListRow } from "@/components/settings/settings-list";
import { Button } from "@/components/ui/button";
import { useRequest } from "@/hooks/use-request";
import type { AutomaticState, AutomaticStep } from "@/lib/automatic-steps";
import type { PhoneTone } from "@/lib/phone-apps";
import { browserTimeZone } from "@/lib/time-zone";

const tiles: Record<AutomaticStep, { icon: LucideIcon; tone: PhoneTone }> = { followup_task: { icon: ListChecks, tone: "blue" }, thanks_task: { icon: HandHeart, tone: "green" }, project_report: { icon: FileText, tone: "violet" } };
const tile = (app: { icon: LucideIcon; tone: PhoneTone }) => <AppTile app={app} className="size-[33px]" />;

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
  const steps: SettingsListRow[] = state.steps.map(({ step, enabled }) => ({ id: step, kind: "switch", icon: tiles[step].icon, leading: tile(tiles[step]), label: t(`steps.${step}`), checked: enabled, disabled: busy,
    onCheckedChange: (value) => void send("PUT", { step, enabled: value }) }));
  // On the ministry's clock; the zone is named to a reader whose device is in another. Rows only draw after the fetch, in the browser.
  const { timeZone } = state, zoneName = browserTimeZone() === timeZone ? {} : { timeZoneName: "short" as const };
  const history: SettingsListRow[] = state.runs.map((run) => {
    const when = format.dateTime(new Date(run.ranAt), { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone, ...zoneName });
    const base = { id: run.id, icon: tiles[run.step].icon, leading: tile(tiles[run.step]), label: t(`ran.${run.step}`), detail: [run.record ? run.about : t("removed"), when].filter(Boolean).join(", ") };
    return run.record ? { ...base, kind: "link", href: run.record.href } : { ...base, kind: "value" };
  });
  return <div className="max-w-xl" data-settings-screen="ministry/automatic">
    {failed && <p role="alert" className="mb-3 text-sm text-destructive">{failed}</p>}
    <SettingsList className="st-soft" groups={[{ id: "steps", rows: steps }]} />
    {state.steps.some((step) => step.enabled) && <SettingsList className="st-soft" groups={[{ id: "stop", rows: [{ id: "stop-all", kind: "open", icon: CircleStop, leading: tile({ icon: CircleStop, tone: "rose" }), label: t("stopAll"), destructive: true, disabled: busy, onSelect: () => setStopping(true) }] }]} />}
    {history.length > 0 && <SettingsList className="st-soft" groups={[{ id: "history", label: t("history"), rows: history }]} />}
    <ConfirmDialog open={stopping} onOpenChange={setStopping} title={t("stopTitle")} confirmLabel={t("stopAll")} cancelLabel={t("cancel")} failedLabel={t("stopFailed")}
      onConfirm={async () => { if (!await send("DELETE")) throw new Error(t("stopFailed")); setStopping(false); }} />
  </div>;
}
