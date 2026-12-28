/** Derived from Shadcn UI Kit item customer-reviews9 (premium), registry retrieved 2026-11-27, approved 2026-11-27 (Link in bio rework). Visual reference only; local changes: docs/ui-sources.md. */
"use client";
/* eslint-disable @next/next/no-img-element -- signed redirects from the server, not optimisable */
import { useEffect, useState } from "react";
import useEmblaCarousel from "embla-carousel-react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { prefersReducedMotion } from "@/lib/motion";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";

/** Photos are shown on black in both themes: the theme's own dark tokens, fixed for this element and what is in it (with `theme-preview`). */
export const onDark = { "data-preview-brand": "original", "data-preview-mode": "dark" } as const;
export type ViewerPhoto = { id: string; src: string | null; caption?: string };

/**
 * One photo at a time on a black full screen: swipe (embla-carousel, MIT), the arrow keys, and arrows at the sides on a computer. Shared by the link-in-bio
 * gallery and an article's album. `open` is the photo to start at, or null when closed. It is black in both themes.
 */
export function PhotoViewer({ photos, open, onClose, label }: { photos: ViewerPhoto[]; open: number | null; onClose: () => void; label: string }) {
  const t = useTranslations("PhotoViewer");
  return <Dialog open={open !== null} onOpenChange={(next) => { if (!next) onClose(); }}>
    <DialogContent showCloseButton={false} {...onDark} className="theme-preview flex h-dvh max-h-none w-screen max-w-none flex-col gap-0 rounded-none border-0 bg-background p-0 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] text-foreground sm:max-w-none" data-photo-viewer>
      <DialogTitle className="sr-only">{label}</DialogTitle>
      <DialogDescription className="sr-only">{t("hint")}</DialogDescription>
      {open !== null && <Slides photos={photos} start={open} onClose={onClose} />}
    </DialogContent>
  </Dialog>;
}

function Slides({ photos, start, onClose }: { photos: ViewerPhoto[]; start: number; onClose: () => void }) {
  const t = useTranslations("PhotoViewer");
  const [viewport, api] = useEmblaCarousel({ startIndex: start, duration: 22 });
  const [index, setIndex] = useState(start);
  useEffect(() => { if (!api) return; const select = () => setIndex(api.selectedScrollSnap()); api.on("select", select); return () => { api.off("select", select); }; }, [api]);
  const go = (by: number) => api?.scrollTo(Math.min(photos.length - 1, Math.max(0, index + by)), prefersReducedMotion());
  // Arrow keys work wherever focus is inside the open viewer (a disabled end button drops focus to the dialog).
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === "ArrowLeft") api?.scrollPrev(prefersReducedMotion()); if (event.key === "ArrowRight") api?.scrollNext(prefersReducedMotion()); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [api]);
  const caption = photos[index]?.caption;
  const arrow = "absolute top-1/2 z-10 size-11 -translate-y-1/2 rounded-full max-md:sr-only max-md:focus-visible:not-sr-only max-md:focus-visible:absolute";
  return <div className="relative flex min-h-0 flex-1 flex-col">
    <div className="flex items-center gap-3 p-3">
      <Button type="button" variant="secondary" size="icon" className="size-11 rounded-full" aria-label={t("close")} onClick={onClose}><X aria-hidden="true" /></Button>
      <p className="flex-1 text-center text-sm font-semibold md:text-start" aria-live="polite" data-photo-counter>{t("position", { position: index + 1, count: photos.length })}</p>
      <span className="size-11 md:hidden" aria-hidden="true" />
    </div>
    <div ref={viewport} className="min-h-0 flex-1 overflow-hidden" data-photo-track>
      <div className="flex h-full">{photos.map((photo, position) => <div key={photo.id} className="flex min-w-0 shrink-0 grow-0 basis-full items-center justify-center md:px-20"
        role="group" aria-roledescription="slide" aria-label={t("position", { position: position + 1, count: photos.length })} aria-hidden={position !== index || undefined}>
        {photo.src && <img src={photo.src} alt={photo.caption || t("position", { position: position + 1, count: photos.length })} loading="lazy" className="max-h-full max-w-full object-contain" />}
      </div>)}</div>
    </div>
    <p className="min-h-24 px-4 py-5 text-sm md:text-center">{caption}</p>
    {photos.length > 1 && <>
      <Button type="button" variant="secondary" size="icon" className={`${arrow} start-4`} disabled={index === 0} aria-label={t("previous")} onClick={() => go(-1)}><ChevronLeft aria-hidden="true" /></Button>
      <Button type="button" variant="secondary" size="icon" className={`${arrow} end-4`} disabled={index === photos.length - 1} aria-label={t("next")} onClick={() => go(1)}><ChevronRight aria-hidden="true" /></Button>
    </>}
  </div>;
}
