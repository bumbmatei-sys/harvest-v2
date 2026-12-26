"use client";
import { heldFetch } from "@/lib/session-held";
import { requestError } from "@/i18n/errors";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import type { ConsentLabel } from "@/lib/consent-labels";
import type { ConsentStatus } from "@/lib/consent-controls";
import { DatePicker } from "@/components/date-field";
import { QuickField, QuickSheet } from "@/components/quick-create/quick-form";
import { consentNoticeVersions, consentPurposes } from "@/lib/contact-input";
import { Slot } from "@radix-ui/react-slot";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Alert, AlertDescription } from "@/components/ui/alert";
/**
 * Records one consent event. CRM-07's per-purpose rows open it with `preset` (purpose, status and
 * a sensible channel) and their own trigger; the person can still change every field except status, which is limited to `statuses` (what the role may record).
 */
export function ConsentForm({ tenantId, contactId, preset, trigger, statuses }: { tenantId: string; contactId: string; statuses: ConsentStatus[];
  preset?: { purpose: string; status: "granted" | "withdrawn"; channel: "email" | "sms" | "social" }; trigger?: React.ReactNode }) {
  const t = useTranslations("ComponentsConsentForm");
  const labels = useTranslations("ConsentLabels");
  const router = useRouter();
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [date, setDate] = useState(""), [time, setTime] = useState("");
  const [maximum, setMaximum] = useState(new Date(0));
  async function submit(form: FormData) {
    setBusy(true); setError("");
    const data = Object.fromEntries(form);
    try {
      if (!date || !time) { setError(t("chooseTheConsentDateAndTime")); return; }
      data.occurredAt = `${date}T${time}:00Z`;
      if (Date.parse(data.occurredAt) > Date.now() + 5 * 60_000) { setError(t("consentTimeCannotBeMoreThanFiveMinutes")); return; }
      const { response, leave } = await heldFetch(`/api/workspaces/${tenantId}/contacts/${contactId}/consents`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
      if (leave) { router.replace("/sign-in"); return; }
      if (!response.ok) { setError(requestError((await response.json()).error) ?? t("couldNotRecordConsentTryAgain")); return; }
      setOpen(false); router.refresh();
    } catch { setError(t("couldNotConnectPleaseTryAgain")); }
    finally { setBusy(false); }
  }
  const start = () => {
    setError("");
    const now = new Date(), utc = now.toISOString();
    setDate(utc.slice(0, 10)); setTime(utc.slice(11, 16)); setMaximum(new Date(now.getTime() + 5 * 60_000)); setOpen(true);
  };
  const pick = "w-full";
  return <>
    {trigger ? <Slot onClick={start}>{trigger}</Slot> : <Button type="button" variant="outline" size="sm" onClick={start}><Plus aria-hidden="true" />{t("recordConsent")}</Button>}
    {open && <QuickSheet formId="consent" title={t("recordConsent")} submitLabel={t("saveConsentRecord")} busyLabel={t("saving")} busy={busy} error={error} onClose={() => setOpen(false)} onSubmit={(form) => void submit(form)}>
      <div className="grid grid-cols-2 gap-[10px]">
        <QuickField id="consent-channel" label={t("channel")}><Select name="channel" defaultValue={preset?.channel ?? "email"}><SelectTrigger id="consent-channel" className={pick}><SelectValue /></SelectTrigger><SelectContent><SelectItem value="email">{t("email")}</SelectItem><SelectItem value="sms">{t("sMS")}</SelectItem><SelectItem value="social">{t("social")}</SelectItem></SelectContent></Select></QuickField>
        <QuickField id="consent-status" label={t("status")}><Select name="status" defaultValue={preset && statuses.includes(preset.status) ? preset.status : statuses.includes("unknown") ? "unknown" : statuses[0]}><SelectTrigger id="consent-status" className={pick}><SelectValue /></SelectTrigger><SelectContent>{statuses.map((status) => <SelectItem key={status} value={status}>{t(status)}</SelectItem>)}</SelectContent></Select></QuickField>
        <QuickField id="consent-purpose" label={t("purpose")}><Select name="purpose" defaultValue={preset?.purpose ?? "marketing"}><SelectTrigger id="consent-purpose" className={pick}><SelectValue /></SelectTrigger><SelectContent>{consentPurposes.map((purpose) => <SelectItem key={purpose} value={purpose}>{labels(purpose as ConsentLabel)}</SelectItem>)}</SelectContent></Select></QuickField>
        <QuickField id="consent-version" label={t("wordingVersion")}><Select name="noticeVersion" defaultValue="notice-v1"><SelectTrigger id="consent-version" className={pick}><SelectValue /></SelectTrigger><SelectContent>{consentNoticeVersions.map((version) => <SelectItem key={version} value={version}>{labels(version as ConsentLabel)}</SelectItem>)}</SelectContent></Select></QuickField>
        <QuickField id="consent-date" label={t("consentDateUTC")}><DatePicker id="consent-date" required value={date} max={maximum.toISOString().slice(0, 10)} onChange={setDate} /></QuickField>
        <QuickField id="consent-time" label={t("timeUTC")}><Input id="consent-time" type="time" required step="60" value={time} max={date === maximum.toISOString().slice(0, 10) ? maximum.toISOString().slice(11, 16) : "23:59"} onChange={(event) => setTime(event.target.value)} /></QuickField>
      </div>
      <p className="text-xs text-muted-foreground">{t("whenThePersonMadeThisChoiceRecordingTime")}</p>
      <Alert><AlertDescription>{t("useAnEvidenceReferenceWherePossibleAvoidNames")}</AlertDescription></Alert>
      <QuickField id="consent-source" label={t("source")}><Input id="consent-source" name="source" required maxLength={200} placeholder={t("whereThePersonSharedTheirChoice")} /></QuickField>
      <QuickField id="consent-evidence" label={t("evidence")}><Textarea id="consent-evidence" name="evidence" required maxLength={2000} placeholder={t("referenceOrDetailsSupportingThisRecord")} /></QuickField>
    </QuickSheet>}
  </>;
}
