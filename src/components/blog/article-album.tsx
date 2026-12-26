"use client";
/* eslint-disable @next/next/no-img-element -- signed redirects from the server, not optimisable */
import { useState } from "react";
import { useTranslations } from "next-intl";
import { onDark, PhotoViewer, type ViewerPhoto } from "@/components/shared/photo-viewer";

/** An article's album: the first six photos as a grid, the sixth saying how many more there are; a tap opens the shared full-screen viewer. */
export function ArticleAlbum({ photos }: { photos: ViewerPhoto[] }) {
  const t = useTranslations("Blog.public");
  const [open, setOpen] = useState<number | null>(null);
  const shown = photos.slice(0, 6), more = photos.length - shown.length;
  if (!shown.length) return null;
  return <section aria-label={t("album")} data-blog-album>
    <ul className="m-0 grid list-none grid-cols-3 gap-1.5 overflow-hidden rounded-2xl p-0">{shown.map((photo, index) => <li key={photo.id}>
      <button type="button" onClick={() => setOpen(index)} aria-label={t("albumOpen", { position: index + 1, count: photos.length })}
        className="relative block aspect-square w-full overflow-hidden bg-muted outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50" data-blog-album-photo>
        {photo.src && <img src={photo.src} alt="" loading="lazy" decoding="async" className="size-full object-cover" />}
        {more > 0 && index === shown.length - 1 && <span aria-hidden="true" {...onDark} className="theme-preview absolute inset-0 flex items-center justify-center bg-background/65 text-xl font-bold text-foreground">{t("albumMore", { count: more })}</span>}
      </button></li>)}</ul>
    <PhotoViewer label={t("album")} photos={photos} open={open} onClose={() => setOpen(null)} />
  </section>;
}
