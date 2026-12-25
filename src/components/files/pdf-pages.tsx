/** Harvest-owned composition on the open-source pdf.js library (pdfjs-dist, Apache-2.0, approved 2026-12-12 for FA-9): kit Buttons in a ButtonGroup (the button-group15 pattern), Skeleton and Alert. Notes: docs/ui-sources.md. */
"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { ZoomInIcon, ZoomOutIcon } from "lucide-react";
import type { PDFDocumentLoadingTask, PDFDocumentProxy } from "pdfjs-dist";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import { Skeleton } from "@/components/ui/skeleton";

/** Pages drawn at most: a longer document shows its first pages and says so. */
const pageLimit = 300;
const zooms = [1, 1.5, 2];

let worker: Worker | null = null;
/** pdf.js with its worker served from Harvest's own address (bundled by the build, never a CDN). One worker for the page's lifetime. */
export async function pdfjs() {
  const lib = await import("pdfjs-dist");
  if (!worker) {
    worker = new Worker(new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url), { type: "module" });
    lib.GlobalWorkerOptions.workerPort = worker;
  }
  return lib;
}

type Size = { width: number; height: number };

/** One page: a placeholder of the page's shape, drawn into a canvas once it comes near the screen, again when the width or zoom changes. */
function PdfPage({ doc, number, size, width, label }: { doc: PDFDocumentProxy; number: number; size: Size; width: number; label: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const element = canvas.current;
    if (!element || near) return;
    const observer = new IntersectionObserver((entries) => { if (entries.some((entry) => entry.isIntersecting)) setNear(true); }, { rootMargin: "800px 0px" });
    observer.observe(element);
    return () => observer.disconnect();
  }, [near]);
  useEffect(() => {
    const element = canvas.current;
    if (!near || !element || width <= 0) return;
    let live = true, task: { cancel: () => void } | null = null;
    (async () => {
      const page = await doc.getPage(number);
      if (!live) return;
      const viewport = page.getViewport({ scale: width / size.width });
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      element.width = Math.floor(viewport.width * ratio);
      element.height = Math.floor(viewport.height * ratio);
      const render = page.render({ canvas: element, viewport, transform: ratio === 1 ? undefined : [ratio, 0, 0, ratio, 0, 0] });
      task = render;
      await render.promise.catch(() => {});
    })().catch(() => {});
    return () => { live = false; task?.cancel(); };
  }, [doc, near, number, size.width, width]);
  return <canvas ref={canvas} role="img" aria-label={label} data-pdf-page={number} onContextMenu={(event) => event.preventDefault()}
    className="block bg-card shadow-soft select-none" style={{ width, height: (width * size.height) / size.width }} />;
}

/**
 * A PDF drawn page by page inside Harvest (FA-9): pdf.js renders each page into a canvas (no text layer, no links, no download or print control),
 * pages fit the screen's width, and zoom out and zoom in sit in a ButtonGroup at the bottom. A zoomed page scrolls sideways inside the viewer only.
 */
export function PdfPages({ data, name }: { data: Blob; name: string }) {
  const t = useTranslations("FileViewer");
  const frame = useRef<HTMLDivElement>(null);
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null), [sizes, setSizes] = useState<Size[]>([]), [failed, setFailed] = useState(false);
  const [fit, setFit] = useState(0), [zoom, setZoom] = useState(0);
  useEffect(() => {
    let live = true, task: PDFDocumentLoadingTask | null = null;
    (async () => {
      const lib = await pdfjs();
      const bytes = new Uint8Array(await data.arrayBuffer());
      if (!live) return;
      task = lib.getDocument({ data: bytes, enableXfa: false });
      const opened = await task.promise;
      const pages: Size[] = [];
      for (let number = 1; number <= Math.min(opened.numPages, pageLimit); number++) {
        const viewport = (await opened.getPage(number)).getViewport({ scale: 1 });
        pages.push({ width: viewport.width, height: viewport.height });
      }
      if (!live) return;
      if (pages.length === 0) { setFailed(true); return; }
      setSizes(pages); setDoc(opened);
    })().catch(() => { if (live) setFailed(true); });
    return () => { live = false; void task?.destroy(); };
  }, [data]);
  useEffect(() => {
    const element = frame.current;
    if (!element) return;
    const measure = () => setFit(Math.max(0, element.clientWidth - 32));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const width = Math.floor(Math.min(fit, 900) * zooms[zoom]);
  return <div ref={frame} className="relative flex min-h-0 flex-1 flex-col" data-pdf-viewer={doc ? "ready" : failed ? "failed" : "loading"}>
    {failed ? <div className="p-4"><Alert variant="destructive" role="alert"><AlertDescription>{t("pdfFailed")}</AlertDescription></Alert></div>
      : !doc ? <div className="space-y-3 p-4" role="status" aria-busy="true" aria-label={t("loading")}><Skeleton className="mx-auto aspect-[3/4] w-full max-w-xl" /></div>
      : <>
        <div tabIndex={0} role="region" aria-label={name} className="min-h-0 flex-1 overflow-auto overscroll-contain bg-muted px-4 pt-4 pb-24 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50" data-pdf-pages={doc.numPages}>
          <div className="mx-auto flex w-max min-w-full flex-col items-center gap-4">
            {sizes.map((size, index) => <PdfPage key={index} doc={doc} number={index + 1} size={size} width={width} label={t("pageOf", { page: index + 1, count: doc.numPages, name })} />)}
            {doc.numPages > pageLimit && <p className="text-sm text-muted-foreground">{t("pdfMore", { count: pageLimit })}</p>}
          </div>
        </div>
        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-center gap-3 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          <span className="pointer-events-auto rounded-full bg-secondary px-3 py-1 text-xs font-medium text-secondary-foreground tabular-nums shadow-sm" data-pdf-count="">{t("pages", { count: doc.numPages })}</span>
          <ButtonGroup className="pointer-events-auto rounded-full shadow-sm" aria-label={t("zoom")}>
            <Button type="button" variant="secondary" className="size-11 rounded-l-[22px]" aria-label={t("zoomOut")} disabled={zoom === 0} onClick={() => setZoom(zoom - 1)}><ZoomOutIcon aria-hidden="true" /></Button>
            <Button type="button" variant="secondary" className="size-11 rounded-r-[22px]" aria-label={t("zoomIn")} disabled={zoom === zooms.length - 1} onClick={() => setZoom(zoom + 1)}><ZoomInIcon aria-hidden="true" /></Button>
          </ButtonGroup>
        </div>
      </>}
  </div>;
}
