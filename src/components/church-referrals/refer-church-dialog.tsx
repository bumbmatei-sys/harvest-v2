/** Derived from Shadcn UI Kit item dashboard-modal3 (premium), registry retrieved 2026-12-10, approved 2026-12-05 (public catalog screens; reuse approved 10 Dec 2026 for the HC-18 referral screens). The consent step reuses ConsentWordingPanel (dashboard-modal24). Local changes: docs/ui-sources.md. */
"use client";

import * as React from "react";
import { useTranslations } from "next-intl";
import { Check } from "lucide-react";

import { useRequest } from "@/hooks/use-request";
import {
  consentFields, fillWording, referralPayload,
  type ContactKind, type ReferralDestination, type ReferralInvite, type ReferralStatus,
} from "@/lib/church-referral-ui";
import { phoneFormDialog } from "@/lib/phone-form";
import { cn } from "@/lib/utils";
import { CopyButton } from "@/components/copy-button";
import { ConsentWordingPanel } from "@/components/newsletter/consent-wording-panel";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useMinistryToday } from "@/components/crm/ministry-time-zone";
import { searchIncludes } from "@/lib/search-fold";

import { firstCharacter } from "@/lib/initials";

type Step = "church" | "details" | "consent" | "done";
type Destinations = { items: ReferralDestination[] } | "unavailable" | "error" | null;
type Sent = { referral: ReferralStatus; subjectAccess?: { id: string; token: string } };

/**
 * Refer to another church (HC-18): pick a linked church that has a liaison, enter what the person chose to share, then record their consent given in
 * person (the server's versioned wording, their age confirmation and the date; the staff member is the signed-in sender). The invitation token stays in
 * memory, never in the address. Every check (eligibility, link, liaison, limits, wording version, field set) is the server's.
 */
