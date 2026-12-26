"use client";
import { useFormatter, useTranslations } from "next-intl";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Archive, Building2, ChevronRight, MoreHorizontal, Pencil, RotateCcw, UserRound, X } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { AppTile } from "@/components/phone-nav/app-dock";
import { StageDot } from "./stage-badge";
import { initials } from "../format";
import { cn } from "@/lib/utils";
import { AMOUNT, type StageColor, type StageKind } from "@/lib/crm-deals";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { InlineField } from "../inline-field";
import { useRecord } from "../record-context";
import { RecordPicker } from "../record-picker";
import { useOrganizationsOn } from "@/components/crm/people-features";

function Row({ label, htmlFor, children }: { label: string; htmlFor?: string; children: React.ReactNode }) {
  return <div data-record-row="" className="grid grid-cols-[minmax(0,6.5rem)_minmax(0,1fr)] items-center gap-x-3 sm:grid-cols-[minmax(0,7.5rem)_minmax(0,1fr)]">
    <Label htmlFor={htmlFor} className="flex min-h-8 items-center text-xs font-normal text-muted-foreground"><span className="truncate">{label}</span></Label><div className="min-w-0">{children}</div>
  </div>;
}
/** A picker that reads as the row's value: no box, the value at the right with a small chevron, its mark (a dot, initials) before it. */
const plainSelect = "max-w-full [field-sizing:content] border-0 bg-transparent pr-9 text-right text-sm shadow-none [text-align-last:right] dark:bg-transparent";
function Picked({ mark, children }: { mark?: React.ReactNode; children: React.ReactNode }) {
  return <div className="flex min-w-0 items-center justify-end gap-1 *:data-[slot=native-select-wrapper]:-mr-3 *:data-[slot=native-select-wrapper]:min-w-0">{mark}{children}</div>;
}
function Problem({ busy, error }: { busy: boolean; error: string }) {
  const t = useTranslations("Deals");
  return <>{busy && <p role="status" className="px-2 text-xs text-muted-foreground">{t("saving")}</p>}{error && <p role="alert" className="px-2 text-xs text-destructive">{error}</p>}</>;
}

/** Stage: a select that moves the deal through the move API; closing asks for an optional reason. */
export function DealStageControl({ stageId, stages }: { stageId: string; stages: { id: string; name: string; kind: StageKind; color: StageColor; archived: boolean }[] }) {
  const t = useTranslations("Deals");
  const { sendTo, writable } = useRecord();
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [closing, setClosing] = useState<{ stageId: string; reason: string } | null>(null);
  const current = stages.find((stage) => stage.id === stageId);
  async function move(target: string, reason: string | null) {
    setBusy(true); setError("");
    const failure = await sendTo("/move", { stageId: target, ...(reason ? { closedReason: reason } : {}) }, "POST");
    setBusy(false);
    // The dialog closes only once the move worked, so a failed move keeps the typed reason.
    if (failure) setError(failure); else setClosing(null);
  }
  function choose(target: string) {
    const stage = stages.find((item) => item.id === target);
    if (!stage || target === stageId) return;
    setError("");
    if (stage.kind !== "open") setClosing({ stageId: target, reason: "" }); else void move(target, null);
  }
  return <Row label={t("stage")} htmlFor={writable ? "deal-stage-select" : undefined}>
    <Picked mark={current && <StageDot color={current.color} />}>{writable ? <NativeSelect id="deal-stage-select" size="sm" value={stageId} disabled={busy} onChange={(event) => choose(event.target.value)} className={plainSelect}>
      {stages.map((stage) => <NativeSelectOption key={stage.id} value={stage.id} disabled={stage.archived}>{stage.archived ? t("archivedStage", { stage: stage.name }) : stage.name}</NativeSelectOption>)}
    </NativeSelect> : <p className="min-h-8 py-1.5 pl-1 text-sm">{current?.name}</p>}</Picked>
    <Problem busy={busy} error={closing ? "" : error} />
    <Dialog open={!!closing} onOpenChange={(open) => { if (!open && !busy) { setClosing(null); setError(""); } }}>
      <DialogContent className="rounded-xl sm:max-w-[440px]">
        <DialogHeader><DialogTitle>{closing ? t("closeDealTitle", { stage: stages.find((stage) => stage.id === closing.stageId)?.name ?? "" }) : ""}</DialogTitle><DialogDescription>{t("closeDealDescription")}</DialogDescription></DialogHeader>
        <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); if (closing && !busy) void move(closing.stageId, closing.reason.trim() || null); }}>
          <Field className="gap-2"><FieldLabel htmlFor="deal-close-reason">{t("closedReason")} <span className="text-xs text-muted-foreground">{t("optional")}</span></FieldLabel>
            <Textarea id="deal-close-reason" maxLength={500} value={closing?.reason ?? ""} onChange={(event) => setClosing((value) => (value ? { ...value, reason: event.target.value } : value))} className="min-h-20" autoFocus /></Field>
          <Problem busy={busy} error={error} />
          <DialogFooter><Button type="button" variant="ghost" disabled={busy} onClick={() => { setClosing(null); setError(""); }}>{t("cancel")}</Button><Button disabled={busy}>{t("moveDeal")}</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  </Row>;
}

