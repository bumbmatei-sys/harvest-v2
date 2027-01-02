/** Harvest-owned: matching a bank statement as drawn (docs/design/reference/ministry-tools/import-statement-*.html). No kit code; composed from the shared drawn-screen pieces, phone drawer, quick window and installed shadcn parts (notes in docs/ui-sources.md). */
"use client";
import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { Check, FileText, Table2, Trash2, Upload, UserRound, UserRoundPen } from "lucide-react";
import { printableDay } from "@/lib/calendar-day";
import { useRequest } from "@/hooks/use-request";
import { requestError, sharedMessage } from "@/i18n/errors";
import { CSV_MAX_BYTES } from "@/lib/csv";
import { formatCents } from "@/lib/fundraising";
import { dayDate } from "@/lib/ministry-ledger";
import {
  csvSample, statementColumns, statementDateFormats, statementDecimalSeparators, statementFields, statementMatch, statementMappingFrom,
  type StatementChoice, type StatementField, type StatementMapping, type StatementPage, type StatementRow,
} from "@/lib/manual-giving";
import { StatementMatchDialog } from "@/components/fundraising/giving-dialogs";
import { builderMainButton } from "@/components/builder/builder-phone";
import { fullScreen } from "@/components/builder/full-screen";
import { ScreenBar, ScreenDock } from "@/components/builder/screen-bar";
import { CountTiles, screenCard, ScreenColumns, screenRow, SetupRow, type CountTile } from "@/components/builder/screen-parts";
import { EmptyState } from "@/components/empty-state";
import { DropZone } from "@/components/forms/kit-drop-zone";
import { focusSheet, PhoneSheet, PhoneSheetCheck, PhoneSheetContent, phoneSheetOption } from "@/components/phone-nav/phone-sheet";
import { QuickSheet } from "@/components/quick-create/quick-form";
import UserAvatar from "@/components/user-avatar";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { cn } from "@/lib/utils";
import { useServerRows } from "@/hooks/use-server-rows";

type Upload = { file: File; headers: string[]; samples: string[][]; lines: number };
type Result = { staged: number; dropped: number; duplicates: number };

/** The upload is multipart (the server reads the file itself); errors go through the message catalogue like every other request. */
async function sendStatement(endpoint: string, file: File, action: "inspect" | "import", mapping?: StatementMapping) {
  const form = new FormData();
  form.set("file", file); form.set("action", action);
  if (mapping) form.set("mapping", JSON.stringify(mapping));
  try {
    const response = await fetch(endpoint, { method: "POST", body: form });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) return { ok: false as const, status: response.status, error: requestError(data.error, "Errors.somethingWentWrongPleaseTryAgain") };
    return { ok: true as const, data };
  } catch { return { ok: false as const, status: 0, error: sharedMessage("Errors.couldNotConnectPleaseTryAgain") }; }
}

/** The date the drawing shows for each format, so the choice reads as a day. */
const dateExample = { iso: "2026-12-31", dmy: "31/12/2026", mdy: "12/31/2026" } as const;
const selectShape = "h-11 max-w-[11rem] rounded-full border-0 bg-[var(--hv-field)] ps-4 font-semibold";

/**
 * Giving > Import statement as drawn: the statement and its columns on top, the counts, every payment with whether it is matched, and one button that
 * records the matched ones. Choosing a file opens "Columns and dates" (the ministry's last mapping for the same header row comes back). A payment opens a
 * drawer: record it, change who gave it (any live person, optionally one of their recurring gifts) or discard it. Outgoing payments are left out and a
 * payment already recorded is never staged again; the server owns all of that.
 */
