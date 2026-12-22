"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useRequest } from "@/hooks/use-request";
import type { SendOutcome } from "@/lib/inquiries";
import { notify } from "@/lib/toast";

const purposes = ["contact", "visit"] as const;

/** Ask one listed church for contact or a visit. The church answers inside Harvest; the person's email goes only with their tick. */
export function ContactChurchDialog({ tenantId, open, onOpenChange }: { tenantId: string; open: boolean; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations("ChurchPage.contactForm"), request = useRequest();
  const [purpose, setPurpose] = useState<(typeof purposes)[number]>("contact"), [message, setMessage] = useState(""), [shareEmail, setShareEmail] = useState(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function submit() {
    setBusy(true); setError("");
    const result = await request<{ outcome: SendOutcome }>(`/api/account/churches/${tenantId}/inquiry`, { method: "POST", body: { purpose, message: message.trim(), shareEmail } });
    setBusy(false);
    if (!result.ok) { setError(result.error); return; }
    if (result.data.outcome !== "sent") { setError(t(result.data.outcome)); return; }
    setMessage(""); setShareEmail(false); onOpenChange(false); notify.success(t("sent"));
  }
  return <Dialog open={open} onOpenChange={(value) => { if (!busy) onOpenChange(value); }}>
    <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md" aria-describedby={undefined}>
      <DialogHeader><DialogTitle>{t("title")}</DialogTitle></DialogHeader>
      {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
      <Field><FieldLabel htmlFor="church-contact-purpose">{t("purpose")}</FieldLabel>
        <Select value={purpose} onValueChange={(value) => setPurpose(value as typeof purpose)}>
          <SelectTrigger id="church-contact-purpose" className="min-h-11 w-full lg:min-h-9"><SelectValue /></SelectTrigger>
          <SelectContent>{purposes.map((value) => <SelectItem key={value} value={value} className="min-h-11 lg:min-h-8">{t(`purposes.${value}`)}</SelectItem>)}</SelectContent>
        </Select></Field>
      <Field><FieldLabel htmlFor="church-contact-message">{t("message")}</FieldLabel>
        <Textarea id="church-contact-message" rows={4} maxLength={1000} value={message} onChange={(event) => setMessage(event.target.value)} /></Field>
      <label className="flex min-h-11 items-center gap-3 text-sm">
        <Checkbox className="relative max-lg:after:absolute max-lg:after:-inset-[14px]" checked={shareEmail} onCheckedChange={(value) => setShareEmail(value === true)} />{t("shareEmail")}</label>
      <DialogFooter><Button type="button" variant="outline" size="responsive" disabled={busy} onClick={() => onOpenChange(false)}>{t("cancel")}</Button>
        <Button type="button" size="responsive" disabled={busy || !message.trim()} onClick={() => void submit()}>{t("send")}</Button></DialogFooter>
    </DialogContent>
  </Dialog>;
}
