"use client";

import { useState } from "react";
import { useFormatter, useLocale, useTranslations } from "next-intl";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { useRequest } from "@/hooks/use-request";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import type { CampaignReportView, ReportView } from "@/lib/campaign-report";
import { formatCents } from "@/lib/fundraising";

/** The figures of one report version. */
function Figures({ report }: { report: ReportView }) {
  const t = useTranslations("ProjectReport"), format = useFormatter(), locale = useLocale();
  const number = (value: number | null) => value === null ? "—" : format.number(value, "integer");
  const people = (value: number | null) => value === null ? t("fewerThanFive") : format.number(value, "integer");
  const f = report.figures, money = (cents: string, currency: string) => formatCents(cents, currency, locale);
  const rows: [string, string][] = [
    [t("tasks"), t("of", { done: number(f.tasks.done), total: number(f.tasks.total) })],
    [t("milestones"), t("of", { done: number(f.milestones.reached), total: number(f.milestones.total) })],
    ...f.events === null ? [] : [[t("events"), number(f.events)] as [string, string]],
    ...f.team === null ? [] : [[t("team"), number(f.team)] as [string, string]],
    ...f.followUp === null ? [] : [[t("askedFollowUp"), people(f.followUp.opened)], [t("connected"), people(f.followUp.connected)]] as [string, string][],
    ...f.budget === null ? [] : [[t("planned"), money(f.budget.plannedCents, f.budget.currency)], [t("spent"), money(f.budget.spentCents, f.budget.currency)]] as [string, string][],
    ...(report.raised ?? []).map((line) => [report.raised!.length > 1 ? `${t("raised")} (${line.currency})` : t("raised"), money(line.raisedCents, line.currency)] as [string, string]),
  ];
  return <><dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5" data-report-figures="">{rows.map(([label, value]) => <div key={label} className="min-w-0 rounded-lg border px-3 py-2">
    <dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-0.5 text-sm font-semibold break-words tabular-nums">{value}</dd></div>)}</dl>
    {report.raised === null && <p className="text-sm text-muted-foreground" data-report-gifts="">{t("giftsIncluded")}</p>}</>;
}

/**
 * A project's report: the figures counted from its records and a few words about what happened. Drafted, sent to review, then finished by an owner
 * or admin, who keeps that day's figures. Nothing is published or sent.
 */
export function CampaignReport({ tenantId, campaignId, initial }: { tenantId: string; campaignId: string; initial: CampaignReportView }) {
  const t = useTranslations("ProjectReport"), format = useFormatter(), request = useRequest();
  const [view, setView] = useState(initial), [summary, setSummary] = useState(initial.open?.summary ?? ""), [pending, setPending] = useState<string | null>(null), [error, setError] = useState("");
  const busy = pending !== null, open = view.open;
  const { destination, setDestination, leave } = useUnsavedChangesGuard(open?.status === "draft" && summary.trim() !== open.summary);

  async function act(action: "start" | "revise" | "save" | "submit" | "reopen" | "finish") {
    setPending(action); setError("");
    const sent = summary;
    const body = action === "start" || action === "revise" ? { action } : { action, revision: view.open!.revision, ...(view.open!.status === "draft" ? { summary: sent } : {}) };
    const result = await request<CampaignReportView>(`/api/workspaces/${tenantId}/campaigns/${campaignId}/report`, { method: "POST", body });
    setPending(null);
    if (!result.ok) { setError(result.error); return; }
    // What was typed while saving stays in the field.
    setView(result.data); setSummary((current) => current === sent ? result.data.open?.summary ?? "" : current);
  }

  return <div className="space-y-4" data-project-report="">
    {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
    {open && <Card className="py-4"><CardContent className="space-y-4 px-4 lg:px-6" data-report-open={open.status}>
      <div className="flex items-center justify-between gap-3"><h2 className="text-base font-semibold">{t("version", { version: open.version })}</h2><Badge variant="outline">{t(`statuses.${open.status}`)}</Badge></div>
      <Figures report={open} />
      {open.status === "draft"
        ? <Field><FieldLabel htmlFor="report-summary">{t("summary")}</FieldLabel><Textarea id="report-summary" rows={6} maxLength={5000} readOnly={busy && pending !== "save"} value={summary} onChange={(event) => setSummary(event.target.value)} /></Field>
        : <p className="text-sm whitespace-pre-wrap break-words">{open.summary}</p>}
      <div className="flex flex-wrap gap-2">
        {open.status === "draft" && <>
          <Button type="button" variant="outline" className="min-h-11" disabled={busy} onClick={() => void act("save")}>{t("save")}</Button>
          <Button type="button" className="min-h-11" disabled={busy || !summary.trim()} onClick={() => void act("submit")}>{t("submit")}</Button></>}
        {open.status === "review" && <>
          <Button type="button" variant="outline" className="min-h-11" disabled={busy} onClick={() => void act("reopen")}>{t("sendBack")}</Button>
          {view.finish && <Button type="button" className="min-h-11" disabled={busy} onClick={() => void act("finish")}>{t("finish")}</Button>}</>}
      </div>
    </CardContent></Card>}
    {!open && view.write && !view.finished.length && <Button type="button" className="min-h-11" disabled={busy} onClick={() => void act("start")}>{t("start")}</Button>}
    {!open && view.finish && view.finished.length > 0 && <Button type="button" variant="outline" className="min-h-11" disabled={busy} onClick={() => void act("revise")}>{t("reopen")}</Button>}
    {!open && !view.write && !view.finished.length && <p className="text-sm text-muted-foreground">{t("none")}</p>}
    {view.finished.map((report) => <Card key={report.id} className="py-4" data-report-finished={report.version}><CardContent className="space-y-4 px-4 lg:px-6">
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-base font-semibold">{t("version", { version: report.version })}</h2>
        <p className="text-xs text-muted-foreground" suppressHydrationWarning>{t("finishedOn", { date: format.dateTime(new Date(report.finishedAt!), { dateStyle: "medium" }), name: report.finishedByName ?? t("someone") })}</p></div>
      <Figures report={report} />
      {report.summary && <p className="text-sm whitespace-pre-wrap break-words">{report.summary}</p>}
    </CardContent></Card>)}
    <ConfirmDialog tone="neutral" open={destination !== null} onOpenChange={(next) => { if (!next) setDestination(null); }} title={t("leaveTitle")} description={t("leaveBody")} cancelLabel={t("stay")} confirmLabel={t("leave")} onConfirm={leave} />
  </div>;
}
