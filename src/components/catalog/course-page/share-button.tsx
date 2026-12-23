/** Harvest-owned: a share button over the installed shadcn Button and the shared ShareLinkDialog. No kit code. */
"use client";
import { useState } from "react";
import { ChevronLeft, Share } from "lucide-react";
import { useRouter } from "next/navigation";
import { ShareLinkDialog } from "@/components/share-link-dialog";
import { Button } from "@/components/ui/button";

export function CourseShareButton({ link, title, label, round }: { link: string; title: string; label: string; /** Over the cover: the icon alone. */ round?: boolean }) {
  const [open, setOpen] = useState(false);
  return <>
    {round
      ? <Button type="button" variant="secondary" size="icon" data-round="" aria-label={label} className="shadow-soft size-11 rounded-full bg-card" onClick={() => setOpen(true)}><Share aria-hidden="true" /></Button>
      : <Button type="button" variant="outline" className="shadow-soft min-h-11 w-full rounded-full bg-card" onClick={() => setOpen(true)}><Share aria-hidden="true" />{label}</Button>}
    <ShareLinkDialog open={open} onOpenChange={setOpen} link={link} title={title} />
  </>;
}

export function CourseBackButton({ label, fallback }: { label: string; fallback: string }) {
  const router = useRouter();
  return <Button type="button" variant="secondary" size="icon" data-round="" data-testid="phone-detail-back" aria-label={label} className="shadow-soft size-11 rounded-full bg-card"
    onClick={() => (window.history.length > 1 ? router.back() : router.push(fallback))}>
    <ChevronLeft aria-hidden="true" />
  </Button>;
}
