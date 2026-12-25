"use client";
/** pdf.js for every reader, with its worker served from Harvest's own address (never a CDN). One worker for the page's lifetime. */
let start = () => new Worker(new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url), { type: "module" });
let worker: Worker | null = null;
/** The offline screen is not built by Next, so it names its own copy of the worker. */
export function setPdfWorker(next: () => Worker) { start = next; }
export async function pdfjs() {
  const lib = await import("pdfjs-dist");
  if (!worker) { worker = start(); lib.GlobalWorkerOptions.workerPort = worker; }
  return lib;
}

/** The number of pages and a small picture of the first one, for a list row or a cover. */
export async function firstPage(data: Blob, width = 240): Promise<{ pages: number; cover: string }> {
  const task = (await pdfjs()).getDocument({ data: new Uint8Array(await data.arrayBuffer()), enableXfa: false });
  try {
    const doc = await task.promise, page = await doc.getPage(1);
    const viewport = page.getViewport({ scale: width / page.getViewport({ scale: 1 }).width });
    const canvas = document.createElement("canvas");
    canvas.width = Math.floor(viewport.width); canvas.height = Math.floor(viewport.height);
    await page.render({ canvas, viewport }).promise;
    return { pages: doc.numPages, cover: canvas.toDataURL("image/jpeg", 0.8) };
  } finally { void task.destroy(); }
}
