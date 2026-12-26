/** Derived from Shadcn UI Kit item customer-reviews9 (premium), registry retrieved 2026-11-27, approved 2026-11-27 (Link in bio rework). Visual reference only; local changes: docs/ui-sources.md. */
"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { PhotoViewer } from "@/components/shared/photo-viewer";

/**
 * Photo gallery: a grid of square thumbnails (three across, four on wide screens); a tap opens the shared full-screen photo viewer. `src` turns a picture id into an address: the public redirect, or the owner's signed preview.
 */
export function BioGallery({ title, fileIds, src, preview }: { title: string; fileIds: string[]; src: (id: string) => string | null; preview: boolean }) {
  const t = useTranslations("LinkInBio.public");
  const [open, setOpen] = useState<number | null>(null);
  const label = title || t("galleryLabel");
  return <section aria-label={label} className="space-y-2" data-bio-gallery>
    {title && <h2 className="text-base font-semibold">{title}</h2>}
    {/* The first picture large, the next ones beside it, as a mosaic. */}
    <ul className="grid grid-cols-4 gap-1.5 overflow-hidden rounded-2xl">{fileIds.map((id, index) => { const url = src(id); return <li key={id} className={index === 0 && fileIds.length > 2 ? "col-span-2 row-span-2" : fileIds.length < 3 ? "col-span-2" : ""}>
      <button type="button" tabIndex={preview ? -1 : undefined} onClick={() => { if (!preview) setOpen(index); }} aria-label={t("galleryOpen", { position: index + 1, count: fileIds.length })}
        className="relative block aspect-square h-full w-full overflow-hidden bg-muted outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50" data-bio-gallery-thumb>
        {/* eslint-disable-next-line @next/next/no-img-element -- a signed redirect from the server, not optimisable */}
        {url && <img src={url} alt="" loading="lazy" className="size-full object-cover" />}
      </button></li>; })}</ul>
    {!preview && <PhotoViewer label={label} open={open} onClose={() => setOpen(null)} photos={fileIds.map((id) => ({ id, src: src(id) }))} />}
  </section>;
}