export function DealAmountField({ value }: { value: string }) {
  const t = useTranslations("Deals");
  const format = useFormatter();
  return <InlineField field="amount" label={t("amountUsd")} value={value} maxLength={15} placeholder={t("amountPlaceholder")}
    display={(text) => format.number(Number(text), { style: "currency", currency: "USD" })} validate={(text) => (text === "" || AMOUNT.test(text) ? null : t("enterAnAmount"))} emptyLabel={t("noAmount")} />;
}
export function DealCloseDateField({ value }: { value: string }) {
  const t = useTranslations("Deals");
  const format = useFormatter();
  return <InlineField field="expectedCloseDate" type="date" label={t("expectedClose")} value={value} maxLength={10}
    display={(text) => format.dateTime(new Date(`${text}T12:00:00Z`), { dateStyle: "medium", timeZone: "UTC" })} emptyLabel={t("noDate")} />;
}
export function DealReasonField({ value }: { value: string }) {
  const t = useTranslations("Deals");
  return <InlineField field="closedReason" label={t("closedReason")} value={value} maxLength={500} multiline emptyLabel={t("noReason")} />;
}

export function DealOwnerControl({ ownerUserId, ownerName, members }: { ownerUserId: string | null; ownerName: string | null; members: { id: string; name: string }[] }) {
  const t = useTranslations("Deals");
  const { save, writable } = useRecord();
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function change(value: string) { setBusy(true); setError(""); const failure = await save({ ownerUserId: value }); setBusy(false); if (failure) setError(failure); }
  return <Row label={t("owner")} htmlFor={writable ? "deal-owner-select" : undefined}>
    <Picked mark={ownerUserId && ownerName && <Avatar className="size-6" aria-hidden="true"><AvatarFallback className="text-xs text-muted-foreground">{initials(ownerName)}</AvatarFallback></Avatar>}>{writable ? <NativeSelect id="deal-owner-select" size="sm" value={ownerUserId ?? ""} disabled={busy} onChange={(event) => void change(event.target.value)} className={plainSelect}>
      <NativeSelectOption value="">{t("noOwner")}</NativeSelectOption>
      {members.map((member) => <NativeSelectOption key={member.id} value={member.id}>{member.name}</NativeSelectOption>)}
      {ownerUserId && !members.some((member) => member.id === ownerUserId) && <NativeSelectOption value={ownerUserId}>{t("formerMember")}</NativeSelectOption>}
    </NativeSelect> : <p className="min-h-8 py-1.5 pl-1 text-sm">{ownerName ?? (ownerUserId ? t("formerMember") : t("noOwner"))}</p>}</Picked>
    <Problem busy={busy} error={error} />
  </Row>;
}

