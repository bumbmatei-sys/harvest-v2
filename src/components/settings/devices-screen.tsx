"use client";

import { useCallback, useEffect, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { LaptopIcon, SmartphoneIcon } from "lucide-react";

import { ConfirmDialog } from "@/components/confirm-dialog";
import { AppTile } from "@/components/phone-nav/app-dock";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { request } from "@/hooks/use-request";
import { notify } from "@/lib/toast";

type Device = { id: string; current: boolean; lastUsed: string; system: string | null; browser: string | null; handheld: boolean };

/** Settings > Security > Signed-in devices: this device marked, the others with Sign out, and Sign out everywhere else. */
export function DevicesScreen() {
  const t = useTranslations("SettingsDialog.devices"), format = useFormatter();
  const [devices, setDevices] = useState<Device[] | null>(null), [busy, setBusy] = useState<string | null>(null), [failed, setFailed] = useState(""), [asking, setAsking] = useState(false);
  const load = useCallback(() => request<{ devices: Device[] }>("/api/account/devices", { method: "GET" }).then((result) => {
    if (result.ok) setDevices(result.data.devices); else setFailed(result.error);
  }), []);
  useEffect(() => { void load(); }, [load]);

  const name = (device: Device) => [device.system, device.browser].filter(Boolean).join(", ") || t("unknown");
  /** "Today", "Yesterday" or the date: a session's time moves once a day, so no clock time is promised. */
  function lastUsed(device: Device) {
    const day = (date: Date) => format.dateTime(date, { month: "long", day: "numeric", ...(date.getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" }) });
    const at = new Date(device.lastUsed), now = new Date();
    if (day(at) === day(now)) return t("today");
    if (day(at) === day(new Date(now.getTime() - 86_400_000))) return t("yesterday");
    return day(at);
  }

  async function signOut(device: Device) {
    setBusy(device.id);
    const result = await request("/api/account/devices", { method: "DELETE", body: { id: device.id } });
    setBusy(null);
    if (!result.ok) { notify.error(result.error); return; }
    await load();
  }
  async function signOutOthers() {
    const result = await request("/api/account/devices", { method: "DELETE", body: { others: true } });
    if (!result.ok) return result.error;
    await load();
  }

  if (failed) return <p role="alert" className="max-w-xl px-1 text-sm text-destructive">{failed}</p>;
  if (!devices) return <div className="flex max-w-xl justify-center py-10"><Spinner /></div>;
  const mine = devices.filter((device) => device.current), others = devices.filter((device) => !device.current);
  const row = (device: Device) => {
    const Icon = device.handheld ? SmartphoneIcon : LaptopIcon;
    return <div key={device.id} className="flex min-h-16 items-center gap-3 px-4 py-2" data-device={device.current ? "this" : "other"}>
      <AppTile app={{ icon: Icon, tone: device.current ? "green" : "blue" }} className="size-11 rounded-xl" />
      <span className="min-w-0 flex-1"><span className="block text-base font-semibold break-words">{name(device)}</span><span className="block text-sm text-muted-foreground">{device.current ? t("activeNow") : lastUsed(device)}</span></span>
      {!device.current && <Button variant="secondary" className="min-h-11 shrink-0 rounded-full" disabled={busy === device.id} onClick={() => void signOut(device)} aria-label={t("signOutName", { device: name(device) })}>
        {busy === device.id && <Spinner decorative size="sm" />}{t("signOut")}
      </Button>}
    </div>;
  };
  return <div className="flex max-w-xl flex-col gap-2" data-settings-screen="security/devices">
    <h3 className="px-1 text-sm font-medium text-muted-foreground">{t("thisDevice")}</h3>
    <Card className="gap-0 divide-y border-0 py-0 shadow-soft in-data-[slot=dialog-content]:shadow-soft">{mine.map(row)}</Card>
    {others.length > 0 && <>
      <h3 className="mt-3 px-1 text-sm font-medium text-muted-foreground">{t("otherDevices")}</h3>
      <Card className="gap-0 divide-y border-0 py-0 shadow-soft in-data-[slot=dialog-content]:shadow-soft">{others.map(row)}</Card>
      <Button variant="ghost" className="mt-3 min-h-12 w-full rounded-full bg-foreground/[0.07] text-base font-semibold text-[color-mix(in_oklab,var(--destructive)_70%,red)] hover:bg-foreground/10 hover:text-destructive dark:bg-muted dark:text-destructive" onClick={() => setAsking(true)}>{t("signOutOthers")}</Button>
    </>}
    <ConfirmDialog open={asking} onOpenChange={setAsking} title={t("confirmTitle")} confirmLabel={t("confirm")} cancelLabel={t("cancel")} onConfirm={signOutOthers} />
  </div>;
}
