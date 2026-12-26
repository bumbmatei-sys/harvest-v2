/** Harvest-owned: importing a file as drawn (docs/design/reference/ministry-tools/import-statement-*.html and desktop.html). No kit code; composed from the shared screen bar, phone drawer, choice rows, initials avatar, colour tiles and installed shadcn parts (notes in docs/ui-sources.md). */
"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { ChevronRight, Download, FileText, History, Table2, Undo2, Users } from "lucide-react";
import { BuilderChoices, builderMainButton } from "@/components/builder/builder-phone";
import { fullScreen } from "@/components/builder/full-screen";
import { ScreenBar, ScreenDock } from "@/components/builder/screen-bar";
import { AppTile } from "@/components/phone-nav/app-dock";
import { focusSheet, PhoneSheet, PhoneSheetContent, phoneSheetOption } from "@/components/phone-nav/phone-sheet";
import UserAvatar from "@/components/user-avatar";
import { NewImportDialog } from "@/components/crm/imports/new-import-dialog";
import { useCrmRequest } from "@/components/crm/request";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Progress } from "@/components/ui/progress";
import { isJobTitleHeader, mappingSchema, targetsFor, type ImportEntity } from "@/lib/crm-import";
import { cn } from "@/lib/utils";

export type ImportScreenRow = { key: number; name: string; detail: string; badge: "new" | "changed" | "skipped" | "problem"; label: string; href?: string };
export type ImportScreenData = {
  id: string; entity: ImportEntity; fileName: string; rowCount: number; status: "draft" | "preview" | "running" | "completed" | "failed" | "rolled_back"; version: number;
  headers: string[]; mapping: (string | null)[]; onMatch: "skip" | "fill"; samples: string[][];
  counts: { key: string; label: string; value: number; outcome?: string }[]; ready: number; remaining: number; failed: number;
};

const card = "overflow-hidden rounded-2xl border bg-card shadow-soft";
const badgeTone = { new: "bg-success-tint text-success", changed: "bg-muted text-foreground", skipped: "bg-muted text-muted-foreground", problem: "bg-warning-tint text-warning" } as const;

/** One row of the set-up card: its tile, name and what it holds now. */
function SetupRow({ icon, tone, title, summary, onClick, problem }: { icon: typeof FileText; tone: "green" | "blue" | "violet"; title: string; summary: string; onClick?: () => void; problem?: boolean }) {
  const body = <><AppTile app={{ icon, tone }} className="size-[38px] rounded-[11px]" />
    <span className="min-w-0 flex-1 text-start"><span className="block truncate text-[15px] font-medium">{title}</span><span className={cn("block truncate text-[13px]", problem ? "text-warning" : "text-muted-foreground")}>{summary}</span></span>
    {onClick && <ChevronRight aria-hidden="true" className="size-[18px] shrink-0 text-muted-foreground rtl:rotate-180" />}</>;
  const shape = "flex min-h-[62px] w-full items-center gap-3 py-2";
  return <li className="border-b border-[var(--hv-row-line)] last:border-b-0">{onClick
    ? <button type="button" onClick={onClick} className={cn(shape, "outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50")}>{body}</button>
    : <div className={shape}>{body}</div>}</li>;
}

