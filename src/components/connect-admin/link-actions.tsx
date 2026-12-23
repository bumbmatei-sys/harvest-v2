"use client";
import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Archive, CalendarClock, CircleX, Pause, RefreshCw, Rocket } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useRequest } from "@/hooks/use-request";
import type { EffectiveLinkStatus, LinkAction, LinkOutcome } from "@/lib/connect-links";

type Check = { key: "checkCampaign" | "checkForm" | "checkNoForm" | "checkTitle" | "checkNoTitle" | "checkResponses"; state: "pass" | "fail" | "info" };
const reasons = ["stale", "link_archived", "campaign_archived", "form_not_published", "expiry_in_past", "invalid_transition"] as const;
type Reason = typeof reasons[number];

/** A local datetime-local value for an ISO time, so the field shows the organizer's own clock. */
function localValue(iso: string | null) {
  if (!iso) return "";
  const date = new Date(iso), offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

export type LinkCheck = Check;

/** The one request every link control makes, with its busy, error and done states. */
export function useLinkAction(endpoint: string, publicCode: string) {
  const t = useTranslations("ConnectLinks");
  const router = useRouter(), request = useRequest();
  const [busy, setBusy] = useState<LinkAction | null>(null), [error, setError] = useState(""), [notice, setNotice] = useState("");
  async function run(action: LinkAction, expiresAtValue: string | null = null) {
    setBusy(action); setError(""); setNotice("");
    const result = await request<{ outcome: LinkOutcome }>(endpoint, { method: "POST", body: { action, expectedCode: publicCode, ...(action === "publish" ? { expiresAt: expiresAtValue } : {}) } });
    setBusy(null);
    if (!result.ok) {
      const reason = result.details?.reason;
      setError(typeof reason === "string" && (reasons as readonly string[]).includes(reason) ? t(`reasons.${reason as Reason}`) : result.error);
      return false;
    }
    const outcome = result.data.outcome;
    if (outcome === "published" || outcome === "disabled" || outcome === "rotated" || outcome === "archived" || outcome === "unchanged") setNotice(t(`done.${outcome}`));
    router.refresh();
    return true;
  }
  return { busy, error, setError, notice, run };
}

/** "Publish this link?": the end date is optional, and only what stands in the way is listed (founder plan, 13 Dec). */
export function PublishDialog({ open, onOpenChange, title, expiresAt, checks, action, trigger }: {
  open: boolean; onOpenChange: (open: boolean) => void; title?: string; expiresAt: string | null; checks: Check[]; action: ReturnType<typeof useLinkAction>; trigger?: React.ReactNode;
}) {
  const t = useTranslations("ConnectLinks"), id = useId();
  const [expiry, setExpiry] = useState(localValue(expiresAt)), [seen, setSeen] = useState(open);
  if (seen !== open) { setSeen(open); if (open) setExpiry(localValue(expiresAt)); }
  const blockers = checks.filter((check) => check.state === "fail"), { busy, error } = action;
  return <Dialog open={open} onOpenChange={(value) => { if (!busy) { onOpenChange(value); action.setError(""); } }}>
    {trigger && <DialogTrigger asChild>{trigger}</DialogTrigger>}
    <DialogContent className="max-h-[90dvh] overflow-y-auto rounded-xl sm:max-w-[560px]">
      <DialogHeader><DialogTitle>{title ?? t("publishTitle")}</DialogTitle><DialogDescription>{t("publishDescription")}</DialogDescription></DialogHeader>
      {blockers.map((check) => <Alert key={check.key} variant="destructive"><CircleX aria-hidden="true" /><AlertDescription>{t(`blockers.${check.key as "checkForm"}`)}</AlertDescription></Alert>)}
      <Field><FieldLabel htmlFor={`${id}-expiry`}>{t("expiry")}</FieldLabel>
        <Input id={`${id}-expiry`} type="datetime-local" value={expiry} onChange={(event) => setExpiry(event.target.value)} className="min-h-11" /></Field>
      {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
      <DialogFooter>
        <DialogClose asChild><Button type="button" variant="ghost" className="min-h-11" disabled={busy !== null}>{t("cancel")}</Button></DialogClose>
        <Button type="button" className="min-h-11" disabled={busy !== null || blockers.length > 0} onClick={() => void action.run("publish", expiry ? new Date(expiry).toISOString() : null).then((ok) => { if (ok) onOpenChange(false); })}>
          {busy === "publish" ? t("publishing") : t("publishSubmit")}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}

export function LinkActions({ endpoint, status, publicCode, expiresAt, checks }: {
  endpoint: string; status: EffectiveLinkStatus; publicCode: string; expiresAt: string | null; checks: Check[];
}) {
  const t = useTranslations("ConnectLinks");
  const action = useLinkAction(endpoint, publicCode), { busy, error, notice, run } = action;
  const [publishOpen, setPublishOpen] = useState(false);

  const confirm = (action: Exclude<LinkAction, "publish">, Icon: typeof Pause, variant: "outline" | "destructive") => {
    const key = action === "disable" ? "disable" : action;
    return <ConfirmDialog tone={variant === "destructive" ? "destructive" : "neutral"} title={t(`${key}Title`)} description={t(`${key}Description`)} cancelLabel={t("cancel")} confirmLabel={t(`${key}Submit`)}
      onConfirm={async () => { await run(action); }}
      trigger={<Button type="button" variant="outline" size="sm" className="min-h-11" disabled={busy !== null}><Icon aria-hidden="true" />{t(key)}</Button>} />;
  };

  if (status === "archived") return null;
  const publishLabel = status === "draft" ? t("publish") : status === "published" ? t("updateExpiry") : t("republish");
  return <div className="space-y-3">
    <div className="flex flex-wrap gap-2">
      <PublishDialog open={publishOpen} onOpenChange={setPublishOpen} expiresAt={expiresAt} checks={checks} action={action}
        trigger={<Button type="button" size="sm" variant={status === "published" ? "outline" : "default"} className="min-h-11" disabled={busy !== null}>{status === "published" ? <CalendarClock aria-hidden="true" /> : <Rocket aria-hidden="true" />}{publishLabel}</Button>} />
      {status === "published" || status === "expired" ? confirm("disable", Pause, "outline") : null}
      {confirm("rotate", RefreshCw, "outline")}
      {confirm("archive", Archive, "destructive")}
    </div>
    {!publishOpen && error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
    <p role="status" className="text-sm text-muted-foreground">{notice}</p>
  </div>;
}
