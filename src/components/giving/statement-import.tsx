/** Harvest-owned composition, no kit code of its own: the CRM import screens' pattern (shared Stepper, Card, the column mapping Table with one NativeSelect per column, the outcome chips) and the shared DataTable (tables14 reference) with row selection for the review. Notes: docs/ui-sources.md. */
"use client";
import { useCallback, useState } from "react";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useRouter } from "next/navigation";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { printableDay } from "@/lib/calendar-day";
import { Check, FileUp, Trash2, Upload, UserRoundPen } from "lucide-react";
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
import { Stepper } from "@/components/stepper";
import { DataTable, type DataTableColumn, type DataTableRow } from "@/components/data-table";
import { EmptyState } from "@/components/empty-state";
import { StatusBadge } from "@/components/status-badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Spinner } from "@/components/ui/spinner";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

type Step = "upload" | "map" | "review";
type Upload = { file: File; headers: string[]; samples: string[][] };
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

/**
 * Giving > Import statement (the CRM import flow for a bank statement CSV): Upload → Map columns (one select per column, Date, Amount, Currency,
 * Reference and Payer name each once; the ministry's last mapping for the same header row comes back) → Review. Review lists the staged incoming
 * payments with the server's suggestion (a recurring gift's due date, a person with that name, or a new gift); each row or a selection is confirmed
 * (recorded as a gift) or discarded. Outgoing payments are left out; a payment already recorded is never staged again. Change match confirms one
 * row with a person staff choose (any live person in the ministry) and, optionally, one of that person's live recurring gifts in the payment's currency.
 */
