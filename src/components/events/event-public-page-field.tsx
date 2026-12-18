"use client";
import { useEffect, useId, useState } from "react";
import { useTranslations } from "next-intl";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { tapArea } from "@/lib/tap-area";
import { useCrmRequest } from "@/components/crm/request";
import type { EventPublicPage } from "@/server/public-events";

/**
 * Two switches of the event editor's Access step: list the event on the ministry's public page, and mark it online (an online event never shows its place).
 * They save on their own through the public-page route, as the cover does; a draft event is not shown until it is published.
 */
export function EventPublicPageField({ endpoint, saved, disabled }: { endpoint: string; saved: boolean; disabled: boolean }) {
  const t = useTranslations("Events"), request = useCrmRequest(), id = useId();
  const [state, setState] = useState<EventPublicPage | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState("");
  useEffect(() => {
    if (!saved) return;
    let live = true;
    void request<EventPublicPage>(`${endpoint}/public-page`, { method: "GET" }).then((result) => { if (live && result.ok) setState(result.data); });
    return () => { live = false; };
  }, [endpoint, saved, request]);
  async function change(next: { listed: boolean; online: boolean; showLocation: boolean }) {
    setBusy(true); setError("");
    const result = await request<EventPublicPage>(`${endpoint}/public-page`, { method: "PUT", body: next });
    if (result.ok) setState(result.data); else setError(result.error);
    setBusy(false);
  }
  const off = disabled || busy || !saved || state === null;
  return <div className="grid gap-4" data-event-public-page>
    {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
    <div className="flex min-h-11 items-center justify-between gap-3"><Label htmlFor={`${id}-listed`}>{t("publicListed")}</Label>
      <Switch id={`${id}-listed`} className={tapArea.switch} checked={state?.listed ?? false} disabled={off} onCheckedChange={(listed) => void change({ listed, online: state?.online ?? false, showLocation: state?.showLocation ?? false })} /></div>
    <div className="flex min-h-11 items-center justify-between gap-3"><Label htmlFor={`${id}-online`}>{t("publicOnline")}</Label>
      <Switch id={`${id}-online`} className={tapArea.switch} checked={state?.online ?? false} disabled={off} onCheckedChange={(online) => void change({ listed: state?.listed ?? false, online, showLocation: state?.showLocation ?? false })} /></div>
    <div className="flex min-h-11 items-center justify-between gap-3"><Label htmlFor={`${id}-place`}>{t("publicLocation")}</Label>
      <Switch id={`${id}-place`} className={tapArea.switch} checked={state?.showLocation ?? false} disabled={off || (state?.online ?? false)}
        onCheckedChange={(showLocation) => void change({ listed: state?.listed ?? false, online: state?.online ?? false, showLocation })} /></div>
  </div>;
}