export function ImportScreen({ tenantId, data, rows, outcome, pagination, diagnostics, canRollBack, note, openColumns = false }: {
  tenantId: string; data: ImportScreenData; rows: ImportScreenRow[]; outcome: string; pagination?: React.ReactNode; diagnostics: boolean; canRollBack: boolean;
  /** What happened and what stays, after a failed or undone import. */ note?: string; openColumns?: boolean;
}) {
  const t = useTranslations("Imports"), s = useTranslations("Imports.screen"), format = useFormatter(), router = useRouter(), request = useCrmRequest();
  const { id, entity, status } = data;
  const root = `/workspaces/${tenantId}/crm`, base = `${root}/imports/${id}`, endpoint = `/api/workspaces/${tenantId}/crm/imports/${id}`;
  const list = `${root}/${entity === "person" ? "people" : "companies"}`;
  const editable = status === "draft" || status === "preview", finished = status === "completed" || status === "failed" || status === "rolled_back";
  const [sheet, setSheet] = useState<"columns" | "match" | "menu" | null>(openColumns && editable ? "columns" : null);
  const [fileOpen, setFileOpen] = useState(false), [undoOpen, setUndoOpen] = useState(false);
  const [mapping, setMapping] = useState(data.mapping), [error, setError] = useState(""), [busy, setBusy] = useState(false), [done, setDone] = useState<number | null>(null);
  /** Columns where a job title was picked while no organization column is there to hold it. */
  const [refused, setRefused] = useState<number[]>([]);
  // Saves run one after another so each carries the version the previous one returned.
  const version = useRef(data.version), pending = useRef(Promise.resolve());
  useEffect(() => { version.current = Math.max(version.current, data.version); }, [data.version]);
  const check = mappingSchema(entity, data.headers.length).safeParse(mapping);
  const problems = check.success ? [] : [...new Set(check.error.issues.map((issue) => issue.message))].filter((code) => code === "name_required" || code === "duplicate_target" || code === "title_needs_company");

  function save(next: { mapping?: (string | null)[]; onMatch?: "skip" | "fill" }) {
    setError("");
    pending.current = pending.current.then(async () => {
      const result = await request<{ version: number }>(endpoint, { method: "PATCH", body: { ...next, version: version.current } });
      if (!result.ok) { setError(result.error); return; }
      version.current = result.data.version;
    });
    return pending.current;
  }
  // Nothing is saved by looking: the rows are checked as soon as the columns make sense, and again after a change.
  // In the same queue as the saves: a choice made while the rows are being checked waits for the version the check returns.
  const preview = useCallback(() => {
    setBusy(true); setError("");
    pending.current = pending.current.then(async () => {
      const result = await request<{ version: number }>(`${endpoint}/preview`, { method: "POST", body: { version: version.current } });
      setBusy(false);
      if (!result.ok) { setError(result.error); return; }
      version.current = result.data.version; router.refresh();
    });
    return pending.current;
  }, [request, endpoint, router]);
  const checked = useRef(0);
  const wanted = status === "draft" && sheet !== "columns" && problems.length === 0;
  useEffect(() => {
    if (!wanted || checked.current === data.version) return;
    const timer = setTimeout(() => { checked.current = data.version; void preview(); }, 0);
    return () => clearTimeout(timer);
  }, [wanted, data.version, preview]);

  async function closeColumns() {
    setSheet(null); await pending.current; router.refresh();
  }
  async function commit() {
    setBusy(true); setError("");
    const total = data.ready;
    for (;;) {
      const result = await request<{ remaining: number }>(`${endpoint}/commit`, { method: "POST" });
      if (!result.ok) { setError(result.error); break; }
      setDone(total - result.data.remaining);
      if (result.data.remaining === 0) break;
    }
    setBusy(false); router.refresh();
  }
  async function rollback() {
    setError("");
    const result = await request(`${endpoint}/rollback`, { method: "POST" });
    if (!result.ok) { setError(result.error); return; }
    router.refresh();
  }

  // A column that cannot be used never blocks: the target moves to the column just picked, and a job title without an organization column is left out.
  function choose(index: number, target: string | null) {
    const next = mapping.map((value, position) => (position === index ? target : value === target ? null : value));
    const orphan = next.includes("company") ? [] : next.flatMap((value, position) => (value === "title" ? [position] : []));
    for (const position of orphan) next[position] = null;
    setRefused((current) => [...current.filter((position) => position !== index), ...orphan]);
    setMapping(next); void save({ mapping: next });
  }
  const needsOrganization = (index: number, header: string) => entity === "person" && !mapping[index] && !mapping.includes("company") && (refused.includes(index) || isJobTitleHeader(header));
  const title = s(entity === "person" ? "titlePeople" : "titleOrganizations");
  const state = editable ? s("nothingSaved") : s(status === "running" ? "importing" : status === "completed" ? "imported" : status === "failed" ? "failed" : "undone");
  const matched = mapping.filter(Boolean).length;
  const report = finished && data.failed > 0, menu = diagnostics || report || canRollBack;
  const label = s(entity === "person" ? "importPeople" : "importOrganizations", { count: data.ready });
  const main = (className: string) => finished
    ? <Button asChild className={className}><Link href={list}>{s(entity === "person" ? "viewPeople" : "viewOrganizations")}</Link></Button>
    : status === "running" ? <Button type="button" className={className} disabled={busy} onClick={() => void commit()}>{busy ? s("importing") : s("continueImport")}</Button>
    : status === "preview" ? <Button type="button" className={className} disabled={busy || data.ready === 0 || problems.length > 0} onClick={() => void commit()}>{busy ? s("importing") : data.ready === 0 ? s("importNone") : label}</Button>
    : <Button type="button" className={className} disabled={busy || problems.length > 0 || !error} onClick={() => void preview()}>{problems.length > 0 ? title : error ? s("tryAgain") : s("checking")}</Button>;
  const progress = done ?? Math.max(0, data.ready - data.remaining);

  return <div className="flex min-w-0 flex-col gap-4 max-lg:pb-28" {...fullScreen} data-import-screen={status}>
    <ScreenBar title={title} note={state} backHref={`${root}/imports`} onMenu={menu ? () => setSheet("menu") : undefined} action={main("h-11 rounded-full px-5 text-sm font-semibold")} />
    <div className="mx-auto grid w-full min-w-0 max-w-xl gap-4 lg:max-w-none lg:grid-cols-[minmax(0,340px)_minmax(0,1fr)] lg:items-start xl:grid-cols-[minmax(0,480px)_minmax(0,1fr)]">
      <div className="grid min-w-0 gap-4">
        {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
        {note && <Alert><AlertDescription>{note}</AlertDescription></Alert>}
        <ul className={cn(card, "px-4")}>
          <SetupRow icon={FileText} tone="green" title={data.fileName} summary={s("rows", { count: data.rowCount })} onClick={editable ? () => setFileOpen(true) : undefined} />
          <SetupRow icon={Table2} tone="blue" title={s("columns")} summary={problems.length ? t(`mappingProblems.${problems[0] as "name_required"}`) : s("columnsSummary", { matched, left: data.headers.length - matched })}
            problem={problems.length > 0} onClick={editable ? () => setSheet("columns") : undefined} />
          <SetupRow icon={Users} tone="violet" title={s(entity === "person" ? "alreadyPeople" : "alreadyOrganizations")} summary={s(data.onMatch === "fill" ? "fill" : "skipThem")} onClick={editable ? () => setSheet("match") : undefined} />
        </ul>
      </div>
      <div className="grid min-w-0 content-start gap-3 lg:-me-6 lg:-mb-6 lg:min-h-[calc(100dvh-9.5rem)] lg:rounded-tl-[22px] lg:bg-[color-mix(in_srgb,var(--foreground)_5%,var(--background))] lg:p-6">
        <div className="mx-auto grid w-full min-w-0 max-w-[700px] gap-3">
          {(status === "running" || (busy && status === "preview" && done !== null)) && <div className="grid gap-1.5"><Progress value={data.ready ? Math.round((progress / data.ready) * 100) : 0} aria-label={t("progressLabel")} />
            <p className="text-xs text-muted-foreground" aria-live="polite">{t("progress", { done: format.number(progress), total: format.number(data.ready) })}</p></div>}
          {status !== "draft" && <ul className="grid grid-cols-4 gap-2 lg:gap-2.5" data-import-counts="">{data.counts.map((item) => {
            const on = item.outcome !== undefined && item.outcome === outcome;
            const inner = <><span className="block text-[22px] leading-tight font-bold tabular-nums">{format.number(item.value)}</span><span className="block truncate text-xs text-muted-foreground">{item.label}</span></>;
            const shape = cn(card, "flex min-h-[66px] flex-col items-center justify-center px-1 text-center", on && "border-foreground/40 bg-selected");
            // A count with a filter behind it shows just those rows; the same tap again shows all.
            return <li key={item.key} className="min-w-0">{item.outcome ? <Link href={on ? base : `${base}?outcome=${item.outcome}`} aria-current={on ? "page" : undefined} className={cn(shape, "w-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50")}>{inner}</Link> : <div className={shape}>{inner}</div>}</li>;
          })}</ul>}
          {status === "draft" ? problems.length === 0 && !error && <p role="status" className="py-6 text-center text-sm text-muted-foreground">{s("checking")}</p>
            : rows.length === 0 ? <p className={cn(card, "px-4 py-6 text-center text-sm text-muted-foreground")}>{t("noRowsHere")}</p>
            : <ul className={cn(card, "px-4")} aria-label={t("rowsLabel", { file: data.fileName })} data-import-rows="">{rows.map((row) => {
              const inner = <><UserAvatar name={row.name} colored className="size-[38px]" />
                <span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-medium">{row.name}</span><span className={cn("block text-[13px] text-muted-foreground", row.badge !== "problem" && "truncate")}>{row.detail}</span></span>
                <Badge variant="secondary" className={cn("shrink-0 rounded-lg px-2 py-1 text-xs font-semibold", badgeTone[row.badge])}>{row.label}</Badge></>;
              const shape = "flex min-h-[62px] w-full items-center gap-3 py-2";
              return <li key={row.key} className="border-b border-[var(--hv-row-line)] last:border-b-0">{row.href ? <Link href={row.href} className={cn(shape, "outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50")}>{inner}</Link> : <div className={shape}>{inner}</div>}</li>;
            })}</ul>}
          {status !== "draft" && pagination}
        </div>
      </div>
    </div>
    <ScreenDock>{main(cn(builderMainButton, "h-[50px]"))}</ScreenDock>

    <PhoneSheet open={sheet === "columns"} onOpenChange={(open) => { if (!open) void closeColumns(); }}>
      {sheet === "columns" && <PhoneSheetContent fit data-accent-action="" onOpenAutoFocus={focusSheet} title={s("columns")} closeLabel={t("cancel")} className="max-h-[92dvh] overflow-y-auto" data-import-columns="">
        {error && <Alert variant="destructive" role="alert" className="mb-2"><AlertDescription>{error}</AlertDescription></Alert>}
        <ul>{data.headers.map((header, index) => {
          const examples = data.samples.map((row) => row[index] ?? "").filter(Boolean).slice(0, 2).join(", ");
          return <li key={`${index}-${header}`} className="flex min-h-[62px] items-center gap-3 border-b border-[var(--hv-row-line)] py-2 last:border-b-0">
            <span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-medium">{header}</span><span className="block truncate text-[13px] text-muted-foreground">{needsOrganization(index, header) ? <span className="text-warning">{s("needsOrganization")}</span> : examples}</span></span>
            <NativeSelect aria-label={t("fieldFor", { column: header })} value={mapping[index] ?? ""} className={cn("h-11 max-w-[11rem] rounded-full border-0 bg-[var(--hv-field)] ps-4 font-semibold", !mapping[index] && "text-muted-foreground")}
              onChange={(event) => choose(index, event.target.value || null)}>
              <NativeSelectOption value="">{s("notImported")}</NativeSelectOption>
              {targetsFor(entity).map((target) => <NativeSelectOption key={target} value={target}>{t(`targets.${target}`)}</NativeSelectOption>)}
            </NativeSelect>
          </li>;
        })}</ul>
        {problems.length > 0 && <Alert className="mt-2"><AlertDescription><ul className="list-disc pl-4">{problems.map((code) => <li key={code}>{t(`mappingProblems.${code as "name_required"}`)}</li>)}</ul></AlertDescription></Alert>}
        <Button type="button" className={cn(builderMainButton, "mt-3")} onClick={() => void closeColumns()}>{s("done")}</Button>
      </PhoneSheetContent>}
    </PhoneSheet>
    <PhoneSheet open={sheet === "match"} onOpenChange={(open) => { if (!open) setSheet(null); }}>
      {sheet === "match" && <PhoneSheetContent fit data-accent-action="" onOpenAutoFocus={focusSheet} title={s(entity === "person" ? "alreadyPeople" : "alreadyOrganizations")} closeLabel={t("cancel")} data-import-match="">
        <BuilderChoices id="on-match" label={t("onMatch")} value={data.onMatch} options={[{ value: "fill", label: s("fill") }, { value: "skip", label: s("skipThem") }]}
          onChange={(value) => { setSheet(null); void save({ onMatch: value }).then(() => router.refresh()); }} />
        <p className="mt-3 text-xs text-muted-foreground">{t(data.onMatch === "fill" ? "fillEmptyHelp" : "skipMatchesHelp")}</p>
      </PhoneSheetContent>}
    </PhoneSheet>
    <PhoneSheet open={sheet === "menu"} onOpenChange={(open) => { if (!open) setSheet(null); }}>
      {sheet === "menu" && <PhoneSheetContent fit data-accent-action="" onOpenAutoFocus={focusSheet} title={title} closeLabel={t("cancel")}>
        <div className="flex flex-col">
          {report && <a className={phoneSheetOption} href={`/api/workspaces/${tenantId}/crm/imports/${id}/report`} download onClick={() => setSheet(null)}><Download aria-hidden="true" />{s("report")}</a>}
          {diagnostics && <Link className={phoneSheetOption} href={`${root}/imports/status`}><History aria-hidden="true" />{s("status")}</Link>}
          {canRollBack && <button type="button" className={cn(phoneSheetOption, "text-destructive")} onClick={() => { setSheet(null); setUndoOpen(true); }}><Undo2 aria-hidden="true" />{s("undo")}</button>}
        </div>
      </PhoneSheetContent>}
    </PhoneSheet>
    <AlertDialog open={undoOpen} onOpenChange={setUndoOpen}>
      <AlertDialogContent>
        <AlertDialogHeader><AlertDialogTitle>{t("rollBackTitle")}</AlertDialogTitle><AlertDialogDescription>{t("rollBackDescription")}</AlertDialogDescription></AlertDialogHeader>
        <AlertDialogFooter><AlertDialogCancel className="min-h-11">{t("cancel")}</AlertDialogCancel><AlertDialogAction className="min-h-11" onClick={() => void rollback()}>{t("rollBack")}</AlertDialogAction></AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
    <NewImportDialog tenantId={tenantId} entity={entity} open={fileOpen} onOpenChange={setFileOpen} />
  </div>;
}
