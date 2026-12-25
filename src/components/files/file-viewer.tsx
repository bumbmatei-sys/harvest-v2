/** Harvest-owned composition, no kit code of its own: the shared right Sheet, full screen on phones, with PhoneDetailHeader (button-group15 back button), and inside it pdf.js pages (pdf-pages.tsx), image-popup1 (image-popup.tsx), video-player1 (video-player.tsx), the existing text preview and the shared EmptyState (empty-state15). Notes: docs/ui-sources.md, Harvest Mobile FA-9. */
"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { FileLock2 } from "lucide-react";

import { EmptyState } from "@/components/empty-state";
import { PhoneDetailHeader } from "@/components/phone-nav/detail-header";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { textViewLimit, viewerKind, viewerMime, type ViewerKind } from "@/lib/in-app-files";
import { ImagePopup } from "./image-popup";
import { PdfPages } from "./pdf-pages";
import { VideoPlayer } from "./video-player";

export type ViewerFile = { name: string; mime: string | null };
type Loaded = { kind: ViewerKind; blob: Blob; url: string | null; text: string | null } | { kind: "failed" } | null;

/** The file's bytes drawn by its in-app viewer. `load` reads them (the device copy, else Harvest's own authorised address); null when refused. */
export function FileView({ file, load }: { file: ViewerFile; load: () => Promise<Blob | null> }) {
  const t = useTranslations("FileViewer");
  const [loaded, setLoaded] = useState<Loaded>(null), [attempt, setAttempt] = useState(0);
  const kind = viewerKind(file);
  useEffect(() => {
    let live = true, url: string | null = null;
    (async () => {
      const body = await load().catch(() => null);
      if (!live) return;
      if (!body) { setLoaded({ kind: "failed" }); return; }
      const blob = new Blob([body], { type: viewerMime(file) });
      if (kind === "image" || kind === "audio" || kind === "video") url = URL.createObjectURL(blob);
      const text = kind === "text" ? (await blob.text()).slice(0, textViewLimit) : null;
      if (live) setLoaded({ kind, blob, url, text });
    })();
    return () => { live = false; if (url) URL.revokeObjectURL(url); };
    // Read once per file (and on Try again); `load` is a new function on every render of the caller.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file.name, file.mime, attempt]);

  if (!loaded) return <div className="space-y-3 p-4" role="status" aria-busy="true" aria-label={t("loading")} data-file-view="loading"><Skeleton className="h-6 w-2/3" /><Skeleton className="aspect-[3/4] w-full max-w-xl" /></div>;
  if (loaded.kind === "failed") return <div className="p-4" data-file-view="failed"><Alert variant="destructive" role="alert"><AlertDescription className="flex flex-wrap items-center gap-3">{t("failed")}
    <Button type="button" variant="outline" className="min-h-11 lg:min-h-8" onClick={() => { setLoaded(null); setAttempt(attempt + 1); }}>{t("retry")}</Button></AlertDescription></Alert></div>;
  if (loaded.kind === "pdf") return <PdfPages data={loaded.blob} name={file.name} />;
  if (loaded.kind === "image" && loaded.url) return <div className="flex flex-1 items-center justify-center p-4" data-file-view="image">
    <ImagePopup image={{ src: loaded.url, alt: file.name }} className="w-full max-w-3xl" imageClassName="max-h-[70dvh]" />
  </div>;
  if ((loaded.kind === "video" || loaded.kind === "audio") && loaded.url) return <div className="flex flex-1 items-center justify-center p-4" data-file-view={loaded.kind}>
    <VideoPlayer src={loaded.url} kind={loaded.kind} label={file.name} className="max-w-3xl" />
  </div>;
  if (loaded.kind === "text") return <div className="p-4" data-file-view="text">
    <pre className="rounded-2xl bg-muted p-5 font-sans text-sm leading-relaxed break-words whitespace-pre-wrap" data-resource-preview="text">{loaded.text}</pre>
  </div>;
  return <div className="p-4" data-file-view="other"><EmptyState icon={FileLock2} title={t("inAppOnly")} description={t("inAppOnlyDescription")} size="compact" /></div>;
}

/**
 * A course or product file opened inside Harvest (Harvest Mobile FA-9, founder decision 12 Dec 2026): full screen on phones with the round back
 * button, the same viewer in a large centred dialog on desktop. PDFs are drawn page by page, images open full screen with zoom, audio and video play in the
 * in-app player, text shows as text, and anything else shows a card saying it opens in Harvest only. There is no download button anywhere in it.
 */
export function FileViewer({ open, onOpenChange, file, load, action }: { open: boolean; onOpenChange: (open: boolean) => void; file: ViewerFile; load: () => Promise<Blob | null>; /** One control on the right of the top bar. */ action?: React.ReactNode }) {
  const t = useTranslations("FileViewer");
  return <Sheet open={open} onOpenChange={onOpenChange}>
    {/* Phones: the whole screen. From 1024px: a large dialog in the middle, nearly the full height (founder, 25 Dec 2026), not a side panel. */}
    <SheetContent side="right" showCloseButton={false} aria-describedby={undefined} className="w-full gap-0 overflow-hidden pt-0 sm:max-w-3xl lg:inset-0 lg:m-auto lg:h-[92dvh] lg:w-[calc(100vw-4rem)] lg:max-w-4xl lg:rounded-2xl lg:border lg:shadow-lg lg:data-[state=closed]:slide-out-to-right-0 lg:data-[state=open]:slide-in-from-right-0 lg:data-[state=closed]:fade-out-0 lg:data-[state=open]:fade-in-0" data-file-viewer={viewerKind(file)}
      onContextMenu={(event) => event.preventDefault()}>
      <SheetTitle className="sr-only">{file.name}</SheetTitle>
      <div className="phone-header-curve relative z-10"><PhoneDetailHeader strong title={file.name} backLabel={t("back")} onBack={() => onOpenChange(false)} action={action} testId="file-viewer-header" /></div>
      {open && <div className="flex min-h-0 flex-1 flex-col overflow-y-auto"><FileView file={file} load={load} /></div>}
    </SheetContent>
  </Sheet>;
}
