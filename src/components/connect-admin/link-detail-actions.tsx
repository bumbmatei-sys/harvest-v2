/** Harvest-owned composition of approved parts, no new kit code: ui/button, ui/dropdown-menu (the shared sheet on a phone), the phone sheet (PhoneSheet, a centred dialog from 1024px), the shared chip row, ConfirmDialog and the publish dialog of link-actions. */
"use client";
import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Archive, CalendarClock, Copy, Ellipsis, FileImage, FileText, MonitorPlay, Pause, PenTool, RefreshCw, Rocket, Share2 } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { ChipRow } from "@/components/discover/discover-chips";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { PhoneSheet, PhoneSheetContent, phoneSheetOption } from "@/components/phone-nav/phone-sheet";
import { ShellHeaderPortal } from "@/components/shell-header-slot";
import { PublishDialog, useLinkAction, type LinkCheck } from "./link-actions";
import type { EffectiveLinkStatus } from "@/lib/connect-links";

type Props = { endpoint: string; download: string; presentHref: string; url: string; display: string; status: EffectiveLinkStatus; publicCode: string; expiresAt: string | null; checks: LinkCheck[]; canPublish: boolean };
const files = [["pdf", "printPdf", FileText], ["png", "imagePng", FileImage], ["svg", "designSvg", PenTool]] as const;

/** One link's controls (docs/plans/connect-qr-links.md): one main button by state, the rest under More, sharing in one sheet. */
export function LinkDetailActions({ endpoint, download, presentHref, url, display, status, publicCode, expiresAt, checks, canPublish }: Props) {
  const t = useTranslations("ConnectLinks"), shell = useTranslations("ComponentsAppShell");
  const action = useLinkAction(endpoint, publicCode), { busy, error, notice, run } = action;
  const [sharing, setSharing] = useState(false), [palette, setPalette] = useState<"standard" | "brand">("standard"), [copy, setCopy] = useState<"idle" | "copied" | "failed">("idle");
  const [publishing, setPublishing] = useState<"publish" | "end" | null>(null), [asking, setAsking] = useState<"disable" | "rotate" | "archive" | null>(null);
  const live = status === "published";
  const main = canPublish && !live ? "publish" : "share";
  async function copyLink() {
    try { await navigator.clipboard.writeText(url); setCopy("copied"); } catch { setCopy("failed"); }
  }
  const items = <>
    {main !== "share" && <DropdownMenuItem className="min-h-11" onSelect={() => setSharing(true)}><Share2 aria-hidden="true" />{t("share")}</DropdownMenuItem>}
    {canPublish && live && <DropdownMenuItem className="min-h-11" onSelect={() => setPublishing("end")}><CalendarClock aria-hidden="true" />{t("changeEnd")}</DropdownMenuItem>}
    {canPublish && (live || status === "expired") && <DropdownMenuItem className="min-h-11" onSelect={() => setAsking("disable")}><Pause aria-hidden="true" />{t("disable")}</DropdownMenuItem>}
    {canPublish && <DropdownMenuItem className="min-h-11" onSelect={() => setAsking("rotate")}><RefreshCw aria-hidden="true" />{t("rotate")}</DropdownMenuItem>}
    {canPublish && <DropdownMenuItem variant="destructive" className="min-h-11" onSelect={() => setAsking("archive")}><Archive aria-hidden="true" />{t("archive")}</DropdownMenuItem>}
  </>;
  const hasMore = canPublish || main !== "share";
  return <div className="w-full space-y-3" data-link-actions="">
    {hasMore && <ShellHeaderPortal><div className="ms-auto flex shrink-0 items-center lg:hidden">
      <DropdownMenu><DropdownMenuTrigger asChild><PhoneRoundButton label={t("more")} data-link-more=""><Ellipsis aria-hidden="true" className="size-5" /></PhoneRoundButton></DropdownMenuTrigger>
        <DropdownMenuContent align="end">{items}</DropdownMenuContent></DropdownMenu></div></ShellHeaderPortal>}
    <div className="flex items-center justify-center gap-2">
      <Button type="button" className="min-h-11 flex-1" disabled={busy !== null} onClick={() => main === "publish" ? setPublishing("publish") : setSharing(true)}>
        {main === "publish" ? <><Rocket aria-hidden="true" />{status === "draft" ? t("publish") : t("republish")}</> : <><Share2 aria-hidden="true" />{t("share")}</>}</Button>
      {hasMore && <DropdownMenu><DropdownMenuTrigger asChild><Button type="button" variant="outline" size="icon" className="size-11 max-lg:hidden" aria-label={t("more")} data-link-more=""><Ellipsis aria-hidden="true" /></Button></DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">{items}</DropdownMenuContent></DropdownMenu>}
    </div>
    {error && publishing === null && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
    <p role="status" className="text-sm text-muted-foreground empty:hidden">{notice}</p>
    <PublishDialog open={publishing !== null} onOpenChange={(open) => { if (!open) setPublishing(null); }} title={publishing === "end" ? t("changeEnd") : undefined} expiresAt={expiresAt} checks={checks} action={action} />
    <ConfirmDialog open={asking !== null} onOpenChange={(open) => { if (!open) setAsking(null); }} tone={asking === "archive" ? "destructive" : "neutral"}
      title={asking ? t(`${asking}Title`) : ""} description={asking ? t(`${asking}Description`) : ""} cancelLabel={t("cancel")} confirmLabel={asking ? t(`${asking}Submit`) : ""}
      onConfirm={async () => { if (asking) await run(asking); }} />
    <PhoneSheet open={sharing} onOpenChange={(open) => { setSharing(open); setCopy("idle"); }}>
      <PhoneSheetContent title={t("share")} closeLabel={shell("phoneBack")}>
        <div className="flex min-h-0 flex-col overflow-y-auto" data-link-share="">
          <button type="button" className={phoneSheetOption} onClick={() => void copyLink()}><Copy aria-hidden="true" />{copy === "copied" ? t("copied") : t("copyShare")}</button>
          <span role="status" className={copy === "failed" ? "text-sm text-muted-foreground" : "sr-only"}>{copy === "failed" ? t("copyFailed") : copy === "copied" ? t("copied") : ""}</span>
          <p className="text-muted-foreground break-all pb-2 font-mono text-sm">{display}</p>
          <ChipRow label={t("colours")} className="mx-0 px-0" chips={(["standard", "brand"] as const).map((id) => ({ id, label: t(id === "standard" ? "colourStandard" : "colourBrand"), active: palette === id, onSelect: () => setPalette(id) }))} />
          {files.map(([format, label, Icon]) => <a key={format} href={`${download}?format=${format}&palette=${palette}`} download className={phoneSheetOption}><Icon aria-hidden="true" />{t(label)}</a>)}
          <Link href={presentHref} className={phoneSheetOption}><MonitorPlay aria-hidden="true" />{t("present")}</Link>
        </div>
      </PhoneSheetContent>
    </PhoneSheet>
  </div>;
}
