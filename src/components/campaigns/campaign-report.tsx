"use client";

import { useState } from "react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { Ellipsis, Paperclip } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Field, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { useRequest } from "@/hooks/use-request";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import type { CampaignReportView, ReportFile, ReportView } from "@/lib/campaign-report";
import { formatCents } from "@/lib/fundraising";

/** The figures of one report version. */
function Figures({ report }: { report: ReportView }) {
  const t = useTranslations("ProjectReport"), format = useFormatter(), locale = useLocale();
  const number = (value: number | null) => value === null ? "—" : format.number(value, "integer");
  const people = (value: number | null) => value === null ? t("fewerThanFive") : format.number(value, "integer");
  const f = report.figures, money = (cents: string, currency: string) => formatCents(cents, currency, locale);
  const rows: [string, string][] = [
    // Nothing to count, no line.
    ...f.tasks.total ? [[t("tasks"), t("of", { done: number(f.tasks.done), total: number(f.tasks.total) })] as [string, string]] : [],
    ...f.milestones.total ? [[t("milestones"), t("of", { done: number(f.milestones.reached), total: number(f.milestones.total) })] as [string, string]] : [],
    ...!f.events ? [] : [[t("events"), number(f.events)] as [string, string]],
    ...!f.team ? [] : [[t("team"), number(f.team)] as [string, string]],
    ...f.followUp === null || f.followUp.opened === 0 ? [] : [[t("askedFollowUp"), people(f.followUp.opened)], [t("connected"), people(f.followUp.connected)]] as [string, string][],
    ...f.budget === null ? [] : [[t("planned"), money(f.budget.plannedCents, f.budget.currency)], [t("spent"), money(f.budget.spentCents, f.budget.currency)]] as [string, string][],
    ...(report.raised ?? []).map((line) => [report.raised!.length > 1 ? `${t("raised")} (${line.currency})` : t("raised"), money(line.raisedCents, line.currency)] as [string, string]),
  ];
  return <><dl className="grid grid-cols-2 gap-2 empty:hidden sm:grid-cols-3 lg:grid-cols-5" data-report-figures="">{rows.map(([label, value]) => <div key={label} className="min-w-0 rounded-lg bg-muted/50 px-3 py-2">
    <dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-0.5 text-sm font-semibold break-words tabular-nums">{value}</dd></div>)}</dl>
    {report.raised === null && <p className="text-sm text-muted-foreground" data-report-gifts="">{t("giftsIncluded")}</p>}</>;
}

/** The evidence files, each opening through the files module's own download, which checks access again. */
function Evidence({ tenantId, files }: { tenantId: string; files: ReportFile[] }) {
  const t = useTranslations("ProjectReport");
  if (!files.length) return null;
  return <div data-report-evidence=""><h3 className="text-sm font-medium">{t("evidence")}</h3><ul className="divide-y">{files.map((file) => <li key={file.id}>
    <a href={`/api/workspaces/${tenantId}/files/${file.id}/download`} className="flex min-h-11 items-center gap-2 text-sm underline-offset-4 hover:underline">
      <Paperclip aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" /><span className="min-w-0 truncate">{file.name}</span></a></li>)}</ul></div>;
}

/**
 * A project's report: the figures counted from its records and a few words about what happened. Drafted, sent to review, then finished by an owner
 * or admin, who keeps that day's figures. Nothing is published or sent.
 */
export function CampaignReport({ tenantId, campaignId, initial }: { tenantId: string; campaignId: string; initial: CampaignReportView }) {
  const t = useTranslations("ProjectReport"), format = useFormatter(), request = useRequest();
  const [view, setView] = useState(initial), [summary, setSummary] = useState(initial.open?.summary ?? ""), [pending, setPending] = useState<string | null>(null), [error, setError] = useState("");
  // Null until a box is ticked or unticked; the stored picks show meanwhile.
  const [picked, setPicked] = useState<string[] | null>(null);
  const busy = pending !== null, open = view.open;
  const chosen = picked ?? open?.evidence.map((file) => file.id) ?? [];
  const { destination, setDestination, leave } = useUnsavedChangesGuard(open?.status === "draft" && (summary.trim() !== open.summary || picked !== null));

  async function act(action: "start" | "revise" | "save" | "submit" | "reopen" | "finish") {
    setPending(action); setError("");
    const sent = summary;
    const body = action === "start" || action === "revise" ? { action } : { action, revision: view.open!.revision, ...(view.open!.status === "draft" ? { summary: sent, ...(picked ? { evidence: picked } : {}) } : {}) };
    const result = await request<CampaignReportView>(`/api/workspaces/${tenantId}/campaigns/${campaignId}/report`, { method: "POST", body });
    setPending(null);
    if (!result.ok) { setError(result.error); return; }
    // What was typed while saving stays in the field.
    setView(result.data); setPicked(null); setSummary((current) => current === sent ? result.data.open?.summary ?? "" : current);
  }

  const finished = (report: ReportView) => format.dateTime(new Date(report.finishedAt!), { dateStyle: "medium" });
  const more = (label: string, run: () => void) => <DropdownMenu>
    <DropdownMenuTrigger asChild><Button type="button" variant="ghost" size="icon" className="size-11" disabled={busy} aria-label={t("more")} data-report-more=""><Ellipsis aria-hidden="true" /></Button></DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="w-48"><DropdownMenuItem className="min-h-11" onSelect={run}>{label}</DropdownMenuItem></DropdownMenuContent>
  </DropdownMenu>;

  return <div className="space-y-4" data-project-report="">
    {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
    {open && <Card className="py-4"><CardContent className="space-y-4 px-4 lg:px-6" data-report-open={open.status}>
      <div className="flex items-center justify-between gap-3"><h2 className="text-base font-semibold">{t("version", { version: open.version })}</h2><div className="flex items-center gap-1"><Badge variant="outline">{t(`statuses.${open.status}`)}</Badge>
        {more(open.status === "draft" ? t("save") : t("sendBack"), () => void act(open.status === "draft" ? "save" : "reopen"))}</div></div>
      <Figures report={open} />
      {open.status === "draft"
        ? <Field><FieldLabel htmlFor="report-summary">{t("summary")}</FieldLabel><Textarea id="report-summary" rows={6} maxLength={5000} readOnly={busy && pending !== "save"} value={summary} onChange={(event) => setSummary(event.target.value)} /></Field>
        : <p className="text-sm whitespace-pre-wrap break-words">{open.summary}</p>}
      {open.status === "draft" && view.files.length > 0
        ? <fieldset data-report-evidence-pick=""><legend className="text-sm font-medium">{t("evidence")}</legend>{view.files.map((file) => <label key={file.id} className="flex min-h-11 items-center gap-3 text-sm">
          <Checkbox checked={chosen.includes(file.id)} disabled={busy} onCheckedChange={(on) => setPicked(on === true ? [...chosen, file.id] : chosen.filter((id) => id !== file.id))} />
          <span className="min-w-0 truncate">{file.name}</span></label>)}</fieldset>
        : <Evidence tenantId={tenantId} files={open.evidence} />}
      {(open.status === "draft" || view.finish) && <Button type="button" className="min-h-11 w-full sm:w-auto" disabled={busy || (open.status === "draft" && !summary.trim())}
        onClick={() => void act(open.status === "draft" ? "submit" : "finish")}>{t(open.status === "draft" ? "submit" : "finish")}</Button>}
    </CardContent></Card>}
    {!open && view.write && !view.finished.length && <Button type="button" className="min-h-11" disabled={busy} onClick={() => void act("start")}>{t("start")}</Button>}
    {!open && !view.write && !view.finished.length && <p className="text-sm text-muted-foreground">{t("none")}</p>}
    {view.finished.map((report, index) => <Card key={report.id} className="py-4" data-report-finished={report.version}><CardContent className="space-y-4 px-4 lg:px-6">
      <div className="flex flex-wrap items-center justify-between gap-x-2"><h2 className="text-base font-semibold">{t("version", { version: report.version })}</h2>
        {!open && view.finish && index === 0 && <div className="ms-auto">{more(t("reopen"), () => void act("revise"))}</div>}
        <p className="w-full text-xs text-muted-foreground" suppressHydrationWarning>{report.finishedByName ? t("finishedOn", { date: finished(report), name: report.finishedByName }) : t("finishedDate", { date: finished(report) })}</p></div>
      <Figures report={report} />
      {report.summary && <p className="text-sm whitespace-pre-wrap break-words">{report.summary}</p>}
      <Evidence tenantId={tenantId} files={report.evidence} />
    </CardContent></Card>)}
    <ConfirmDialog tone="neutral" open={destination !== null} onOpenChange={(next) => { if (!next) setDestination(null); }} title={t("leaveTitle")} description={t("leaveBody")} cancelLabel={t("stay")} confirmLabel={t("leave")} onConfirm={leave} />
  </div>;
}
