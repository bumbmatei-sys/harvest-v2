"use client";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { useCrmRequest } from "@/components/crm/request";
import { useMoment } from "@/components/reader-zone";
import { BuilderChoices, builderFields, builderMainButton } from "@/components/builder/builder-phone";
import { PhoneSheet, PhoneSheetContent } from "@/components/phone-nav/phone-sheet";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { memberInitials } from "@/lib/community-members";
import { moderationLimits, muteDays, type ReportReason } from "@/lib/moderation";
import { cn } from "@/lib/utils";

export type DmReport = { id: string; reason: ReportReason; note: string | null; createdAt: string; needsEscalation: boolean; reporterName: string | null };
type Evidence = { reporterName: string; subjectId: string | null; reportedMessageId: string; messages: { id: string; name: string; at: string; body: string }[] };
type Choice = "warn" | "mute" | "ban";

/** A reported private message. Only what the evidence function returns is shown, and opening it is logged by the database. */
export function DmReportSheet({ slug, report, onClose, onDone }: { slug: string; report: DmReport | null; onClose: () => void; onDone: () => void }) {
  return <PhoneSheet open={report !== null} onOpenChange={(open) => { if (!open) onClose(); }}>
    {report && <Content key={report.id} slug={slug} report={report} onDone={onDone} />}
  </PhoneSheet>;
}

function Content({ slug, report, onDone }: { slug: string; report: DmReport; onDone: () => void }) {
  const t = useTranslations("Moderation"), request = useCrmRequest(), moment = useMoment();
  const [evidence, setEvidence] = useState<Evidence | null>(null), [choice, setChoice] = useState<Choice>("warn"), [days, setDays] = useState<number>(7), [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [confirmBan, setConfirmBan] = useState(false);
  const base = `/api/communities/${slug}/chat/dms/reports/${report.id}`;
  useEffect(() => {
    let live = true;
    void request<Evidence>(`${base}/evidence`, { method: "POST", body: {} }).then((result) => { if (!live) return; if (result.ok) setEvidence(result.data); else setError(result.error); });
    return () => { live = false; };
  }, [base, request]);
  const subject = evidence?.messages.find((item) => item.id === evidence.reportedMessageId)?.name.trim() || t("unnamed");
  const reporter = evidence?.reporterName.trim() || report.reporterName?.trim() || t("unnamed");
  async function decide(body: unknown) {
    setBusy(true); setError("");
    const result = await request(`${base}/decide`, { method: "POST", body });
    setBusy(false);
    if (!result.ok) { setError(result.error); return; }
    onDone();
  }
  const act = () => {
    if (choice === "ban") { setConfirmBan(true); return; }
    void decide({ decision: "action", moderation: choice === "warn" ? { action: "warn", reason: message.trim() } : { action: "mute", days } });
  };
  const options: { value: Choice; label: string }[] = [{ value: "warn", label: t("dm.warn", { name: subject }) },
    { value: "mute", label: t("dm.mute") }, { value: "ban", label: t("dm.ban") }];
  return <PhoneSheetContent data-discard-guard="" fit title={t("dm.title")} closeLabel={t("dm.close")} className="overflow-y-auto" data-dm-report="">
    <div className={cn("flex flex-col gap-4", builderFields)}>
      {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
      {!evidence ? !error && <div className="grid min-h-32 place-items-center"><Spinner aria-label={t("dm.loading")} /></div> : <>
        <ul className="grid gap-2" aria-label={t("dm.messages")}>{evidence.messages.map((item) => { const reported = item.id === evidence.reportedMessageId;
          return <li key={item.id} data-reported={reported || undefined} className={cn("grid gap-1 rounded-[14px] px-3 py-2", reported ? "bg-[var(--hv-field)]" : "text-muted-foreground")}>
            <p className="flex items-baseline justify-between gap-3 text-xs text-muted-foreground"><span className="min-w-0 truncate font-semibold">{item.name.trim() || t("unnamed")}</span>
              <span className="shrink-0">{moment(item.at, { dateStyle: "medium", timeStyle: "short" })}</span></p>
            <p className="text-sm break-words whitespace-pre-line">{item.body}</p></li>; })}</ul>
        <div className="flex items-center gap-3"><Avatar><AvatarFallback aria-hidden="true">{memberInitials(reporter)}</AvatarFallback></Avatar>
          <div className="min-w-0"><p className="truncate text-sm font-medium">{reporter}</p><p className="text-xs text-muted-foreground">{t("dm.reportedIt", { reason: report.reason })}</p></div></div>
        {report.note && <p className="text-sm break-words">{report.note}</p>}
        {evidence.subjectId !== null && <>
          <div className="grid gap-2"><p className="text-sm font-medium" aria-hidden="true">{t("dm.choose")}</p>
            <BuilderChoices id="dm-action" label={t("dm.choose")} value={choice} onChange={setChoice} options={options} disabled={busy} /></div>
          {choice === "mute" && <ToggleGroup type="single" variant="outline" value={String(days)} onValueChange={(next) => { if (next) setDays(Number(next)); }} aria-label={t("dm.muteFor")} className="w-full">
            {muteDays.map((value) => <ToggleGroupItem key={value} value={String(value)} className="min-h-11 flex-1">{t("dm.days", { count: value })}</ToggleGroupItem>)}</ToggleGroup>}
          {choice === "warn" && <Field><FieldLabel htmlFor="dm-warning">{t("dm.messageTo", { name: subject })}</FieldLabel>
            <Textarea id="dm-warning" rows={2} value={message} maxLength={moderationLimits.warning} onChange={(event) => setMessage(event.target.value)} /></Field>}
          <Button type="button" data-round="" className={builderMainButton} disabled={busy || (choice === "warn" && !message.trim())} onClick={act}>
            {choice === "warn" ? t("warnSend") : choice === "ban" ? t("dm.ban") : t("mute", { days })}</Button>
        </>}
        <Button type="button" variant="outline" data-round="" className={builderMainButton} disabled={busy} onClick={() => void decide({ decision: "keep" })}>{t("dm.keep")}</Button>
      </>}
    </div>
    <AlertDialog open={confirmBan} onOpenChange={setConfirmBan}>
      <AlertDialogContent>
        <AlertDialogHeader><AlertDialogTitle>{t("banTitle", { name: subject })}</AlertDialogTitle></AlertDialogHeader>
        <p className="text-sm text-muted-foreground">{t("banConsequence")}</p>
        <AlertDialogFooter><AlertDialogCancel className="min-h-11">{t("cancel")}</AlertDialogCancel>
          <AlertDialogAction variant="destructive" className="min-h-11" onClick={() => void decide({ decision: "action", moderation: { action: "ban" } })}>{t("ban")}</AlertDialogAction></AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </PhoneSheetContent>;
}
