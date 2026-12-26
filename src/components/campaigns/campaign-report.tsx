"use client";

import { SaveClash } from "@/components/save-clash";
import { useRef, useState } from "react";
import { notify } from "@/lib/toast";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { Check, Ellipsis, FileText, Plus } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Field, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { uploadCatalogFile } from "@/components/catalog/catalog-file-picker";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { useRequest } from "@/hooks/use-request";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import type { CampaignReportView, ReportFile, ReportView } from "@/lib/campaign-report";
import { reportFileLimit } from "@/lib/campaign-report";
import { formatCents } from "@/lib/fundraising";
import { useServerRows } from "@/hooks/use-server-rows";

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
    // Each its own count; none is derived from another. A count that is hidden (under five, or not this reader's) has no line.
    ...(["scans", "responses", "registrations", "attendance", "invited", "joined"] as const).flatMap((key) => f[key] ? [[t(key), number(f[key]!)] as [string, string]] : []),
    ...(report.pledged ?? []).map((line) => [report.pledged!.length > 1 ? `${t("pledged")} (${line.currency})` : t("pledged"), money(line.pledgedCents, line.currency)] as [string, string]),
    ...f.budget === null ? [] : [[t("planned"), money(f.budget.plannedCents, f.budget.currency)], [t("spent"), money(f.budget.spentCents, f.budget.currency)]] as [string, string][],
    ...(f.otherSpent ?? []).map((line) => [`${t("spent")} (${line.currency})`, money(line.spentCents, line.currency)] as [string, string]),
    ...(report.raised ?? []).map((line) => [report.raised!.length > 1 ? `${t("raised")} (${line.currency})` : t("raised"), money(line.raisedCents, line.currency)] as [string, string]),
  ];
  return <><dl className="grid grid-cols-2 gap-2 empty:hidden sm:grid-cols-3 lg:grid-cols-5" data-report-figures="">{rows.map(([label, value]) => <div key={label} className="min-w-0 rounded-lg bg-muted/50 px-3 py-2">
    <dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-0.5 text-sm font-semibold break-words tabular-nums">{value}</dd></div>)}</dl>
    {report.raised === null && <p className="text-sm text-muted-foreground" data-report-gifts="">{t("giftsIncluded")}</p>}</>;
}

/** The light grouped box the report's files sit in. */
const box = "divide-y rounded-xl bg-muted/50 px-3";

/** The report's files, each opening through the files module's own download, which checks access again. */
function Evidence({ tenantId, files }: { tenantId: string; files: ReportFile[] }) {
  const t = useTranslations("ProjectReport");
  if (!files.length) return null;
  return <div className="space-y-2" data-report-evidence=""><h3 className="text-sm font-medium">{t("evidence")}</h3><ul className={box}>{files.map((file) => <li key={file.id}>
    {file.deleted ? <span className="flex min-h-12 items-center gap-3 text-sm text-muted-foreground" data-file-deleted=""><FileText aria-hidden="true" className="size-4 shrink-0" />{t("fileDeleted")}</span>
      : <a href={`/api/workspaces/${tenantId}/files/${file.id}/download`} className="flex min-h-12 items-center gap-3 text-sm underline-offset-4 hover:underline">
      <FileText aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" /><span className="min-w-0 truncate">{file.name}</span></a>}</li>)}</ul></div>;
}

/** While a report is a draft: each file of the project as a row with a round check. With none yet, one row adds a file and picks it. */
function EvidencePick({ tenantId, campaignId, files, chosen, disabled, onChange, onAdded }: { tenantId: string; campaignId: string; files: ReportFile[]; chosen: string[]; disabled: boolean;
  onChange: (next: string[]) => void; onAdded: (id: string) => Promise<void> }) {
  const t = useTranslations("ProjectReport"), request = useRequest(), input = useRef<HTMLInputElement>(null), [adding, setAdding] = useState(false);
  async function add(file: File) {
    setAdding(true);
    const stored = await uploadCatalogFile(request, tenantId, file, { onStage: () => {}, onProgress: () => {} });
    const linked = stored.ok ? await request(`/api/workspaces/${tenantId}/campaigns/${campaignId}/links`, { method: "PUT", body: { kind: "file", targetId: stored.id, linked: true } }) : null;
    if (stored.ok && linked?.ok) await onAdded(stored.id);
    else notify.error(!stored.ok && "error" in stored ? stored.error : linked && !linked.ok ? linked.error : t("fileFailed"));
    setAdding(false);
  }
  return <div className="space-y-2" data-report-evidence-pick=""><h3 id="report-files" className="text-sm font-medium">{t("evidence")}</h3>
    {files.length > 0 ? <ul className={box} aria-labelledby="report-files">{files.filter((file) => !file.deleted || chosen.includes(file.id)).map((file) => { const on = chosen.includes(file.id); return <li key={file.id}>
      <button type="button" role="checkbox" aria-checked={on} disabled={disabled} onClick={() => { if (on) onChange(chosen.filter((id) => id !== file.id)); else if (chosen.length >= reportFileLimit) notify.error(t("filesFull", { count: reportFileLimit })); else onChange([...chosen, file.id]); }}
        className="flex min-h-12 w-full items-center gap-3 text-start text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
        <FileText aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" /><span className="min-w-0 flex-1 truncate">{file.deleted ? t("fileDeleted") : file.name}</span>
        <span aria-hidden="true" className={`flex size-5 shrink-0 items-center justify-center rounded-full border ${on ? "border-primary bg-primary text-primary-foreground" : "border-input bg-card"}`}>{on && <Check className="size-3.5" />}</span></button></li>; })}</ul>
      : <div className={box}><button type="button" disabled={disabled || adding} onClick={() => input.current?.click()} className="flex min-h-12 w-full items-center gap-3 text-start text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
        <Plus aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />{t(adding ? "addingFile" : "addFile")}</button></div>}
    <input ref={input} type="file" className="sr-only" tabIndex={-1} aria-hidden="true" data-report-file-input="" onChange={(event) => { const file = event.target.files?.[0]; if (file) void add(file); event.target.value = ""; }} />
  </div>;
}

/**
 * A project's report: the figures counted from its records and a few words about what happened. Drafted, sent to review, then finished by an owner
 * or admin, who keeps that day's figures. Nothing is published or sent.
 */
export function CampaignReport({ tenantId, campaignId, initial }: { tenantId: string; campaignId: string; initial: CampaignReportView }) {
  const t = useTranslations("ProjectReport"), format = useFormatter(), request = useRequest();
  const [view, setView] = useServerRows(initial), [summary, setSummary] = useState(initial.open?.summary ?? ""), [pending, setPending] = useState<string | null>(null), [error, setError] = useState("");
  // Null until a box is ticked or unticked; the stored picks show meanwhile.
  const [picked, setPicked] = useState<string[] | null>(null);
  // Another person's newer summary, when this screen holds typed words of its own.
  const [theirs, setTheirs] = useState<string | null>(null);
  const busy = pending !== null, open = view.open;
  const chosen = picked ?? open?.evidence.map((file) => file.id) ?? [];
  const { destination, setDestination, leave } = useUnsavedChangesGuard(open?.status === "draft" && (summary.trim() !== open.summary || picked !== null));

  /** A file added from the report: read the project's files again and pick the new one. */
  async function added(id: string) {
    const result = await request<CampaignReportView>(`/api/workspaces/${tenantId}/campaigns/${campaignId}/report`, { method: "GET" });
    if (!result.ok) { setError(result.error); return; }
    // Somebody else's newer words came with the files: untouched text takes them, typed text stays and asks. Never their version with my old text.
    const before = view.open?.summary ?? "", now = result.data.open?.summary ?? "";
    if (now !== before) { if (summary === before) setSummary(now); else if (summary !== now) setTheirs(now); }
    setView(result.data);
    // Not ticked or unticked here: what is stored now, so a file somebody else picked meanwhile stays picked.
    const ticked = picked ?? result.data.open?.evidence.map((file) => file.id) ?? [];
    if (ticked.length >= reportFileLimit) notify.error(t("filesFull", { count: reportFileLimit })); else setPicked([...ticked, id]);
  }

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
    <DropdownMenuTrigger asChild><Button type="button" variant="ghost" size="icon" className="-me-3.5 size-11" disabled={busy} aria-label={t("more")} data-report-more=""><Ellipsis aria-hidden="true" /></Button></DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="w-48"><DropdownMenuItem className="min-h-11" onSelect={run}>{label}</DropdownMenuItem></DropdownMenuContent>
  </DropdownMenu>;

  return <div className="space-y-4" data-project-report="">
    {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
    {open && <Card className="py-4"><CardContent className="space-y-4 px-4 lg:px-6" data-report-open={open.status}>
      <div className="flex items-center justify-between gap-3"><h2 className="text-base font-semibold">{t("version", { version: open.version })}</h2><div className="flex items-center gap-1"><Badge variant="outline">{t(`statuses.${open.status}`)}</Badge>
        {more(open.status === "draft" ? t("save") : t("sendBack"), () => { if (theirs === null) void act(open.status === "draft" ? "save" : "reopen"); })}</div></div>
      <Figures report={open} />
      {open.status === "draft" && theirs !== null && <SaveClash theirs={[{ label: t("summary"), value: theirs }]} disabled={busy} onMine={() => setTheirs(null)} onTheirs={() => { setSummary(theirs); setTheirs(null); }} />}
      {open.status === "draft"
        ? <Field><FieldLabel htmlFor="report-summary">{t("summary")}</FieldLabel><Textarea id="report-summary" rows={6} maxLength={5000} readOnly={busy && pending !== "save"} value={summary} onChange={(event) => setSummary(event.target.value)} /></Field>
        : <p className="text-sm whitespace-pre-wrap break-words">{open.summary}</p>}
      {open.status === "draft"
        ? <EvidencePick tenantId={tenantId} campaignId={campaignId} files={view.files} chosen={chosen} disabled={busy} onChange={setPicked} onAdded={added} />
        : <Evidence tenantId={tenantId} files={open.evidence} />}
      {(open.status === "draft" || view.finish) && <div data-density="comfortable"><Button type="button" className="h-12 w-full rounded-full sm:h-9 sm:w-auto" disabled={busy || theirs !== null || (open.status === "draft" && !summary.trim())}
        onClick={() => void act(open.status === "draft" ? "submit" : "finish")}>{t(open.status === "draft" ? "submit" : "finish")}</Button></div>}
    </CardContent></Card>}
    {!open && view.write && !view.finished.length && <Button type="button" className="min-h-11 rounded-full" disabled={busy} onClick={() => void act("start")}>{t("start")}</Button>}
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
