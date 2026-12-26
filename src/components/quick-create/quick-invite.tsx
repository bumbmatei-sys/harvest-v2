"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { useRequest } from "@/hooks/use-request";
import { QuickField, QuickSheet } from "./quick-form";

const roles = ["member", "viewer", "admin"] as const;

/**
 * Invite someone (navigation reference `form()`): the existing invitation service (`POST .../invitations`, members:write). The invitation is recorded and never
 * delivered while delivery is off, so the sheet then shows the link to share by hand and says plainly that no email was sent.
 */
export function QuickInvite({ tenantId, ministryName, onClose }: { tenantId: string; ministryName?: string; onClose: () => void }) {
  const t = useTranslations("QuickCreate"), tasks = useTranslations("Tasks"), request = useRequest(), router = useRouter();
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [done, setDone] = useState<{ email: string; link: string; delivered: boolean } | null>(null), [copied, setCopied] = useState(false);
  async function submit(form: FormData) {
    const email = String(form.get("email") ?? "").trim();
    setBusy(true); setError("");
    const result = await request<{ acceptUrl?: string; delivered?: boolean }>(`/api/workspaces/${tenantId}/invitations`, { method: "POST", body: { email, role: String(form.get("role") ?? "member"), grants: {} } });
    setBusy(false);
    if (!result.ok) { setError(result.error); return; }
    setDone({ email, link: result.data.acceptUrl ?? "", delivered: result.data.delivered === true }); router.refresh();
  }
  if (done) return <QuickSheet formId="invite-done" title={t("inviteTitle")} submitLabel={t("done")} busyLabel={t("done")} busy={false} error="" onClose={onClose} onSubmit={onClose}>
    <div className="flex flex-col gap-3" role="status">
      <p className="text-[15px] font-medium">{t("inviteRecorded", { email: done.email })}</p>
      <p className="text-muted-foreground text-sm">{done.delivered ? t("inviteSent") : t("inviteNotSent")}</p>
      {done.link && <div className="flex items-center gap-2">
        <Input readOnly value={done.link} aria-label={t("inviteLink")} onFocus={(event) => event.currentTarget.select()} className="min-w-0 flex-1" />
        <Button type="button" variant="outline" size="icon" className="size-11 shrink-0" aria-label={copied ? t("copied") : t("copyLink")}
          onClick={() => { void navigator.clipboard?.writeText(done.link).then(() => setCopied(true), () => undefined); }}>{copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}</Button>
      </div>}
    </div>
  </QuickSheet>;
  return <QuickSheet formId="invite" context={ministryName && t("inviteContext", { name: ministryName })} title={t("inviteTitle")} submitLabel={t("createInvitation")} busyLabel={tasks("saving")} busy={busy} error={error} onClose={onClose} onSubmit={(form) => void submit(form)}>
    <QuickField id="qi-email" label={t("email")}><Input id="qi-email" name="email" type="email" required maxLength={200} autoComplete="off" inputMode="email" /></QuickField>
    <QuickField id="qi-role" label={t("role")}>
      <NativeSelect id="qi-role" name="role" defaultValue="member" className="w-full">{roles.map((value) => <NativeSelectOption key={value} value={value}>{t(`roles.${value}`)}</NativeSelectOption>)}</NativeSelect>
    </QuickField>
    <p className="text-muted-foreground text-xs">{t("inviteNote")}</p>
  </QuickSheet>;
}