export function StatementImport({ tenantId, initial }: { tenantId: string; initial: StatementPage }) {
  const t = useTranslations("ManualGiving"), s = useTranslations("ManualGiving.import.screen"), format = useFormatter(), locale = useLocale(), request = useRequest(), router = useRouter();
  const endpoint = `/api/workspaces/${tenantId}/giving/statements`;
  const [upload, setUpload] = useState<Upload | null>(null), [imported, setImported] = useState<(Result & { fileName: string; lines: number }) | null>(null);
  const [columns, setColumns] = useState<(StatementField | null)[]>([]);
  const [formats, setFormats] = useState<Pick<StatementMapping, "dateFormat" | "decimalSeparator">>({ dateFormat: "iso", decimalSeparator: "auto" });
  const [page, setPage] = useServerRows(initial), [changing, setChanging] = useState<StatementRow | null>(null), [chosen, setChosen] = useState<StatementRow | null>(null);
  const [sheet, setSheet] = useState<"file" | "columns" | "menu" | null>(null), [discarding, setDiscarding] = useState(false), [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [notice, setNotice] = useState("");
  /** Gifts recorded here since the last upload, counted beside those the upload found already recorded. */
  const [recorded, setRecorded] = useState(0);
  /** "Without a name", picked in the open payment's drawer: only then can an unmatched payment be confirmed. */
  const [nameless, setNameless] = useState(false);
  const mapping = statementMappingFrom(columns, formats);

  const reload = useCallback(async () => {
    const next = await request<StatementPage>(`${endpoint}?page=1`, { method: "GET" });
    if (!next.ok) { setError(next.error); return; }
    setPage(next.data);
  }, [endpoint, request, setPage]);

  async function inspect() {
    setError(""); setNotice("");
    if (!file) { setError(t("import.chooseFile")); return; }
    if (file.size > CSV_MAX_BYTES) { setError(sharedMessage("Errors.theFileIsLargerThan5Mb")); return; }
    setBusy(true);
    const answer = await sendStatement(endpoint, file, "inspect");
    setBusy(false);
    if (!answer.ok) { setError(answer.error); return; }
    const data = answer.data as { headers: string[]; mapping: StatementMapping | null };
    const text = await file.text();
    // Lines of the file without its header row, as a reader sees them; the server reads the file itself.
    setUpload({ file, headers: data.headers, samples: csvSample(text), lines: Math.max(0, text.split(/\r\n|\r|\n/).filter((line) => line.trim()).length - 1) });
    setImported(null);
    setColumns(statementColumns(data.headers, data.mapping));
    if (data.mapping) setFormats({ dateFormat: data.mapping.dateFormat, decimalSeparator: data.mapping.decimalSeparator });
    setFile(null);
    setSheet("columns");
  }
  async function importRows() {
    if (!upload || !mapping) return;
    setBusy(true); setError("");
    const answer = await sendStatement(endpoint, upload.file, "import", mapping);
    setBusy(false);
    if (!answer.ok) { setError(answer.error); return; }
    setImported({ ...(answer.data as Result), fileName: upload.file.name, lines: upload.lines });
    setRecorded(0);
    setSheet(null);
    await reload();
  }
  async function review(rows: StatementRow[], action: "confirm" | "reject") {
    if (!rows.length) return;
    setBusy(true); setError(""); setNotice("");
    const body = action === "confirm" ? { action, rows: rows.map((row) => ({ id: row.id, match: statementMatch(row.suggestion) })) } : { action, ids: rows.map((row) => row.id) };
    const answer = await request<{ confirmed?: unknown[]; removed?: number }>(`${endpoint}/review`, { method: "POST", body });
    setBusy(false);
    if (!answer.ok) { setError(answer.error); await reload(); return; }
    if (action === "confirm") setRecorded((count) => count + (answer.data.confirmed?.length ?? 0));
    setNotice(action === "confirm" ? t("import.confirmedCount", { count: answer.data.confirmed?.length ?? 0 }) : t("import.discardedCount", { count: answer.data.removed ?? 0 }));
    await reload();
    router.refresh();
  }
  // Change match: one row with the person (and schedule) staff picked. The row's error stays in the dialog; the list reloads after a confirmation.
  async function confirmChosen(row: StatementRow, choice: StatementChoice) {
    setError(""); setNotice("");
    const answer = await request<{ confirmed?: unknown[] }>(`${endpoint}/review`, { method: "POST", body: { action: "confirm", rows: [{ id: row.id, match: choice }] } });
    if (!answer.ok) return answer.error;
    setChanging(null);
    setRecorded((count) => count + (answer.data.confirmed?.length ?? 0));
    setNotice(t("import.confirmedCount", { count: answer.data.confirmed?.length ?? 0 }));
    await reload();
    router.refresh();
    return null;
  }

  const name = (row: StatementRow) => row.counterpartyName ?? t("import.unnamed");
  const known = (row: StatementRow) => row.suggestion.kind !== "new_gift";
  // Newest first, as drawn (the server's order is its paging order).
  const rows = [...page.rows].sort((a, b) => b.giftDate.localeCompare(a.giftDate));
  const matched = rows.filter(known);
  // One sum per currency of what the button would record.
  const sums = [...Map.groupBy(matched, (row) => row.currency)].map(([currency, rows]) => formatCents(rows.reduce((total, row) => total + BigInt(row.amountCents), 0n).toString(), currency, locale));
  const counts: CountTile[] = [
    { key: "new", label: s("new"), value: format.number(page.total) },
    // Only an upload says what it left out; what was just recorded counts with it.
    ...(imported || recorded ? [{ key: "recorded", label: s("recorded"), value: format.number((imported?.duplicates ?? 0) + recorded) }] : []),
    ...(imported ? [{ key: "out", label: s("goingOut"), value: format.number(imported.dropped) }] : []),
  ];
  const day = (value: string) => format.dateTime(printableDay(dayDate(value)), { timeZone: "UTC", day: "numeric", month: "short" });
  const mapped = columns.filter(Boolean).length;
  const columnsSummary = mapping ? s("columnsSummary", { matched: mapped, date: dateExample[formats.dateFormat] }) : t("import.mapProblem");
  const main = (className: string) => upload && !imported
    ? <Button type="button" className={className} disabled={busy} onClick={() => (mapping ? void importRows() : setSheet("columns"))}>{busy ? t("import.importing") : s("check", { count: upload.lines })}</Button>
    : !page.rows.length ? <Button type="button" className={className} onClick={() => setSheet("file")}>{s("choose")}</Button>
      : <Button type="button" className={className} disabled={busy || !matched.length} onClick={() => void review(matched, "confirm")}>{matched.length ? s("record", { count: matched.length, sum: sums.join(" + ") }) : s("nothingMatched")}</Button>;

  return <div className="flex min-w-0 flex-col gap-4 max-lg:pb-28" {...fullScreen} data-statement-import="">
    <ScreenBar title={s("title")} note={notice ? undefined : s("nothingSaved")} backHref={`/workspaces/${tenantId}/giving/gifts`} onMenu={page.rows.length || upload ? () => setSheet("menu") : undefined} action={main("h-11 rounded-full px-5 text-sm font-semibold")} />
    <ScreenColumns side={<>
      {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
      <ul className={cn(screenCard, "px-4")}>
        <SetupRow icon={FileText} tone="green" title={upload ? upload.file.name.replace(/\.csv$/i, "") : s("statement")} summary={upload ? s("lines", { count: upload.lines }) : s("chooseCsv")} onClick={() => setSheet("file")} />
        {upload && <SetupRow icon={Table2} tone="blue" title={s("columns")} summary={columnsSummary} problem={!mapping} onClick={imported ? undefined : () => setSheet("columns")} />}
      </ul>
    </>}>
      {notice && <p role="status" className="text-sm text-muted-foreground" data-statement-notice="">{notice}</p>}
      {(page.total > 0 || imported || recorded > 0) && <CountTiles items={counts} />}
      {!page.rows.length && !upload && !recorded ? <EmptyState illustration="emptyGiving" title={s("start")} />
        : !page.rows.length ? <p className={cn(screenCard, "px-4 py-6 text-center text-sm text-muted-foreground")}>{t("import.nothing")}</p>
        : <ul className={cn(screenCard, "px-4")} aria-label={t("import.reviewLabel")} data-statement-rows="">{rows.map((row) => <li key={row.id} className={screenRow}>
          <button type="button" data-statement-row={row.id} onClick={() => { setNameless(false); setChosen(row); }} className="flex min-h-[62px] w-full items-center gap-3 py-2 text-start outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
            <UserAvatar name={name(row)} colored className="size-[38px]" />
            <span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-medium">{name(row)}</span><span className="block truncate text-[13px] text-muted-foreground">{s("bankLine", { date: day(row.giftDate) })}</span></span>
            <span className="flex shrink-0 flex-col items-end gap-1"><span className="text-[15px] font-semibold tabular-nums">{formatCents(row.amountCents, row.currency, locale)}</span>
              <Badge variant="secondary" className={cn("rounded-lg px-2 py-0.5 text-xs font-semibold", known(row) ? "bg-success-tint text-success" : "bg-warning-tint text-warning")}>{known(row) ? s("matched") : s("who")}</Badge></span>
          </button>
        </li>)}</ul>}
    </ScreenColumns>
    <ScreenDock>{main(cn(builderMainButton, "h-[50px]"))}</ScreenDock>

    {sheet === "file" && <QuickSheet formId="statement" title={s("choose")} submitLabel={t("import.upload")} busyLabel={t("import.uploading")} busy={busy} submitDisabled={!file} error={error} onClose={() => { setSheet(null); setFile(null); setError(""); }} onSubmit={() => void inspect()} marker={{ "data-new-statement": "" }} focusWindow>
      <Field className="gap-2"><FieldLabel htmlFor="statement-file">{t("import.file")}</FieldLabel>
        <Input className="sr-only" id="statement-file" type="file" accept=".csv,text/csv" aria-describedby="statement-file-help" onChange={(event) => { setFile(event.currentTarget.files?.[0] ?? null); setError(""); }} />
        <DropZone htmlFor="statement-file" title={file ? file.name : s("chooseCsv")} hint={s("fileHelp")} />
        <FieldDescription id="statement-file-help" className="sr-only">{s("fileHelp")}</FieldDescription></Field>
    </QuickSheet>}
    <PhoneSheet open={sheet === "columns"} onOpenChange={(open) => { if (!open) setSheet(null); }}>
      {sheet === "columns" && upload && <PhoneSheetContent fit data-accent-action="" onOpenAutoFocus={focusSheet} title={s("columns")} closeLabel={s("close")} className="max-h-[92dvh] overflow-y-auto" data-statement-columns="">
        {error && <Alert variant="destructive" role="alert" className="mb-2"><AlertDescription>{error}</AlertDescription></Alert>}
        <ul>{upload.headers.map((header, index) => {
          const examples = upload.samples.slice(1).map((row) => row[index] ?? "").filter(Boolean).slice(0, 2).join(", ");
          return <li key={`${index}-${header}`} className={cn(screenRow, "flex min-h-[62px] items-center gap-3 py-2")}>
            <span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-medium">{header}</span><span className="block truncate text-[13px] text-muted-foreground">{examples}</span></span>
            <NativeSelect aria-label={t("import.fieldFor", { column: header })} value={columns[index] ?? ""} className={cn(selectShape, !columns[index] && "text-muted-foreground")}
              onChange={(event) => { const value = (event.target.value || null) as StatementField | null; setColumns((current) => current.map((item, position) => position === index ? value : item === value && value ? null : item)); }}>
              <NativeSelectOption value="">{t("import.dontImport")}</NativeSelectOption>
              {statementFields.map((field) => <NativeSelectOption key={field} value={field}>{t(`import.fields.${field}`)}</NativeSelectOption>)}
            </NativeSelect>
          </li>;
        })}
          <li className={cn(screenRow, "flex min-h-[62px] items-center gap-3 py-2")}><label htmlFor="statement-date-format" className="min-w-0 flex-1 text-[15px] font-medium">{t("import.dateFormat")}</label>
            <NativeSelect id="statement-date-format" className={selectShape} value={formats.dateFormat} onChange={(event) => setFormats((current) => ({ ...current, dateFormat: event.target.value as StatementMapping["dateFormat"] }))}>
              {statementDateFormats.map((value) => <NativeSelectOption key={value} value={value}>{t(`import.dateFormats.${value}`)}</NativeSelectOption>)}
            </NativeSelect></li>
          <li className={cn(screenRow, "flex min-h-[62px] items-center gap-3 py-2")}><label htmlFor="statement-decimal" className="min-w-0 flex-1 text-[15px] font-medium">{t("import.decimalSeparator")}</label>
            <NativeSelect id="statement-decimal" className={selectShape} value={formats.decimalSeparator} onChange={(event) => setFormats((current) => ({ ...current, decimalSeparator: event.target.value as StatementMapping["decimalSeparator"] }))}>
              {statementDecimalSeparators.map((value) => <NativeSelectOption key={value} value={value}>{t(`import.decimals.${value === "." ? "dot" : value === "," ? "comma" : "auto"}`)}</NativeSelectOption>)}
            </NativeSelect></li>
        </ul>
        {!mapping && <Alert className="mt-2"><AlertDescription>{t("import.mapProblem")}</AlertDescription></Alert>}
        <Button type="button" className={cn(builderMainButton, "mt-3")} disabled={busy || !mapping} onClick={() => void importRows()}>{busy ? t("import.importing") : s("done")}</Button>
      </PhoneSheetContent>}
    </PhoneSheet>
    <PhoneSheet open={chosen !== null} onOpenChange={(open) => { if (!open) setChosen(null); }}>
      {chosen && <PhoneSheetContent fit data-accent-action="" onOpenAutoFocus={focusSheet} title={name(chosen)} closeLabel={s("close")} data-statement-payment="">
        <p className="text-center text-sm text-muted-foreground">{[formatCents(chosen.amountCents, chosen.currency, locale), day(chosen.giftDate), chosen.reference ?? s("bankTransfer")].join(" · ")}</p>
        <p className="mb-2 text-center text-sm font-medium">{chosen.suggestion.kind === "new_gift" ? t("import.matches.new_gift") : t(`import.matches.${chosen.suggestion.kind}`, { name: chosen.suggestion.name ?? t("import.unnamed") })}</p>
        <div className="flex flex-col">
          {/* A payment nobody is matched to starts with choosing who gave it; it cannot be confirmed before that. */}
          {!known(chosen) && <button type="button" className={phoneSheetOption} data-statement-change="" onClick={() => { setChanging(chosen); setChosen(null); }}><UserRoundPen aria-hidden="true" />{s("choosePerson")}</button>}
          {!known(chosen) && <button type="button" className={phoneSheetOption} aria-pressed={nameless} onClick={() => setNameless((value) => !value)}><UserRound aria-hidden="true" />{s("withoutName")}<PhoneSheetCheck show={nameless} /></button>}
          <button type="button" className={cn(phoneSheetOption, "disabled:opacity-40")} disabled={busy || (!known(chosen) && !nameless)} onClick={() => { const row = chosen; setChosen(null); void review([row], "confirm"); }}><Check aria-hidden="true" />{t("import.confirm")}</button>
          {known(chosen) && <button type="button" className={phoneSheetOption} data-statement-change="" onClick={() => { setChanging(chosen); setChosen(null); }}><UserRoundPen aria-hidden="true" />{t("import.change")}</button>}
          <button type="button" className={cn(phoneSheetOption, "text-destructive")} disabled={busy} onClick={() => { const row = chosen; setChosen(null); void review([row], "reject"); }}><Trash2 aria-hidden="true" />{t("import.discard")}</button>
        </div>
      </PhoneSheetContent>}
    </PhoneSheet>
    <PhoneSheet open={sheet === "menu"} onOpenChange={(open) => { if (!open) setSheet(null); }}>
      {sheet === "menu" && <PhoneSheetContent fit data-accent-action="" onOpenAutoFocus={focusSheet} title={s("title")} closeLabel={s("close")}>
        <div className="flex flex-col">
          <button type="button" className={phoneSheetOption} onClick={() => setSheet("file")}><Upload aria-hidden="true" />{t("import.newUpload")}</button>
          {page.rows.length > 0 && <button type="button" className={cn(phoneSheetOption, "text-destructive")} onClick={() => { setSheet(null); setDiscarding(true); }}><Trash2 aria-hidden="true" />{s("discardAll")}</button>}
        </div>
      </PhoneSheetContent>}
    </PhoneSheet>
    <AlertDialog open={discarding} onOpenChange={setDiscarding}>
      <AlertDialogContent>
        <AlertDialogHeader><AlertDialogTitle>{s("discardTitle", { count: page.rows.length })}</AlertDialogTitle><AlertDialogDescription>{s("discardDescription")}</AlertDialogDescription></AlertDialogHeader>
        <AlertDialogFooter><AlertDialogCancel className="min-h-11">{s("keep")}</AlertDialogCancel><AlertDialogAction variant="destructive" className="min-h-11" onClick={() => void review(page.rows, "reject")}>{s("discardAll")}</AlertDialogAction></AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
    {changing && <StatementMatchDialog key={changing.id} tenantId={tenantId} open onOpenChange={(value) => { if (!value) setChanging(null); }}
      payment={{ label: name(changing), amountCents: changing.amountCents, currency: changing.currency, giftDate: changing.giftDate }}
      initial={changing.suggestion.kind !== "new_gift" && changing.suggestion.contactId ? { id: changing.suggestion.contactId, label: changing.suggestion.name ?? t("import.unnamed") } : null}
      onConfirm={(choice) => confirmChosen(changing, choice)} />}
  </div>;
}