export function StatementImport({ tenantId, initial }: { tenantId: string; initial: StatementPage }) {
  const t = useTranslations("ManualGiving"), format = useFormatter(), locale = useLocale(), request = useRequest(), router = useRouter();
  const endpoint = `/api/workspaces/${tenantId}/giving/statements`;
  const [step, setStep] = useState<Step>(initial.rows.length ? "review" : "upload");
  const [upload, setUpload] = useState<Upload | null>(null), [file, setFile] = useState<File | null>(null);
  const [columns, setColumns] = useState<(StatementField | null)[]>([]);
  const [formats, setFormats] = useState<Pick<StatementMapping, "dateFormat" | "decimalSeparator">>({ dateFormat: "iso", decimalSeparator: "auto" });
  const [page, setPage] = useState(initial), [selected, setSelected] = useState<string[]>([]);
  const [changing, setChanging] = useState<StatementRow | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [result, setResult] = useState<Result | null>(null), [notice, setNotice] = useState("");
  const mapping = statementMappingFrom(columns, formats);
  // Selection (Confirm or Discard several) from 1024px; a phone confirms or discards row by row with 44px buttons.
  const wide = useMediaQuery("(min-width: 1024px)");

  const reload = useCallback(async () => {
    const next = await request<StatementPage>(`${endpoint}?page=1`, { method: "GET" });
    if (!next.ok) { setError(next.error); return; }
    setPage(next.data); setSelected((current) => current.filter((id) => next.data.rows.some((row) => row.id === id)));
  }, [endpoint, request]);

  async function inspect(event: React.FormEvent) {
    event.preventDefault(); setError(""); setNotice("");
    if (!file) { setError(t("import.chooseFile")); return; }
    if (file.size > CSV_MAX_BYTES) { setError(sharedMessage("Errors.theFileIsLargerThan5Mb")); return; }
    setBusy(true);
    const answer = await sendStatement(endpoint, file, "inspect");
    setBusy(false);
    if (!answer.ok) { setError(answer.error); return; }
    const data = answer.data as { headers: string[]; mapping: StatementMapping | null };
    setUpload({ file, headers: data.headers, samples: csvSample(await file.text()) });
    setColumns(statementColumns(data.headers, data.mapping));
    if (data.mapping) setFormats({ dateFormat: data.mapping.dateFormat, decimalSeparator: data.mapping.decimalSeparator });
    setStep("map");
  }
  async function importRows() {
    if (!upload || !mapping) return;
    setBusy(true); setError("");
    const answer = await sendStatement(endpoint, upload.file, "import", mapping);
    setBusy(false);
    if (!answer.ok) { setError(answer.error); return; }
    setResult(answer.data as Result);
    await reload();
    setStep("review");
  }
  async function review(rows: StatementRow[], action: "confirm" | "reject") {
    if (!rows.length) return;
    setBusy(true); setError(""); setNotice("");
    const body = action === "confirm" ? { action, rows: rows.map((row) => ({ id: row.id, match: statementMatch(row.suggestion) })) } : { action, ids: rows.map((row) => row.id) };
    const answer = await request<{ confirmed?: unknown[]; removed?: number }>(`${endpoint}/review`, { method: "POST", body });
    setBusy(false);
    if (!answer.ok) { setError(answer.error); await reload(); return; }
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
    setNotice(t("import.confirmedCount", { count: answer.data.confirmed?.length ?? 0 }));
    await reload();
    router.refresh();
    return null;
  }
  const restart = () => { setStep("upload"); setUpload(null); setFile(null); setResult(null); setError(""); setNotice(""); };

  const match = (row: StatementRow) => {
    const suggestion = row.suggestion;
    const text = suggestion.kind === "new_gift" ? t("import.matches.new_gift") : t(`import.matches.${suggestion.kind}`, { name: suggestion.name ?? t("import.unnamed") });
    return <div className="flex min-w-0 flex-col gap-1">
      <span className="truncate text-sm">{text}</span>
      <StatusBadge tone={suggestion.confidence === "high" ? "success" : suggestion.confidence === "medium" ? "info" : "neutral"} label={t(`import.confidence.${suggestion.confidence}`)} dot />
    </div>;
  };
  const reviewColumns: DataTableColumn[] = [
    { id: "payer", header: t("import.columns.payer"), card: "title" },
    { id: "date", header: t("import.columns.date") },
    { id: "amount", header: t("import.columns.amount"), align: "end" },
    { id: "match", header: t("import.columns.match"), showFrom: "@md" },
    { id: "actions", header: t("import.columns.actions"), srOnlyHeader: true, align: "end", card: "actions" },
  ];
  const reviewRows: DataTableRow[] = page.rows.map((row) => ({
    id: row.id, label: row.counterpartyName ?? t("import.unnamed"),
    cells: {
      payer: <div className="flex min-w-0 flex-col" data-statement-row={row.id}>
        <span className="truncate font-medium">{row.counterpartyName ?? t("import.unnamed")}</span>
        {row.reference && <span className="text-muted-foreground truncate text-xs">{row.reference}</span>}
        <span className="text-muted-foreground truncate text-xs @md:hidden">{row.suggestion.kind === "new_gift" ? t("import.matches.new_gift") : t(`import.matches.${row.suggestion.kind}`, { name: row.suggestion.name ?? t("import.unnamed") })}</span>
      </div>,
      date: <span className="text-muted-foreground tabular-nums">{format.dateTime(printableDay(dayDate(row.giftDate)), { timeZone: "UTC", dateStyle: "medium" })}</span>,
      amount: <span className="text-success font-medium tabular-nums">{formatCents(row.amountCents, row.currency, locale)}</span>,
      match: match(row),
      actions: <div className="flex justify-end gap-1">
        <Button type="button" size="sm" variant="outline" className="max-lg:min-h-11" disabled={busy} onClick={() => void review([row], "confirm")}
          aria-label={`${t("import.confirm")} ${row.counterpartyName ?? t("import.unnamed")}`}><Check aria-hidden="true" /><span className="max-sm:sr-only">{t("import.confirm")}</span></Button>
        <Button type="button" size="sm" variant="outline" className="max-lg:min-h-11" disabled={busy} onClick={() => setChanging(row)} data-statement-change=""
          aria-label={`${t("import.change")} ${row.counterpartyName ?? t("import.unnamed")}`}><UserRoundPen aria-hidden="true" /><span className="max-sm:sr-only">{t("import.change")}</span></Button>
        <Button type="button" size="sm" variant="ghost" className="max-lg:min-h-11" disabled={busy} onClick={() => void review([row], "reject")}
          aria-label={`${t("import.discard")} ${row.counterpartyName ?? t("import.unnamed")}`}><Trash2 aria-hidden="true" /><span className="max-sm:sr-only">{t("import.discard")}</span></Button>
      </div>,
    },
  }));
  const chosen = page.rows.filter((row) => selected.includes(row.id));

  return <div className="space-y-4" data-statement-import={step}>
    <h1 className="text-page-title font-semibold tracking-tight">{t("import.title")}</h1>
    <Stepper label={t("import.steps.label")} compact="never" current={step} steps={(["upload", "map", "review"] as const).map((id) => ({ id, label: t(`import.steps.${id}`) }))} />
    {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}

    {step === "upload" && <Card className="gap-4"><CardHeader><CardTitle><h2 className="text-base">{t("import.steps.upload")}</h2></CardTitle></CardHeader>
      <CardContent><form onSubmit={(event) => void inspect(event)} className="space-y-4">
        <Field className="gap-2"><FieldLabel htmlFor="statement-file">{t("import.file")}</FieldLabel>
          <Input className="min-h-11" id="statement-file" type="file" accept=".csv,text/csv" onChange={(event) => { setFile(event.currentTarget.files?.[0] ?? null); setError(""); }} /></Field>
        <div className="flex flex-wrap gap-2">
          <Button className="min-h-11" disabled={busy}>{busy ? <Spinner decorative /> : <Upload aria-hidden="true" />}{busy ? t("import.uploading") : t("import.upload")}</Button>
          {page.rows.length > 0 && <Button type="button" variant="outline" className="min-h-11" onClick={() => setStep("review")}>{t("import.steps.review")}</Button>}
        </div>
      </form></CardContent></Card>}

    {step === "map" && upload && <Card className="gap-4"><CardHeader><CardTitle><h2 className="text-base">{t("import.mapTitle")}</h2></CardTitle></CardHeader>
      <CardContent className="space-y-5">
        <div className="rounded-lg border">
          <Table className="table-fixed w-full" aria-label={t("import.mapTitle")}>
            <TableHeader><TableRow><TableHead>{t("import.column")}</TableHead><TableHead className="hidden md:table-cell">{t("import.samples")}</TableHead><TableHead className="w-[45%] sm:w-64">{t("import.field")}</TableHead></TableRow></TableHeader>
            <TableBody>{upload.headers.map((header, index) => {
              const examples = upload.samples.map((row) => row[index] ?? "").filter(Boolean).slice(0, 3);
              return <TableRow key={`${index}-${header}`}>
                <TableCell className="w-full max-w-0 whitespace-normal align-top md:w-auto md:max-w-[12rem]"><span className="block truncate font-medium" title={header}>{header}</span>
                  <span className="block truncate text-xs text-muted-foreground md:hidden">{examples.join(" · ")}</span></TableCell>
                <TableCell className="hidden max-w-[22rem] align-top text-xs text-muted-foreground md:table-cell"><span className="block truncate" title={examples.join(" · ")}>{examples.join(" · ")}</span></TableCell>
                <TableCell className="align-top">
                  <NativeSelect aria-label={t("import.fieldFor", { column: header })} value={columns[index] ?? ""} className="h-11 w-full"
                    onChange={(event) => { const value = (event.target.value || null) as StatementField | null; setColumns((current) => current.map((item, position) => position === index ? value : item === value && value ? null : item)); }}>
                    <NativeSelectOption value="">{t("import.dontImport")}</NativeSelectOption>
                    {statementFields.map((field) => <NativeSelectOption key={field} value={field}>{t(`import.fields.${field}`)}</NativeSelectOption>)}
                  </NativeSelect>
                </TableCell>
              </TableRow>;
            })}</TableBody>
          </Table>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field><FieldLabel htmlFor="statement-date-format">{t("import.dateFormat")}</FieldLabel>
            <NativeSelect id="statement-date-format" className="h-11 w-full" value={formats.dateFormat} onChange={(event) => setFormats((current) => ({ ...current, dateFormat: event.target.value as StatementMapping["dateFormat"] }))}>
              {statementDateFormats.map((value) => <NativeSelectOption key={value} value={value}>{t(`import.dateFormats.${value}`)}</NativeSelectOption>)}
            </NativeSelect></Field>
          <Field><FieldLabel htmlFor="statement-decimal">{t("import.decimalSeparator")}</FieldLabel>
            <NativeSelect id="statement-decimal" className="h-11 w-full" value={formats.decimalSeparator} onChange={(event) => setFormats((current) => ({ ...current, decimalSeparator: event.target.value as StatementMapping["decimalSeparator"] }))}>
              {statementDecimalSeparators.map((value) => <NativeSelectOption key={value} value={value}>{t(`import.decimals.${value === "." ? "dot" : value === "," ? "comma" : "auto"}`)}</NativeSelectOption>)}
            </NativeSelect></Field>
        </div>
        {!mapping && <Alert><AlertDescription>{t("import.mapProblem")}</AlertDescription></Alert>}
        <div className="flex flex-wrap gap-2">
          <Button className="min-h-11" disabled={busy || !mapping} onClick={() => void importRows()}>{busy ? <Spinner decorative /> : <FileUp aria-hidden="true" />}{busy ? t("import.importing") : t("import.importRows")}</Button>
          <Button type="button" variant="outline" className="min-h-11" disabled={busy} onClick={restart}>{t("import.back")}</Button>
        </div>
      </CardContent></Card>}

    {step === "review" && <Card className="gap-4"><CardHeader><CardTitle><h2 className="text-base">{t("import.reviewTitle")}</h2></CardTitle></CardHeader>
      <CardContent className="space-y-4">
        {result && <Alert role="status" data-statement-result=""><AlertDescription>{t("import.result", result)}</AlertDescription></Alert>}
        {notice && <p role="status" className="text-sm text-muted-foreground" data-statement-notice="">{notice}</p>}
        <DataTable label={t("import.reviewLabel")} columns={reviewColumns} rows={reviewRows}
          selection={wide ? { selected, onChange: setSelected } : undefined}
          bulk={!wide ? undefined : { label: t("import.selected", { count: chosen.length }), actions: <>
            <Button type="button" size="sm" className="max-lg:min-h-11" disabled={busy} onClick={() => void review(chosen, "confirm")}><Check aria-hidden="true" />{t("import.confirmSelected")}</Button>
            <Button type="button" size="sm" variant="outline" className="max-lg:min-h-11" disabled={busy} onClick={() => void review(chosen, "reject")}><Trash2 aria-hidden="true" />{t("import.discardSelected")}</Button>
          </> }}
          empty={<EmptyState icon={Check} title={t("import.nothing")} size="compact" />} />
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" className="min-h-11" onClick={restart}><Upload aria-hidden="true" />{t("import.newUpload")}</Button>
        </div>
      </CardContent></Card>}
    {changing && <StatementMatchDialog key={changing.id} tenantId={tenantId} open onOpenChange={(value) => { if (!value) setChanging(null); }}
      payment={{ label: changing.counterpartyName ?? t("import.unnamed"), amountCents: changing.amountCents, currency: changing.currency, giftDate: changing.giftDate }}
      initial={changing.suggestion.kind !== "new_gift" && changing.suggestion.contactId ? { id: changing.suggestion.contactId, label: changing.suggestion.name ?? t("import.unnamed") } : null}
      onConfirm={(choice) => confirmChosen(changing, choice)} />}
  </div>;
}
