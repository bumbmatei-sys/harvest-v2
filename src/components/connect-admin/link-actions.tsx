"use client";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Archive, CalendarClock, CircleX, Pause, RefreshCw, Rocket } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { DateField } from "@/components/date-field";
import { PhoneSheet, PhoneSheetContent, PhoneSheetTrigger } from "@/components/phone-nav/phone-sheet";
import { localDayKey } from "@/lib/calendar-day";
import { expiryOf } from "@/lib/link-expiry";
import { useRequest } from "@/hooks/use-request";
import type { EffectiveLinkStatus, LinkAction, LinkOutcome } from "@/lib/connect-links";

type Check = { key: "checkCampaign" | "checkForm" | "checkFormDraft" | "checkFormOff" | "checkNoForm" | "checkTitle" | "checkNoTitle" | "checkResponses"; state: "pass" | "fail" | "info"; href?: string };
const reasons = ["stale", "link_archived", "campaign_archived", "form_not_published", "expiry_in_past", "invalid_transition"] as const;
type Reason = typeof reasons[number];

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

/** "Publish this link?": "Expires" starts at Never, and only what stands in the way is listed (founder plan, 13 Dec). */
export function PublishDialog({ open, onOpenChange, title, expiresAt, checks, action, trigger }: {
  open: boolean; onOpenChange: (open: boolean) => void; title?: string; expiresAt: string | null; checks: Check[]; action: ReturnType<typeof useLinkAction>; trigger?: React.ReactNode;
}) {
  const t = useTranslations("ConnectLinks");
  const stored = expiresAt ? localDayKey(new Date(expiresAt)) : "";
  const [mode, setMode] = useState<"never" | "on">(stored ? "on" : "never"), [day, setDay] = useState(stored), [seen, setSeen] = useState(open);
  if (seen !== open) { setSeen(open); if (open) { setMode(stored ? "on" : "never"); setDay(stored); } }
  const blockers = checks.filter((check) => check.state === "fail"), { busy, error } = action;
  const incomplete = mode === "on" && !day;
  // Only the form check has its own sentence for a blocker; the others say what the check says.
  const blocker = (check: Check) => check.key === "checkForm" ? t("blockers.checkForm") : t(check.key);
  return <PhoneSheet open={open} onOpenChange={(value) => { if (!busy) { onOpenChange(value); action.setError(""); } }}>
    {trigger && <PhoneSheetTrigger asChild>{trigger}</PhoneSheetTrigger>}
    <PhoneSheetContent fit title={title ?? t("publishTitle")} closeLabel={t("cancel")} className="overflow-y-auto">
      <div className="space-y-3">
        <p className="text-center text-sm text-muted-foreground">{t("publishDescription")}</p>
        {blockers.map((check) => <Alert key={check.key} variant="destructive"><CircleX aria-hidden="true" /><AlertDescription>{check.href ? <Link href={check.href} className="flex min-h-11 items-center underline underline-offset-4">{blocker(check)}</Link> : blocker(check)}</AlertDescription></Alert>)}
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm font-medium" aria-hidden="true">{t("expiresLabel")}</span>
          <ToggleGroup type="single" value={mode} onValueChange={(value) => { if (value) setMode(value as "never" | "on"); }} aria-label={t("expiresLabel")}>
            <ToggleGroupItem value="never">{t("expiresNever")}</ToggleGroupItem><ToggleGroupItem value="on">{t("expiresOn")}</ToggleGroupItem>
          </ToggleGroup>
        </div>
        {mode === "on" && <DateField label={t("expiresDay")} value={day} onChange={setDay} min={localDayKey(new Date())} required />}
        {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
        <Button type="button" className="h-12 w-full rounded-full text-[15px] font-semibold" disabled={busy !== null || blockers.length > 0 || incomplete}
          onClick={() => void action.run("publish", mode === "on" ? expiryOf(day, expiresAt) : null).then((ok) => { if (ok) onOpenChange(false); })}>
          {busy === "publish" ? t("publishing") : t("publishSubmit")}</Button>
      </div>
    </PhoneSheetContent>
  </PhoneSheet>;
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
