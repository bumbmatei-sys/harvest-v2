/** Reuse only: the shared Card, Button and InputGroup, list-block2 rows through the shared SettingsList (approved 2026-12-05) and the shared ConfirmDialog (alert-dialog1). M20, founder approval of the mobile kit lists 11 Dec 2026; no kit code in this file. Notes: docs/ui-sources.md. */
"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { CalendarPlus, Copy, PowerOff, RefreshCw } from "lucide-react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { SettingsList } from "@/components/settings/settings-list";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { copyText } from "@/lib/copy-text";
import { notify } from "@/lib/toast";

const endpoint = "/api/account/community-calendar";

/**
 * Calendar sync (M20): one line, then Get calendar link. The server returns the private address only when it issues one, so the address shows until the
 * person leaves the screen, with Copy and Add to calendar (the same address as `webcal:`). While a link exists: Reset link (a new address; the old one
 * stops updating) and Turn off, each behind the shared ConfirmDialog.
 */
export function CalendarSync({ active: initial }: { active: boolean }) {
  const t = useTranslations("CalendarSync");
  const [active, setActive] = useState(initial), [url, setUrl] = useState<string>(), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [confirm, setConfirm] = useState<"reset" | "off" | null>(null);
  async function issue() {
    const response = await fetch(endpoint, { method: "POST" }).catch(() => null);
    if (!response?.ok) return t("failed");
    const result = await response.json() as { url: string };
    setUrl(result.url); setActive(true);
  }
  async function get() {
    setBusy(true); setError("");
    const failure = await issue();
    setBusy(false);
    if (failure) setError(failure);
  }
  async function turnOff() {
    const response = await fetch(endpoint, { method: "DELETE" }).catch(() => null);
    if (!response?.ok) return t("failed");
    setUrl(undefined); setActive(false);
    notify.success(t("turnedOff"));
  }
  async function copy() {
    if (!url) return;
    if ((await copyText(url)) === "copied") notify.success(t("copied")); else notify.error(t("copyFailed"));
  }
  const webcal = url?.replace(/^https?:\/\//, "webcal://");
  return <div className="flex flex-col gap-5" data-calendar-sync={url ? "link" : active ? "on" : "off"}>
    <Card><CardContent className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">{t("line")}</p>
      {url ? <>
        <InputGroup className="min-h-11">
          <InputGroupInput readOnly value={url} aria-label={t("link")} className="min-h-11 font-mono text-xs" data-calendar-url="" onFocus={(event) => event.currentTarget.select()} />
          <InputGroupAddon align="inline-end">
            <InputGroupButton size="icon-sm" className="size-11" aria-label={t("copy")} onClick={() => void copy()} data-calendar-copy=""><Copy aria-hidden="true" /></InputGroupButton>
          </InputGroupAddon>
        </InputGroup>
        <Button asChild className="min-h-11 w-full sm:w-fit"><a href={webcal} data-calendar-add=""><CalendarPlus aria-hidden="true" />{t("add")}</a></Button>
      </> : active ? <p role="status" className="text-sm font-medium" data-calendar-on="">{t("on")}</p>
        : <Button className="min-h-11 w-full sm:w-fit" disabled={busy} onClick={() => void get()} data-calendar-get="">{t("get")}</Button>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </CardContent></Card>
    {active && <SettingsList groups={[{ id: "calendar-link", rows: [
      { id: "reset", kind: "open", icon: RefreshCw, label: t("reset"), onSelect: () => setConfirm("reset") },
      { id: "off", kind: "open", icon: PowerOff, label: t("off"), destructive: true, onSelect: () => setConfirm("off") },
    ] }]} />}
    <ConfirmDialog open={confirm === "reset"} onOpenChange={(open) => { if (!open) setConfirm(null); }} tone="neutral" title={t("resetTitle")} description={t("resetBody")}
      cancelLabel={t("cancel")} confirmLabel={t("reset")} onConfirm={issue} />
    <ConfirmDialog open={confirm === "off"} onOpenChange={(open) => { if (!open) setConfirm(null); }} tone="destructive" title={t("offTitle")} description={t("offBody")}
      cancelLabel={t("cancel")} confirmLabel={t("off")} onConfirm={turnOff} />
  </div>;
}
