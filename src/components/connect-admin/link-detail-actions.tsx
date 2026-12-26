/** Harvest-owned composition of approved parts, no new kit code: ui/button, ui/dropdown-menu (the shared sheet on a phone), the phone sheet (PhoneSheet, a centred dialog from 1024px), LinkRows, ui/toggle-group, ConfirmDialog and the publish sheet of link-actions. */
"use client";
import { useState, useSyncExternalStore } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Archive, CalendarClock, Check, ClipboardList, Copy, Ellipsis, Eye, FileImage, FileText, Flag, MonitorPlay, PanelsTopLeft, Pause, PenTool, RefreshCw, Rocket, Share2 } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { PhoneSheet, PhoneSheetContent } from "@/components/phone-nav/phone-sheet";
import { ShellHeaderPortal } from "@/components/shell-header-slot";
import { LinkRows, type LinkRow } from "./link-rows";
import { PublishDialog, useLinkAction, type LinkCheck } from "./link-actions";
import type { EffectiveLinkStatus } from "@/lib/connect-links";
import { expiryDay } from "@/lib/link-expiry";

type Props = {
  /** The top of the card: the code, the name and its status. */ children: React.ReactNode;
  endpoint: string; download: string; presentHref: string; editHref: string; previewHref: string; url: string; display: string; status: EffectiveLinkStatus; publicCode: string;
  expiresAt: string | null; checks: LinkCheck[]; canPublish: boolean;
  campaign: { name: string; href: string }; form: { text: string; href: string | null }; joins: string | null;
};
const files = [["pdf", "shareFilePdf", FileText, "support-1"], ["png", "shareFileImage", FileImage, "support-2"], ["svg", "shareFileDesign", PenTool, "support-3"]] as const;
/** The address as one line: a long one is cut in the middle, so the start and the code's end stay readable. */
function Address({ display }: { display: string }) {
  return <span className="flex w-full min-w-0 justify-center"><span className="truncate">{display.slice(0, -10)}</span><span className="shrink-0">{display.slice(-10)}</span></span>;
}
const pill = "h-12 rounded-full text-[15px] font-semibold";
const never = () => () => {};

/**
 * One link's screen (docs/plans/connect-qr-links.md): the code with one main button by state and Copy link, then the page it opens and its details as rows.
 * The rest is under More, sharing in one sheet. From 1024px the card is the left column.
 */
