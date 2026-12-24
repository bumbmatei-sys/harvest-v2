/** Derived from Shadcn UI Kit item dashboard-modal2 (premium), registry retrieved 2026-11-27, approved 2026-11-27 (Link in bio rework). Visual reference only; local changes: docs/ui-sources.md. */
"use client";
import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Download, Share2 } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PhoneSheet, PhoneSheetContent } from "@/components/phone-nav/phone-sheet";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { CopyButton } from "@/components/copy-button";

/**
 * Share: a button that opens a dialog with the page address (read-only field and a copy button), the device's own share sheet where there is one, and
 * the page's QR code from the server's renderer with a PNG download. Nothing leaves the page unless the visitor shares it.
 */
export function BioShare({ title, handle, preview, shareUrl, controlled }: { title: string; handle: string; preview: boolean; shareUrl: string; /** Opened from a menu elsewhere: no button of its own. */ controlled?: { open: boolean; onOpenChange: (open: boolean) => void } }) {
  const t = useTranslations("LinkInBio.public");
  const [address, setAddress] = useState(""), [canShare, setCanShare] = useState(false), [drawn, setDrawn] = useState("");
  const qr = `/@${encodeURIComponent(handle)}/qr`;
  // The configured page address comes from the server; the share sheet is read when it opens (it exists only in the browser).
  // A drawer on a phone, a dialog on a desktop: decided as it opens and kept, so turning the screen never remounts it.
  const [open, setOpen] = useState(false), [phone, setPhone] = useState(false), trigger = useRef<HTMLButtonElement>(null);
  const show = () => { setAddress(shareUrl); setCanShare(typeof navigator.share === "function"); setPhone(window.matchMedia("(max-width: 767px)").matches); setOpen(true); };
  // Opened from outside: the same moment the button's own press would have prepared.
  if (controlled && controlled.open !== open) { if (controlled.open) show(); else setOpen(false); }
  const change = (next: boolean) => { setOpen(next); controlled?.onOpenChange(next); };
  const back = (event: Event) => { event.preventDefault(); trigger.current?.focus(); };
  const body = <>
      <Field><FieldLabel htmlFor="bio-share-link" className="sr-only">{t("shareLink")}</FieldLabel>
        <div className="flex items-center gap-2"><Input id="bio-share-link" readOnly value={address} className="min-h-11" onFocus={(event) => event.currentTarget.select()} /><CopyButton value={address} label={t("shareCopy")} /></div></Field>
      {canShare && <Button type="button" variant="outline" className="min-h-11" onClick={() => { void navigator.share({ url: address, title }).catch(() => undefined); }}><Share2 aria-hidden="true" />{t("shareDevice")}</Button>}
      <div className="flex flex-col items-center gap-3">
        <span className="relative block size-48">
          {drawn !== qr && <Skeleton className="absolute inset-0 rounded-md" />}
          {/* eslint-disable-next-line @next/next/no-img-element -- a server-drawn SVG of the page address */}
          <img src={qr} alt={t("qrAlt")} className="relative size-48 rounded-md border bg-card p-2" data-bio-share-qr ref={(image) => { if (image?.complete && image.naturalWidth) setDrawn(qr); }} onLoad={() => setDrawn(qr)} />
        </span>
        <Button asChild variant="outline" className="min-h-11"><a href={`${qr}?format=png&download=1`} download><Download aria-hidden="true" />{t("qrDownload")}</a></Button>
      </div>
  </>;
  return <>
    {!controlled && <Button ref={trigger} type="button" variant="outline" className="min-h-11 w-full" aria-haspopup="dialog" tabIndex={preview ? -1 : undefined} disabled={preview} onClick={show} data-bio-share><Share2 aria-hidden="true" />{title}</Button>}
    {!preview && (phone
      ? <PhoneSheet open={open} onOpenChange={change}><PhoneSheetContent title={title} closeLabel={t("shareClose")} className="overflow-y-auto" onCloseAutoFocus={back} data-bio-share-dialog="">
        <div className="flex flex-col gap-3"><p className="text-sm text-muted-foreground">{t("shareHint")}</p>{body}</div></PhoneSheetContent></PhoneSheet>
      : <Dialog open={open} onOpenChange={change}><DialogContent className="sm:max-w-md" onCloseAutoFocus={back} data-bio-share-dialog="">
        <DialogHeader><DialogTitle>{title}</DialogTitle><DialogDescription>{t("shareHint")}</DialogDescription></DialogHeader>{body}</DialogContent></Dialog>)}
  </>;
}
