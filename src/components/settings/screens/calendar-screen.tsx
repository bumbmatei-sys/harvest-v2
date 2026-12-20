"use client";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { CalendarPlus, CalendarSync, Copy, Lock } from "lucide-react";
import { copyText } from "@/lib/copy-text";
import { notify } from "@/lib/toast";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { SettingsList } from "@/components/settings/settings-list";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

const endpoint = "/api/account/community-calendar";

/**
 * Calendar sync, as in the Settings reference: an intro line, one switch (a private calendar link on or off), the link with Copy and Add to calendar while it is
 * shown, Reset private link, and the privacy note. The server returns the address only when it issues one, so it shows until the person leaves the screen; turning
 * the switch on or resetting issues a new one (the old one stops updating) and turning it off revokes it. The same routes as the free app's Calendar page.
 */
export function CalendarScreen() {
  const t = useTranslations("CalendarSync"), s = useTranslations("SettingsScreens.calendar");
  const [active, setActive] = useState<boolean | null>(null), [url, setUrl] = useState<string>(), [busy, setBusy] = useState(false), [error, setError] = useState(""), [confirm, setConfirm] = useState<"reset" | "off" | null>(null);
  useEffect(() => {
    let live = true;
    fetch(endpoint, { cache: "no-store" }).then((response) => (response.ok ? response.json() : Promise.reject(new Error()))).then((state: { active: boolean }) => { if (live) setActive(state.active); }).catch(() => { if (live) { setActive(false); setError(t("failed")); } });
    return () => { live = false; };
  }, [t]);
  if (active === null) return <div className="max-w-xl space-y-2" aria-busy="true"><Skeleton className="h-14 w-full" /></div>;
  async function issue() {
    const response = await fetch(endpoint, { method: "POST" }).catch(() => null);
    if (!response?.ok) return t("failed");
    setUrl(((await response.json()) as { url: string }).url); setActive(true);
  }
  async function turnOn() { setBusy(true); setError(""); const failure = await issue(); setBusy(false); if (failure) setError(failure); }
  async function turnOff() {
    const response = await fetch(endpoint, { method: "DELETE" }).catch(() => null);
    if (!response?.ok) return t("failed");
    setUrl(undefined); setActive(false); notify.success(t("turnedOff"));
  }
  async function copy() { if (url && (await copyText(url)) === "copied") notify.success(t("copied")); else notify.error(t("copyFailed")); }
  return <div className="max-w-xl" data-settings-screen="calendar" data-calendar-sync={url ? "link" : active ? "on" : "off"}>
    <p className="st-intro">{s("intro")}</p>
    <SettingsList groups={[{ id: "subscription", label: s("subscription"), rows: [
      { id: "sync", kind: "switch", icon: CalendarSync, label: s("sync"), checked: active, disabled: busy, onCheckedChange: (value) => { if (value) void turnOn(); else setConfirm("off"); } },
    ] }]} />
    {error && <p className="st-note" role="alert">{error}</p>}
    {url && <div className="st-stack">
      <div className="st-linkbox"><span data-calendar-url={url} className="break-all">{url.replace(/^https?:\/\//, "")}</span>
        <button type="button" className="st-round" aria-label={t("copy")} onClick={() => void copy()} data-calendar-copy=""><span className="st-round-face"><Copy aria-hidden="true" className="size-[18px]" /></span></button></div>
      <Button asChild className="min-h-12 w-full rounded-xl"><a href={url.replace(/^https?:\/\//, "webcal://")} data-calendar-add=""><CalendarPlus aria-hidden="true" />{t("add")}</a></Button>
    </div>}
    {active && <div className="st-stack"><Button type="button" variant="outline" className="min-h-12 w-full rounded-xl" onClick={() => setConfirm("reset")}>{s("resetLink")}</Button></div>}
    <p className="st-note"><Lock aria-hidden="true" className="size-3.5" />{s("note")}</p>
    <ConfirmDialog open={confirm === "reset"} onOpenChange={(open) => { if (!open) setConfirm(null); }} tone="neutral" title={t("resetTitle")} description={t("resetBody")} cancelLabel={t("cancel")} confirmLabel={t("reset")} onConfirm={issue} />
    <ConfirmDialog open={confirm === "off"} onOpenChange={(open) => { if (!open) setConfirm(null); }} tone="destructive" title={t("offTitle")} description={t("offBody")} cancelLabel={t("cancel")} confirmLabel={t("off")} onConfirm={turnOff} />
  </div>;
}
