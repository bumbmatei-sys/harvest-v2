/** Harvest-owned composition on the open-source pdf.js library (pdfjs-dist, Apache-2.0, approved 2026-12-12 for FA-9): kit Buttons in a ButtonGroup (the button-group15 pattern), Skeleton and Alert. Notes: docs/ui-sources.md. */
"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { MinusIcon, PlusIcon } from "lucide-react";
import type { PDFDocumentLoadingTask, PDFDocumentProxy } from "pdfjs-dist";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ButtonGroup, ButtonGroupSeparator } from "@/components/ui/button-group";
import { Skeleton } from "@/components/ui/skeleton";
import { pdfjs } from "@/lib/pdf-client";

/** Pages drawn at most: a longer document shows its first pages and says so. */
const pageLimit = 300;
const zooms = [1, 1.5, 2];

<<<<<<< HEAD
=======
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

>>>>>>> 30601be1ab71147bb9bdd5009e54c82ae7a17408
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
  const [fit, setFit] = useState(0), [zoom, setZoom] = useState(0), [current, setCurrent] = useState(1);
  const region = useRef<HTMLDivElement>(null);
  /** The spot that was on screen when zoom was pressed: a page, and how far into it. */
  const anchor = useRef<{ page: number; x: number; y: number } | null>(null);
  /** Where the page counter reads from: the middle across, a third of the way down. */
  const spot = (view: HTMLDivElement) => { const box = view.getBoundingClientRect(); return { x: box.left + view.clientWidth / 2, y: box.top + view.clientHeight / 3 }; };
  function zoomTo(next: number) {
    const view = region.current;
    if (view) {
      const at = spot(view), pages = [...view.querySelectorAll<HTMLElement>("[data-pdf-page]")];
      const page = Math.max(0, pages.filter((item) => item.getBoundingClientRect().top <= at.y).length - 1);
      const box = pages[page]?.getBoundingClientRect();
      if (box) anchor.current = { page, x: (at.x - box.left) / box.width, y: (at.y - box.top) / box.height };
    }
    setZoom(next);
  }
  /** The page at a third of the way down the screen, or the last one once the end is reached. */
  function follow(region: HTMLDivElement) {
    const pages = [...region.querySelectorAll<HTMLElement>("[data-pdf-page]")], line = region.getBoundingClientRect().top + region.clientHeight / 3;
    const end = region.scrollTop + region.clientHeight >= region.scrollHeight - 8;
    const at = end && region.scrollTop > 0 ? pages.length : pages.filter((page) => page.getBoundingClientRect().top <= line).length;
    setCurrent(Math.max(1, at));
  }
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
  // The pages have their new size here, before the screen is drawn: scroll so the same spot stays where it was.
  useLayoutEffect(() => {
    const view = region.current, kept = anchor.current;
    anchor.current = null;
    const box = view && kept ? view.querySelectorAll<HTMLElement>("[data-pdf-page]")[kept.page]?.getBoundingClientRect() : null;
    if (!view || !kept || !box) return;
    const at = spot(view);
    view.scrollTop += box.top + kept.y * box.height - at.y;
    view.scrollLeft += box.left + kept.x * box.width - at.x;
  }, [width]);
  return <div ref={frame} className="relative flex min-h-0 flex-1 flex-col" data-pdf-viewer={doc ? "ready" : failed ? "failed" : "loading"}>
    {failed ? <div className="p-4"><Alert variant="destructive" role="alert"><AlertDescription>{t("pdfFailed")}</AlertDescription></Alert></div>
      : !doc ? <div className="space-y-3 p-4" role="status" aria-busy="true" aria-label={t("loading")}><Skeleton className="mx-auto aspect-[3/4] w-full max-w-xl" /></div>
      : <>
        <div ref={region} tabIndex={0} role="region" aria-label={name} onScroll={(event) => follow(event.currentTarget)} className="min-h-0 flex-1 overflow-auto overscroll-contain bg-muted dark:bg-background px-4 pt-4 pb-24 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50" data-pdf-pages={doc.numPages}>
          <div className="mx-auto flex w-max min-w-full flex-col items-center gap-4">
            {sizes.map((size, index) => <PdfPage key={index} doc={doc} number={index + 1} size={size} width={width} label={t("pageOf", { page: index + 1, count: doc.numPages, name })} />)}
            {doc.numPages > pageLimit && <p className="text-sm text-muted-foreground">{t("pdfMore", { count: pageLimit })}</p>}
          </div>
        </div>
        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-center gap-3 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          <span className="pointer-events-auto flex h-11 items-center rounded-full bg-card px-4 text-sm font-semibold tabular-nums shadow-soft" data-pdf-count="" aria-live="polite">{t("pageAt", { page: current, count: doc.numPages })}</span>
          <ButtonGroup className="pointer-events-auto rounded-full bg-card shadow-soft" aria-label={t("zoom")}>
            <Button type="button" variant="secondary" className="size-11 rounded-l-[22px] bg-card disabled:text-muted-foreground disabled:opacity-100" aria-label={t("zoomOut")} disabled={zoom === 0} onClick={() => zoomTo(zoom - 1)}><MinusIcon aria-hidden="true" /></Button>
            <ButtonGroupSeparator className="!my-2.5 bg-border" />
            <Button type="button" variant="secondary" className="size-11 rounded-r-[22px] bg-card disabled:text-muted-foreground disabled:opacity-100" aria-label={t("zoomIn")} disabled={zoom === zooms.length - 1} onClick={() => zoomTo(zoom + 1)}><PlusIcon aria-hidden="true" /></Button>
          </ButtonGroup>
        </div>
      </>}
  </div>;
}
