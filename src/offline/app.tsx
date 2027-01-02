/**
 * The offline screen (founder drawings offline-reader `off`, `none`, `pc`): the files this device keeps, in the same reader as online. It is bundled by
 * scripts/generate-offline.ts into a public script that holds no personal data: what it lists comes from the device's own copies, at run time.
 */
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { NextIntlClientProvider } from "next-intl";
import { ChevronRight, RefreshCw, WifiOff } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { FileCover } from "@/components/files/file-cover";
import { FileView } from "@/components/files/file-viewer";
import { PhoneDetailHeader } from "@/components/phone-nav/detail-header";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { Button } from "@/components/ui/button";
import { plainName } from "@/lib/my-resources";
import { listOfflineFiles, offlineOwnerKey, readOfflineFile, type OfflineFile } from "@/lib/offline-files";
import { setPdfWorker } from "@/lib/pdf-client";
import messages from "../../messages/en.json";

setPdfWorker(() => new Worker("/offline/pdf.worker.min.mjs", { type: "module" }));

const t = messages.Pwa;
const owner = () => { try { return window.localStorage.getItem(offlineOwnerKey); } catch { return null; } };
// The worker is told first, so that it waits for this try however long it takes (public/sw.js), and the page is loaded once it has said so,
// or after a second without an answer.
const again = () => {
  const worker = navigator.serviceWorker?.controller;
  if (!worker) { window.location.reload(); return; }
  let loading = false;
  const load = () => { if (loading) return; loading = true; window.location.reload(); };
  const channel = new MessageChannel();
  channel.port1.onmessage = load;
  worker.postMessage({ type: "try-again", url: window.location.href }, [channel.port2]);
  window.setTimeout(load, 1_000);
};
const titleOf = (file: OfflineFile) => file.title ?? plainName(file.name);
const lineOf = (file: OfflineFile) => file.source === "lesson" ? messages.Library.courseLine.replace("{title}", file.itemTitle) : file.ministry ?? file.itemTitle;

function Offline() {
  const user = owner();
  // Until the device has answered, and if it never does, the screen is the offline one with nothing saved: never a blank page.
  const [files, setFiles] = useState<OfflineFile[]>([]), [open, setOpen] = useState<OfflineFile | null>(null);
  useEffect(() => { void (user ? listOfflineFiles(user) : Promise.resolve([])).then(setFiles, () => setFiles([])); }, [user]);
  // The phone's own Back closes the reader, as it does elsewhere in Harvest.
  useEffect(() => { const back = () => setOpen(null); window.addEventListener("popstate", back); return () => window.removeEventListener("popstate", back); }, []);
  // The connection is back: the page is tried once, as "Try again" would, but never from under a file being read. Only the change from no
  // connection to one does this, so a server that still does not answer shows this screen again and it waits.
  const reading = open !== null;
  useEffect(() => {
    if (reading) return;
    window.addEventListener("online", again);
    return () => window.removeEventListener("online", again);
  }, [reading]);
  if (open && user) return <main className="mx-auto flex h-dvh w-full max-w-3xl flex-col" data-offline-reader="">
    <div className="phone-header-curve relative z-10"><PhoneDetailHeader strong title={titleOf(open)} backLabel={messages.FileViewer.back} onBack={() => { if ((window.history.state as { reading?: boolean } | null)?.reading) window.history.go(-1); else setOpen(null); }} testId="file-viewer-header" /></div>
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto"><FileView key={open.key} file={open} load={() => readOfflineFile(user, open.key)} /></div>
  </main>;
  if (files.length === 0) return <main className="flex min-h-dvh flex-col lg:items-center lg:justify-center" data-offline-empty="">
    <div aria-hidden="true" className="phone-header-curve relative h-19 lg:hidden" />
    <EmptyState illustration="offline" title={t.heading} description={t.description} headingLevel={1} action={<Button type="button" className="min-h-13 w-48 rounded-full text-base" onClick={again}>{t.retry}</Button>}
      className="flex-none justify-start max-lg:pt-32 [&_[data-slot=empty-description]]:text-[17px] [&_[data-slot=empty-title]]:text-[22px] [&_[data-slot=empty-title]]:font-bold" />
  </main>;
  const note = <p className="flex items-center justify-center gap-1.5 text-sm font-medium text-muted-foreground lg:justify-start"><WifiOff aria-hidden="true" className="size-4" />{t.heading}</p>;
  return <main className="mx-auto w-full max-w-3xl px-4 pb-10 lg:pt-13" data-offline-list="">
    <header className="phone-header-curve relative -mx-4 mb-4 grid grid-cols-[3.25rem_1fr_3.25rem] items-center gap-2 px-4 pt-4 pb-3 text-center lg:mx-0 lg:grid-cols-[1fr_auto] lg:px-0 lg:text-start">
      <span aria-hidden="true" className="lg:hidden" />
      <div><h1 className="text-lg font-bold tracking-tight lg:text-3xl">{t.savedTitle}</h1>{note}</div>
      <span className="justify-self-end lg:hidden"><PhoneRoundButton label={t.retry} onClick={again}><RefreshCw aria-hidden="true" className="size-[18px]" /></PhoneRoundButton></span>
      <Button type="button" variant="outline" className="hidden min-h-11 rounded-full shadow-soft lg:inline-flex" onClick={again}><RefreshCw aria-hidden="true" />{t.retry}</Button>
    </header>
    <ul className="overflow-hidden rounded-2xl border bg-card shadow-soft">{files.map((file) => <li key={file.key} className="relative after:absolute after:inset-x-4 after:bottom-0 after:h-px after:bg-[var(--hv-row-line)] last:after:hidden">
      <button type="button" data-offline-file={file.key} onClick={() => { window.history.pushState({ reading: true }, ""); setOpen(file); }}
        className="flex min-h-21 w-full items-center gap-3 px-3.5 py-2.5 text-start outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50">
        <span className="flex w-[46px] shrink-0 justify-center"><FileCover resource={file} cover={file.cover} size="small" /></span>
        <span className="min-w-0 flex-1"><span className="line-clamp-2 text-[17px] leading-snug font-bold">{titleOf(file)}</span><span className="block truncate text-sm text-muted-foreground">{lineOf(file)}</span></span>
        <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      </button></li>)}</ul>
  </main>;
}

const root = document.getElementById("offline-root");
if (root) createRoot(root).render(<NextIntlClientProvider locale="en" messages={{ FileViewer: messages.FileViewer, Library: messages.Library, EmptyState: {} }} timeZone="UTC"><Offline /></NextIntlClientProvider>);
