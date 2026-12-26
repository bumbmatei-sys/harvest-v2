/** Harvest-owned: a share button over the installed shadcn Button and the shared ShareLinkDialog. No kit code. */
"use client";
import { useState } from "react";
import { ChevronLeft, Share } from "lucide-react";
import { useRouter } from "next/navigation";
import { ShareLinkDialog } from "@/components/share-link-dialog";
import { Button } from "@/components/ui/button";

/** Over the cover a card circle with a soft lift; in the header band the band's own circle, flat like every phone header's. */
export const circle = "shadow-soft size-11 rounded-full bg-[var(--hv-segment,var(--card))] hover:bg-[var(--hv-segment,var(--card))] [.phone-header-curve_&]:shadow-none";

export function CourseShareButton({ link, title, label, round }: { link: string; title: string; label: string; /** Over the cover: the icon alone. */ round?: boolean }) {
  const [open, setOpen] = useState(false);
  return <>
    {round
      ? <Button type="button" variant="secondary" size="icon" data-round="" aria-label={label} className={circle} onClick={() => setOpen(true)}><Share aria-hidden="true" /></Button>
      : <Button type="button" variant="outline" className="shadow-soft min-h-11 w-full rounded-full bg-card" onClick={() => setOpen(true)}><Share aria-hidden="true" />{label}</Button>}
    <ShareLinkDialog open={open} onOpenChange={setOpen} link={link} title={title} />
  </>;
}

export function CourseBackButton({ label, fallback }: { label: string; fallback: string }) {
  const router = useRouter();
  return <Button type="button" variant="secondary" size="icon" data-round="" data-testid="phone-detail-back" aria-label={label} className={circle}
    onClick={() => (window.history.length > 1 ? router.back() : router.push(fallback))}>
    <ChevronLeft aria-hidden="true" />
  </Button>;
}
