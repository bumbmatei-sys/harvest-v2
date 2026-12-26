/** Harvest-owned: "Record permission" (missing screens `consent`). Writes one yes to the consent ledger with the kinds and notice wording the server has today. No kit code; the phone drawer and shared fields. */
"use client";
import { useMinistryTimeZone, useMinistryToday } from "@/components/crm/ministry-time-zone";
import { zonedStartOfDay } from "@/lib/time-zone";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { Slot } from "@radix-ui/react-slot";
import { builderFields, builderMainButton } from "@/components/builder/builder-phone";
import { DatePicker } from "@/components/date-field";
import { PhoneSheet, PhoneSheetContent } from "@/components/phone-nav/phone-sheet";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { useRequest } from "@/hooks/use-request";
import { blockingRefusal, type Refusal } from "@/lib/consent-refusal";
import { purposeGrantChannels, type ConsentChannel, type ConsentPurpose } from "@/lib/consent-purposes";
import { cn } from "@/lib/utils";

export type { Refusal };
const kinds = ["newsletter", "messaging", "form_follow_up", "outreach_follow_up", "marketing"] as const satisfies readonly ConsentPurpose[];
const channels = ["email", "sms", "social"] as const;
const ways = ["inPerson", "phone", "form", "email", "other"] as const;

export function RecordPermission({ tenantId, contactId, personName, purpose, channel, trigger, refused = [] }: { tenantId: string; contactId: string; personName: string; purpose: ConsentPurpose; channel: ConsentChannel; trigger: React.ReactNode; refused?: Refusal[] }) {
  const t = useTranslations("Privacy.consent"), common = useTranslations("ComponentsAppShell");
  const [open, setOpen] = useState(false);
  return <>
    <Slot onClick={() => setOpen(true)}>{trigger}</Slot>
    <PhoneSheet open={open} onOpenChange={setOpen}>
      {open && <PhoneSheetContent fit title={t("title")} closeLabel={common("phoneBack")} className="max-h-[94dvh] overflow-y-auto" data-record-permission="">
        <PermissionForm tenantId={tenantId} contactId={contactId} personName={personName} purpose={purpose} channel={channel} refused={refused} onDone={() => setOpen(false)} />
      </PhoneSheetContent>}
    </PhoneSheet>
  </>;
}

function PermissionForm({ tenantId, contactId, personName, purpose, channel, refused, onDone }: { tenantId: string; contactId: string; personName: string; purpose: ConsentPurpose; channel: ConsentChannel; refused: Refusal[]; onDone: () => void }) {
  const t = useTranslations("Privacy.consent"), request = useRequest(), router = useRouter(), format = useFormatter();
  const [opened] = useState(() => Date.now());
  const today = useMinistryToday(), zone = useMinistryTimeZone();
  // A day other than today is recorded at its noon on the ministry's clock.
  const noon = (day: string) => zonedStartOfDay(Number(day.slice(0, 4)), Number(day.slice(5, 7)), Number(day.slice(8, 10)), zone).getTime() + 12 * 3_600_000;
  const [kind, setKind] = useState<ConsentPurpose>(purpose), [by, setBy] = useState<ConsentChannel>(channel), [how, setHow] = useState<typeof ways[number]>("inPerson");
  const [date, setDate] = useState(today), [note, setNote] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState("");
  // Some kinds only count on one channel (the newsletter is by email).
  const allowed: readonly ConsentChannel[] = purposeGrantChannels[kind] ?? channels;
  const sent = allowed.includes(by) ? by : allowed[0]!;
  // Not saved while a standing "no" would make it change nothing.
  const when = date === today ? opened : noon(date);
  const no = blockingRefusal(refused, kind, sent, when);
  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (no) return;
    setBusy(true); setError("");
    const way = t(`ways.${how}`);
    const result = await request(`/api/workspaces/${tenantId}/contacts/${contactId}/consents`, { method: "POST", body: {
      channel: sent, status: "granted", purpose: kind, noticeVersion: "notice-v1", source: way, evidence: note.trim() || way,
      // Today is "now"; an earlier day is kept at its middle.
      ...(date === today ? {} : { occurredAt: new Date(noon(date)).toISOString() }),
    } });
    setBusy(false);
    if (!result.ok) { setError(result.error); return; }
    router.refresh(); onDone();
  }
  return <form className={cn("flex flex-col gap-4", builderFields)} onSubmit={(event) => void save(event)}>
    {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
    <fieldset><legend className="mb-2 text-sm font-medium">{t("saidYes", { name: personName.split(" ")[0]! })}</legend>
      <div className="flex flex-wrap gap-2">{kinds.map((value) => <label key={value} className={cn("relative flex min-h-11 cursor-pointer items-center rounded-full border border-transparent bg-[var(--hv-field)] px-4 text-sm has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50",
        kind === value && "border-primary bg-selected font-medium")}>
        <input type="radio" name="kind" value={value} checked={kind === value} onChange={() => setKind(value)} className="sr-only" />{t(`kinds.${value}`)}</label>)}</div></fieldset>
    {allowed.length > 1 && <div className="flex flex-col gap-2 [&>div]:w-full"><Label htmlFor="permission-by">{t("by")}</Label>
      <NativeSelect id="permission-by" value={sent} onChange={(event) => setBy(event.target.value as ConsentChannel)}>{allowed.map((value) => <NativeSelectOption key={value} value={value}>{t(`channels.${value}`)}</NativeSelectOption>)}</NativeSelect></div>}
    <div className="flex flex-col gap-2 [&>div]:w-full"><Label htmlFor="permission-how">{t("how")}</Label>
      <NativeSelect id="permission-how" value={how} onChange={(event) => setHow(event.target.value as typeof how)}>{ways.map((value) => <NativeSelectOption key={value} value={value}>{t(`ways.${value}`)}</NativeSelectOption>)}</NativeSelect></div>
    <div className="flex flex-col gap-2"><Label htmlFor="permission-when">{t("when")}</Label><DatePicker id="permission-when" required value={date} max={today} onChange={setDate} className="h-12 rounded-[14px] border-0 bg-[var(--hv-field)]! shadow-none" /></div>
    <div className="flex flex-col gap-2"><Label htmlFor="permission-note">{t("said")} <span className="font-normal text-muted-foreground">{t("optional")}</span></Label>
      <Textarea id="permission-note" rows={2} maxLength={2000} placeholder={t("addNote")} value={note} onChange={(event) => setNote(event.target.value)} className="resize-none" /></div>
    {no && <Alert role="alert"><AlertDescription>{t("saidNo", { date: format.dateTime(new Date(no.at), { month: "long", day: "numeric", year: "numeric" }) })}</AlertDescription></Alert>}
    <Button type="submit" className={cn(builderMainButton, "bg-[var(--hv-blue)] text-[var(--hv-tile-fg)] hover:bg-[var(--hv-blue)] hover:opacity-90")} disabled={busy || !date || Boolean(no)}>{t("save")}</Button>
  </form>;
}