export function LinkDetail({ children, endpoint, download, presentHref, editHref, previewHref, url, display, status, publicCode, expiresAt, checks, canPublish, campaign, form, joins }: Props) {
  const t = useTranslations("ConnectLinks"), m = useTranslations("ConnectMinistry"), shell = useTranslations("ComponentsAppShell"), format = useFormatter();
  const action = useLinkAction(endpoint, publicCode), { busy, error, notice, run } = action;
  const [sharing, setSharing] = useState(false), [palette, setPalette] = useState<"standard" | "brand">("standard"), [copy, setCopy] = useState<"idle" | "copied" | "failed">("idle");
  const [publishing, setPublishing] = useState<"publish" | "end" | null>(null), [asking, setAsking] = useState<"disable" | "rotate" | "archive" | null>(null);
  const live = status !== "archived", published = status === "published";
  // The day on the person's own clock, so only the browser can say it; the server draws the row without it.
  const endDay = useSyncExternalStore(never, () => expiresAt ? format.dateTime(expiryDay(expiresAt), { timeZone: "UTC", dateStyle: "medium" }) : "", () => "");
  const main = canPublish && !published ? "publish" : "share";
  async function copyLink() {
    try { await navigator.clipboard.writeText(url); setCopy("copied"); } catch { setCopy("failed"); }
  }
  const items = <>
    {main !== "share" && <DropdownMenuItem className="min-h-11" onSelect={() => setSharing(true)}><Share2 aria-hidden="true" />{t("share")}</DropdownMenuItem>}
    {canPublish && published && <DropdownMenuItem className="min-h-11" onSelect={() => setPublishing("end")}><CalendarClock aria-hidden="true" />{t("changeEnd")}</DropdownMenuItem>}
    {canPublish && (published || status === "expired") && <DropdownMenuItem className="min-h-11" onSelect={() => setAsking("disable")}><Pause aria-hidden="true" />{t("disable")}</DropdownMenuItem>}
    {canPublish && <DropdownMenuItem className="min-h-11" onSelect={() => setAsking("rotate")}><RefreshCw aria-hidden="true" />{t("rotate")}</DropdownMenuItem>}
    {canPublish && <DropdownMenuItem variant="destructive" className="min-h-11" onSelect={() => setAsking("archive")}><Archive aria-hidden="true" />{t("archive")}</DropdownMenuItem>}
  </>;
  const hasMore = canPublish || main !== "share";
  const details: LinkRow[] = [
    { id: "campaign", title: m("campaign"), value: campaign.name, icon: Flag, accent: "primary", href: campaign.href },
    { id: "form", title: m("form"), value: form.text, icon: ClipboardList, accent: "support-2", href: form.href ?? undefined },
    { id: "expires", title: m("expires"), value: expiresAt ? endDay : m("never"), icon: CalendarClock, accent: "support-3",
      onSelect: canPublish && published ? () => setPublishing("end") : undefined },
    ...(joins ? [{ id: "joins", title: t("joins"), value: joins, icon: Check, accent: "support-1" as const }] : []),
  ];
  const share: LinkRow[] = [
    { id: "copy", title: copy === "copied" ? t("copied") : t("copyShare"), icon: Copy, accent: "primary", onSelect: () => void copyLink(), done: true },
    { id: "present", title: t("present"), icon: MonitorPlay, accent: "support-1", href: presentHref },
    ...files.map(([id, title, icon, accent]) => ({ id, title: t(title), icon, accent, download: `${download}?format=${id}&palette=${palette}` })),
  ];
  return <div className="mx-auto w-full max-w-2xl space-y-5 max-lg:pt-2 lg:grid lg:max-w-5xl lg:grid-cols-[minmax(20rem,24rem)_minmax(0,1fr)] lg:items-start lg:gap-6 lg:space-y-0" data-connect-link-detail="">
    <Card className="items-center rounded-2xl py-5 text-center">
      <CardContent className="flex w-full flex-col items-center gap-3 px-4" data-link-card="">
        {children}
        {live ? <button type="button" onClick={() => void copyLink()} aria-label={t("copyNamed", { url: display })} data-link-address=""
          className="-mt-4 flex min-h-11 w-full min-w-0 items-center justify-center rounded-lg text-sm text-muted-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"><Address display={display} /></button>
          : <span className="w-full text-sm text-muted-foreground line-through"><Address display={display} /></span>}
        {live && <div className="w-full space-y-2" data-link-actions="">
          {hasMore && <ShellHeaderPortal><div className="ms-auto flex shrink-0 items-center lg:hidden">
            <DropdownMenu><DropdownMenuTrigger asChild><PhoneRoundButton label={t("more")} data-link-more=""><Ellipsis aria-hidden="true" className="size-5" /></PhoneRoundButton></DropdownMenuTrigger>
              <DropdownMenuContent align="end">{items}</DropdownMenuContent></DropdownMenu></div></ShellHeaderPortal>}
          <div className="flex w-full items-center gap-2">
            <Button type="button" className={`${pill} min-w-0 flex-1`} disabled={busy !== null} onClick={() => main === "publish" ? setPublishing("publish") : setSharing(true)}>
              {main === "publish" ? <><Rocket aria-hidden="true" />{status === "draft" ? t("publish") : t("republish")}</> : <><Share2 aria-hidden="true" />{t("share")}</>}</Button>
            <Button type="button" variant="secondary" className={`${pill} px-4`} onClick={() => void copyLink()}>{copy === "copied" ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}{copy === "copied" ? t("copied") : t("copy")}</Button>
            {hasMore && <DropdownMenu><DropdownMenuTrigger asChild><Button type="button" variant="secondary" size="icon" className="size-12 shrink-0 rounded-full max-lg:hidden" aria-label={t("more")} data-link-more=""><Ellipsis aria-hidden="true" /></Button></DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">{items}</DropdownMenuContent></DropdownMenu>}
          </div>
          <span role="status" className={copy === "failed" ? "block text-sm text-muted-foreground" : "sr-only"}>{copy === "failed" ? t("copyFailed") : copy === "copied" ? t("copied") : ""}</span>
          {error && publishing === null && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
          <p role="status" className="text-sm text-muted-foreground empty:hidden">{notice}</p>
        </div>}
      </CardContent>
    </Card>
    <div className="min-w-0 space-y-5">
      {live && <LinkRows heading label={t("pageSection")} rows={[
        { id: "edit", title: t("editPage"), icon: PanelsTopLeft, accent: "primary", href: editHref },
        { id: "preview", title: t("previewGuest"), icon: Eye, accent: "support-1", href: previewHref },
      ]} />}
      <LinkRows heading label={t("detailsSection")} rows={details} />
    </div>
    <PublishDialog open={publishing !== null} onOpenChange={(open) => { if (!open) setPublishing(null); }} title={publishing === "end" ? t("changeEnd") : undefined} expiresAt={expiresAt} checks={checks} action={action} />
    <ConfirmDialog open={asking !== null} onOpenChange={(open) => { if (!open) setAsking(null); }} tone={asking === "archive" ? "destructive" : "neutral"}
      title={asking ? t(`${asking}Title`) : ""} description={asking ? t(`${asking}Description`) : ""} cancelLabel={t("cancel")} confirmLabel={asking ? t(`${asking}Submit`) : ""}
      onConfirm={async () => { if (asking) await run(asking); }} />
    <PhoneSheet open={sharing} onOpenChange={(open) => { setSharing(open); setCopy("idle"); }}>
      <PhoneSheetContent fit title={t("share")} closeLabel={shell("phoneBack")} className="overflow-y-auto">
        <div className="space-y-3" data-link-share="">
          <p className="min-w-0 text-center text-sm text-muted-foreground"><Address display={display} /></p>
          <LinkRows label={t("share")} rows={share} />
          {copy === "failed" && <Alert variant="destructive" data-share-copy-failed=""><AlertDescription>{t("copyFailed")}</AlertDescription></Alert>}
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-medium" aria-hidden="true">{t("color")}</span>
            <ToggleGroup type="single" value={palette} onValueChange={(value) => { if (value) setPalette(value as "standard" | "brand"); }} aria-label={t("color")}>
              <ToggleGroupItem value="standard">{t("colorBlack")}</ToggleGroupItem><ToggleGroupItem value="brand">{t("colourBrand")}</ToggleGroupItem>
            </ToggleGroup>
          </div>
        </div>
      </PhoneSheetContent>
    </PhoneSheet>
  </div>;
}