/** Company or person link: pick from this workspace (server-searched) or clear it. */
export function DealRelationControl({ kind, tenantId, value, name, otherLinked }: { kind: "company" | "person"; tenantId: string; value: string | null; name: string | null; otherLinked: boolean }) {
  const t = useTranslations("Deals");
  const record = useRecord(), { save } = record, organizations = useOrganizationsOn();
  // With Organizations off the organization is read-only, and the row is left out when there is none.
  const writable = record.writable && (kind !== "company" || organizations);
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [changing, setChanging] = useState(false);
  const field = kind === "company" ? "companyId" : "contactId";
  async function set(next: string) { setBusy(true); setError(""); const failure = await save({ [field]: next }); setBusy(false); if (failure) setError(failure); return failure; }
  const href = value && name ? `/workspaces/${tenantId}/crm/${kind === "company" ? "companies" : "people"}/${value}` : undefined;
  const label = kind === "company" ? t("company") : t("person");
  if (kind === "company" && !organizations && !value) return null;
  const Icon = kind === "company" ? Building2 : UserRound;
  const picture = kind === "person" && name ? <Avatar className="size-10" aria-hidden="true"><AvatarFallback className="text-xs text-muted-foreground">{initials(name)}</AvatarFallback></Avatar>
    : <AppTile app={{ icon: Icon, tone: kind === "company" ? "teal" : "blue" }} className="size-10 rounded-[12px]" />;
  const text = <span className="min-w-0 flex-1"><span className={cn("block truncate text-sm", href ? "font-medium" : "text-muted-foreground")}>{href ? name : value ? t("unavailableRecord") : kind === "company" ? t("noCompany") : t("noPerson")}</span>
    <span className="block truncate text-xs text-muted-foreground">{label}</span></span>;
  const picker = { endpoint: `/api/workspaces/${tenantId}/${kind === "company" ? "companies" : "contacts"}`, toItem: (row: Record<string, unknown>) => ({ id: String(row.id), label: String(row.name) }), exclude: value ? [value] : [],
    title: kind === "company" ? t("chooseCompany") : t("choosePerson"), placeholder: kind === "company" ? t("searchCompanies") : t("searchPeople"), emptyLabel: t("noRecordsFound") };
  return <div data-record-row="" data-relation={kind} className="grid">
    <div className="flex min-w-0 items-center gap-1 py-1.5">
      {href ? <Link href={href} className="flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring">{picture}{text}<ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" /></Link>
        : <div className="flex min-h-11 min-w-0 flex-1 items-center gap-3">{picture}{text}</div>}
      {writable && !value && <RecordPicker {...picker} align="end" trigger={<Button type="button" variant="ghost" size="sm" disabled={busy} className="min-h-11" aria-label={picker.title}>{t("choose")}</Button>} onSelect={(item) => set(item.id)} />}
      {writable && value && <DropdownMenu><DropdownMenuTrigger asChild><Button type="button" variant="ghost" size="icon" disabled={busy} className="size-11 shrink-0" aria-label={kind === "company" ? t("companyActions") : t("personActions")}><MoreHorizontal aria-hidden="true" /></Button></DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem className="min-h-11" onSelect={() => setChanging(true)}><Pencil aria-hidden="true" />{kind === "company" ? t("changeCompany") : t("changePerson")}</DropdownMenuItem>
          {otherLinked && <DropdownMenuItem variant="destructive" className="min-h-11" onSelect={() => void set("")}><X aria-hidden="true" />{kind === "company" ? t("clearCompany") : t("clearPerson")}</DropdownMenuItem>}
        </DropdownMenuContent></DropdownMenu>}
    </div>
    <Problem busy={busy} error={error} />
    <Dialog open={changing} onOpenChange={setChanging}>
      <DialogContent className="rounded-xl sm:max-w-[440px]" aria-describedby={undefined}>
        <DialogHeader><DialogTitle>{picker.title}</DialogTitle></DialogHeader>
        {changing && <RecordPicker {...picker} inline onDone={() => setChanging(false)} onSelect={(item) => set(item.id)} />}
      </DialogContent>
    </Dialog>
  </div>;
}

/** The passed-date notice's one action: opens the date field below. */
export function ChangeDateButton({ label }: { label: string }) {
  return <Button type="button" variant="outline" size="sm" className="min-h-11 shrink-0 px-2 text-[13px] lg:min-h-9" onClick={() => {
    const field = document.querySelector<HTMLButtonElement>('[data-record-field="expectedCloseDate"] button');
    field?.scrollIntoView({ block: "center" }); field?.click();
  }}>{label}</Button>;
}

/** Archive hides the deal from boards and lists; it can be restored from its page. */
export function DealArchiveControl({ archived, board }: { archived: boolean; board: string }) {
  const t = useTranslations("Deals");
  const router = useRouter();
  const { sendTo, writable } = useRecord();
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState("");
  if (!writable) return null;
  async function toggle(next: boolean) {
    setBusy(true); setError("");
    const failure = await sendTo("", { archived: next });
    setBusy(false);
    if (failure) { setError(failure); return; }
    setOpen(false);
    if (next) router.push(board);
  }
  if (archived) return <div className="space-y-1"><Button variant="outline" size="sm" disabled={busy} onClick={() => void toggle(false)}><RotateCcw aria-hidden="true" />{t("restoreDeal")}</Button>{error && <p role="alert" className="text-xs text-destructive">{error}</p>}</div>;
  return <>
    <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => { setError(""); setOpen(true); }}><Archive aria-hidden="true" />{t("archiveDeal")}</Button>
    <AlertDialog open={open} onOpenChange={(value) => { if (!busy) setOpen(value); }}>
      <AlertDialogContent className="rounded-xl bg-card"><AlertDialogHeader><AlertDialogTitle>{t("archiveDealTitle")}</AlertDialogTitle><AlertDialogDescription>{t("archiveDealHelp")}</AlertDialogDescription></AlertDialogHeader>
        {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
        <AlertDialogFooter><AlertDialogCancel disabled={busy}>{t("cancel")}</AlertDialogCancel><AlertDialogAction disabled={busy} onClick={(event) => { event.preventDefault(); void toggle(true); }}>{t("archiveDeal")}</AlertDialogAction></AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </>;
}