export function ReferChurchDialog({ tenantId, open, onOpenChange, onSent }: {
  tenantId: string; open: boolean; onOpenChange: (open: boolean) => void; onSent?: (sent: ReferralStatus) => void;
}) {
  const t = useTranslations("ChurchReferrals.refer"), request = useRequest();
  const today = useMinistryToday();
  const [step, setStep] = React.useState<Step>("church");
  const [destinations, setDestinations] = React.useState<Destinations>(null);
  const [selected, setSelected] = React.useState<ReferralDestination | null>(null);
  const [invite, setInvite] = React.useState<ReferralInvite | null>(null);
  const [form, setForm] = React.useState({ firstName: "", kind: "email" as ContactKind, contact: "", note: "" });
  const [agreed, setAgreed] = React.useState(false), [adult, setAdult] = React.useState(false), [date, setDate] = React.useState(today);
  const [busy, setBusy] = React.useState(false), [error, setError] = React.useState<string | null>(null);
  const [sent, setSent] = React.useState<Sent | null>(null);

  React.useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch(`/api/workspaces/${tenantId}/church-referrals?view=destinations`, { cache: "no-store", signal: controller.signal });
        const next: Destinations = response.status === 404 ? "unavailable" : response.ok ? await response.json() as { items: ReferralDestination[] } : "error";
        if (!controller.signal.aborted) setDestinations(next);
      } catch { if (!controller.signal.aborted) setDestinations("error"); }
    })();
    return () => controller.abort();
  }, [open, tenantId]);

  function reset() {
    setStep("church"); setDestinations(null); setSelected(null); setInvite(null); setSent(null); setError(null);
    setForm({ firstName: "", kind: "email", contact: "", note: "" }); setAgreed(false); setAdult(false); setDate(today);
  }
  function change(next: boolean) {
    if (busy) return;
    if (!next) reset();
    onOpenChange(next);
  }
  async function start() {
    if (!selected) return;
    setBusy(true); setError(null);
    const result = await request<ReferralInvite>(`/api/workspaces/${tenantId}/church-referrals`, { method: "POST", body: { receivingTenant: selected.tenantId } });
    setBusy(false);
    if (!result.ok) { setError(result.error); return; }
    setInvite(result.data); setStep("details");
  }
  const payload = referralPayload(form);
  async function send() {
    if (!invite || !payload) return;
    setBusy(true); setError(null);
    const result = await request<Sent>("/api/church-referrals", { method: "POST", body: { action: "submit", input: {
      invite: invite.invite, payload,
      consent: {
        method: "verbal", inPerson: true, date, agreed: true, age16OrOlder: true, version: invite.notice.version, locale: invite.notice.locale,
        sendingName: invite.sendingName, receivingName: invite.receivingName, receivingTenant: invite.receivingTenant, fields: consentFields(payload),
      },
    } } });
    setBusy(false);
    if (!result.ok) { setError(result.error); return; }
    setSent(result.data); setStep("done"); onSent?.(result.data.referral);
  }

  const items = destinations && typeof destinations === "object" ? destinations.items : [];
  const contactLabel = t(form.kind === "email" ? "email" : "phone");
  const wording = invite ? fillWording(invite.notice.wording, { sendingName: invite.sendingName, receivingName: invite.receivingName, contact: t(form.kind === "email" ? "wordingEmail" : "wordingPhone") }) : "";
  const titles: Record<Step, string> = { church: t("title"), details: t("detailsTitle"), consent: t("consentTitle"), done: t("doneTitle") };

  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogContent data-discard-guard="" className={cn("sm:max-w-md max-lg:overflow-y-auto", phoneFormDialog)} data-phone-form="" data-refer-church-dialog="" data-step={step}>
        <DialogHeader>
          <DialogTitle>{titles[step]}</DialogTitle>
          <DialogDescription className={cn(step !== "church" && step !== "done" && "sr-only")}>
            {step === "done" ? t("doneBody", { name: invite?.receivingName ?? "" }) : invite ? t("summary", { from: invite.sendingName, to: invite.receivingName }) : t("description")}
          </DialogDescription>
        </DialogHeader>

        {step === "church" && <Command shouldFilter filter={(value, search) => searchIncludes(value, search) ? 1 : 0} className="-mx-2 w-auto">
          <CommandInput placeholder={t("search")} aria-label={t("search")} className="max-lg:min-h-11" />
          <CommandList className="max-lg:max-h-none">
            {destinations === null ? <div className="flex justify-center py-6" aria-busy="true"><Spinner /></div>
              : destinations === "unavailable" ? <p className="py-6 text-center text-sm text-muted-foreground" role="status">{t("unavailable")}</p>
                : destinations === "error" ? <p className="py-6 text-center text-sm text-muted-foreground" role="status">{t("failed")}</p>
                  : <>
                    <CommandEmpty>{items.length ? t("noMatch") : t("none")}</CommandEmpty>
                    <CommandGroup>
                      {items.map((church) => {
                        const chosen = selected?.tenantId === church.tenantId;
                        return <CommandItem key={church.tenantId} value={church.name} data-checked={chosen} aria-checked={chosen} disabled={busy}
                          className="min-h-11 lg:min-h-9" data-referral-church={church.name} onSelect={() => setSelected(chosen ? null : church)}>
                          <Avatar aria-hidden="true"><AvatarFallback>{firstCharacter(church.name)}</AvatarFallback></Avatar>
                          <div className="flex min-w-0 flex-1 flex-col"><span className="font-medium break-words">{church.name}</span></div>
                          <Check aria-hidden="true" className={cn("size-4 text-foreground", !chosen && "invisible")} />
                        </CommandItem>;
                      })}
                    </CommandGroup>
                  </>}
          </CommandList>
        </Command>}

        {step === "details" && invite && <div className="flex flex-col gap-4">
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 rounded-lg border p-3 text-sm" data-referral-summary="">
            <dt className="text-muted-foreground">{t("from")}</dt><dd className="min-w-0 break-words font-medium">{invite.sendingName}</dd>
            <dt className="text-muted-foreground">{t("to")}</dt><dd className="min-w-0 break-words font-medium">{invite.receivingName}</dd>
          </dl>
          <FieldGroup className="gap-4">
            <Field><FieldLabel htmlFor="referral-first-name">{t("firstName")}</FieldLabel>
              <Input id="referral-first-name" value={form.firstName} maxLength={100} autoComplete="off" className="max-lg:min-h-11"
                onChange={(event) => setForm({ ...form, firstName: event.target.value })} /></Field>
            <Field><FieldLabel id="referral-contact-kind">{t("contactKind")}</FieldLabel>
              <ToggleGroup type="single" variant="outline" aria-labelledby="referral-contact-kind" value={form.kind} className="w-full"
                onValueChange={(value) => { if (value) setForm({ ...form, kind: value as ContactKind, contact: "" }); }}>
                <ToggleGroupItem value="email" className="flex-1 max-lg:min-h-11">{t("email")}</ToggleGroupItem>
                <ToggleGroupItem value="phone" className="flex-1 max-lg:min-h-11">{t("phone")}</ToggleGroupItem>
              </ToggleGroup></Field>
            <Field><FieldLabel htmlFor="referral-contact">{contactLabel}</FieldLabel>
              <Input id="referral-contact" type={form.kind === "email" ? "email" : "tel"} value={form.contact} maxLength={form.kind === "email" ? 254 : 40} autoComplete="off"
                className="max-lg:min-h-11" onChange={(event) => setForm({ ...form, contact: event.target.value })} /></Field>
            <Field><FieldLabel htmlFor="referral-note">{t("note")}</FieldLabel>
              <Textarea id="referral-note" value={form.note} maxLength={1000} rows={3} onChange={(event) => setForm({ ...form, note: event.target.value })} /></Field>
          </FieldGroup>
        </div>}

        {step === "consent" && invite && payload && <div className="flex flex-col gap-4">
          <div className="rounded-lg border p-4" data-referral-wording={invite.notice.version}>
            <ConsentWordingPanel wordingVersion={invite.notice.version} heading={wording} footnote={invite.notice.details}
              lines={[t("shareFirstName", { value: payload.firstName }), t(payload.contact.kind === "email" ? "shareEmail" : "sharePhone", { value: payload.contact.value }),
                ...(payload.note ? [t("shareNote")] : [])]} />
          </div>
          <FieldGroup className="gap-3">
            <Field orientation="horizontal" className="min-h-11 items-center lg:min-h-0">
              <Checkbox id="referral-agreed" className="relative max-lg:after:absolute max-lg:after:-inset-3.5" checked={agreed} onCheckedChange={(value) => setAgreed(value === true)} />
              <FieldLabel htmlFor="referral-agreed" className="font-normal">{t("agreedInPerson")}</FieldLabel></Field>
            <Field orientation="horizontal" className="min-h-11 items-center lg:min-h-0">
              <Checkbox id="referral-adult" className="relative max-lg:after:absolute max-lg:after:-inset-3.5" checked={adult} onCheckedChange={(value) => setAdult(value === true)} />
              <FieldLabel htmlFor="referral-adult" className="font-normal">{t("age16")}</FieldLabel></Field>
            <Field><FieldLabel htmlFor="referral-date">{t("consentDate")}</FieldLabel>
              <Input id="referral-date" type="date" value={date} max={today} className="max-lg:min-h-11" onChange={(event) => setDate(event.target.value)} /></Field>
          </FieldGroup>
        </div>}

        {step === "done" && sent?.subjectAccess && <div className="flex flex-col gap-2 rounded-lg border p-3" data-referral-access="">
          <p className="text-sm font-medium">{t("accessCode")}</p>
          <div className="flex items-center gap-2">
            <code className="min-w-0 flex-1 break-all rounded bg-muted px-2 py-1 font-mono text-xs">{sent.subjectAccess.token}</code>
            <CopyButton value={sent.subjectAccess.token} label={t("copyAccessCode")} />
          </div>
        </div>}

        {error && <Alert variant="destructive" role="alert" data-referral-error=""><AlertDescription>{error}</AlertDescription></Alert>}

        <DialogFooter className="sm:items-center sm:justify-between">
          {step === "church" && <>
            <p className="text-muted-foreground text-xs">{selected ? selected.name : t("pick")}</p>
            <Button type="button" className="max-lg:min-h-11" disabled={!selected || busy} onClick={() => void start()}>{busy && <Spinner />}{t("continue")}</Button>
          </>}
          {step === "details" && <>
            <Button type="button" variant="outline" className="max-lg:min-h-11" disabled={busy} onClick={() => change(false)}>{t("cancel")}</Button>
            <Button type="button" className="max-lg:min-h-11" disabled={!payload} onClick={() => { setError(null); setStep("consent"); }}>{t("continue")}</Button>
          </>}
          {step === "consent" && <>
            <Button type="button" variant="outline" className="max-lg:min-h-11" disabled={busy} onClick={() => setStep("details")}>{t("back")}</Button>
            <Button type="button" className="max-lg:min-h-11" disabled={!agreed || !adult || !date || date > today || busy} onClick={() => void send()}>{busy && <Spinner />}{t("send")}</Button>
          </>}
          {step === "done" && <Button type="button" className="max-lg:min-h-11 sm:ms-auto" onClick={() => change(false)}>{t("close")}</Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
