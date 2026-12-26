/** Harvest-owned composition of shared pieces (drawing "After getting it"): the files of a product the person has, each read in Harvest and kept offline. */
"use client";
import { createContext, useContext, useEffect, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Check, ChevronRight, Download, Ellipsis, FileText, ImageIcon, Share, Trash2 } from "lucide-react";
import { MemberFileViewer } from "@/components/files/member-file-viewer";
import { currentUser } from "@/components/files/saved-copy";
import { useOfflineSupported } from "@/components/library/resource-parts";
import { circle } from "@/components/catalog/course-page/share-button";
import { ShareLinkDialog } from "@/components/share-link-dialog";
import { Button } from "@/components/ui/button";
import { PhoneSheet, PhoneSheetContent, PhoneSheetTrigger, phoneSheetOption } from "@/components/phone-nav/phone-sheet";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Spinner } from "@/components/ui/spinner";
import { announce } from "@/lib/announce";
import { fileSizeFormat } from "@/lib/catalog";
import { keepFile, refKey } from "@/lib/member-files";
import { listOfflineFiles, offlineChanged, removeOfflineFile } from "@/lib/offline-files";
import { notify } from "@/lib/toast";
import { readParam } from "./get-product";
import { fileCard, FileFace, fileKind, fileTitle } from "./file-card";

export type OwnedFile = { id: string; name: string; /** The shown name, where one was given. */ title?: string; mime: string | null; size: number | null; pages?: number | null };
const ref = (slug: string, file: OwnedFile) => ({ source: "product" as const, slug, fileId: file.id, lessonId: null, name: file.name, mime: file.mime });

/** One reader and one view of this device's copies for the page: the rows, "Read now", the phone's "…" and the computer card share them. */
type Owned = { open: (file: OwnedFile) => void; title: (file: OwnedFile) => string; saved: ReadonlySet<string>; supported: boolean; busy: boolean; keep: () => void; drop: () => void };
const Context = createContext<Owned | null>(null);
const useOwned = () => useContext(Context)!;

export function OwnedReader({ slug, title, files, children }: { slug: string; title: string; files: OwnedFile[]; children: React.ReactNode }) {
  const t = useTranslations("Library"), supported = useOfflineSupported() === true;
  const [viewingId, setViewing] = useState<string | null>(null), [saved, setSaved] = useState<ReadonlySet<string>>(new Set()), [busy, setBusy] = useState(false);
  const viewing = files.find((file) => file.id === viewingId) ?? null, first = files[0]?.id;
  const nameOf = (file: OwnedFile) => fileTitle(file.name, title, files.length, file.title);
  async function read() {
    const user = await currentUser();
    const kept = new Set(user ? (await listOfflineFiles(user)).map((item) => item.key) : []);
    setSaved(new Set(files.filter((file) => kept.has(refKey(ref(slug, file)))).map((file) => file.id)));
  }
  useEffect(() => {
    if (!supported) return;
    const update = () => void read().catch(() => {});
    update();
    window.addEventListener(offlineChanged, update);
    return () => window.removeEventListener(offlineChanged, update);
    // Read again only when the files themselves change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supported, files.map((file) => file.id).join()]);
  async function keep() {
    const user = await currentUser();
    if (!user) return;
    setBusy(true);
    let failed = false;
    for (const file of files) if (!saved.has(file.id) && !await keepFile(user, ref(slug, file)).catch(() => null)) failed = true;
    setBusy(false);
    if (failed) notify.error(t("saveFailed")); else announce(t("savedNote"));
  }
  async function drop() {
    const user = await currentUser();
    if (user) for (const file of files) await removeOfflineFile(user, refKey(ref(slug, file))).catch(() => {});
  }
  // Arriving from "Get it for free", the first file opens at once; the address is then left clean. By id: the page may be read again while arriving.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has(readParam) || !first) return;
    const timer = window.setTimeout(() => {
      url.searchParams.delete(readParam);
      window.history.replaceState(window.history.state, "", url);
      setViewing(first);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [first]);
  return <Context.Provider value={{ open: (file) => setViewing(file.id), title: nameOf, saved, supported, busy, keep: () => void keep(), drop: () => void drop() }}>
    {children}
    {viewing && <MemberFileViewer file={{ ...ref(slug, viewing), name: nameOf(viewing) }} onClose={() => setViewing(null)} />}
  </Context.Provider>;
}

export function ReadNow({ file }: { file: OwnedFile }) {
  const t = useTranslations("ProductPage"), { open } = useOwned();
  return <Button type="button" className="min-h-13 w-full rounded-full text-base" onClick={() => open(file)}>{t("readNow")}</Button>;
}

/** The phone's "…": share, and keep the files on this device or take them off, in the shared drawer. */
export function OwnedMenu({ title, link, shareTitle }: { title: string; link: string; shareTitle: string }) {
  const t = useTranslations("ProductPage"), l = useTranslations("Library"), common = useTranslations("ComponentsAppShell"), { saved, supported, busy, keep, drop } = useOwned();
  const [open, setOpen] = useState(false), [sharing, setSharing] = useState(false);
  const pick = (act: () => void) => () => { setOpen(false); act(); };
  return <>
    <PhoneSheet open={open} onOpenChange={setOpen}>
      {/* The same circle as Back beside it. */}
      <PhoneSheetTrigger asChild><Button type="button" variant="secondary" size="icon" data-round="" aria-label={l("more")} className={circle} data-product-more="">{busy ? <Spinner decorative size="sm" /> : <Ellipsis aria-hidden="true" />}</Button></PhoneSheetTrigger>
      <PhoneSheetContent title={title} closeLabel={common("phoneBack")}>
        <button type="button" className={phoneSheetOption} onClick={pick(() => setSharing(true))}><Share aria-hidden="true" />{t("share")}</button>
        {supported && (saved.size > 0 ? <button type="button" className={phoneSheetOption} onClick={pick(drop)}><Trash2 aria-hidden="true" />{l("removeOffline")}</button>
          : <button type="button" className={phoneSheetOption} disabled={busy} onClick={pick(keep)}><Download aria-hidden="true" />{l("saveOffline")}</button>)}
      </PhoneSheetContent>
    </PhoneSheet>
    <ShareLinkDialog open={sharing} onOpenChange={setSharing} link={link} title={shareTitle} />
  </>;
}

/** The computer's "Save offline"; once saved it says so, and pressing it offers to take the files off this device. */
export function OwnedSave() {
  const t = useTranslations("ProductPage"), l = useTranslations("Library"), { saved, supported, busy, keep, drop } = useOwned();
  if (!supported) return null;
  const look = "min-h-13 rounded-full bg-card px-6 text-base shadow-soft";
  if (saved.size === 0) return <Button type="button" variant="outline" className={look} disabled={busy} onClick={keep} data-product-save="">{busy ? <Spinner decorative size="sm" /> : <Download aria-hidden="true" />}{l("saveOffline")}</Button>;
  return <DropdownMenu>
    <DropdownMenuTrigger asChild><Button type="button" variant="outline" className={look} data-product-save=""><Check aria-hidden="true" />{t("savedOffline")}</Button></DropdownMenuTrigger>
    <DropdownMenuContent align="start" className="w-56"><DropdownMenuItem className="min-h-11" onSelect={drop}><Trash2 aria-hidden="true" />{l("removeOffline")}</DropdownMenuItem></DropdownMenuContent>
  </DropdownMenu>;
}

/** The computer's "Your files": each card opens the reader. */
export function OwnedCards({ files, label }: { files: OwnedFile[]; label: string }) {
  const t = useTranslations("ProductPage"), c = useTranslations("CatalogPublic"), format = useFormatter(), { open, title, saved } = useOwned();
  return <ul aria-label={label} className="grid gap-4.5 md:grid-cols-2 lg:grid-cols-3">{files.map((file, index) => {
    const name = title(file), facts = [t("type", { mime: fileKind(file.mime) }), file.pages ? t("pages", { count: file.pages }) : file.size === null ? null : format.number(...fileSizeFormat(file.size))].filter(Boolean).join(", ");
    return <li key={file.id} className="min-w-0">
      <button type="button" aria-label={c("openNamed", { name })} onClick={() => open(file)} className={`${fileCard} outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50`} data-file-card="">
        <FileFace index={index} mime={file.mime} name={name} line={saved.has(file.id) ? t("savedLine", { line: facts }) : facts} />
        <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      </button>
    </li>;
  })}</ul>;
}

function Row({ file }: { file: OwnedFile }) {
  const t = useTranslations("ProductPage"), c = useTranslations("CatalogPublic"), format = useFormatter(), { open, title, saved } = useOwned();
  const Icon = file.mime?.startsWith("image/") ? ImageIcon : FileText, name = title(file);
  const facts = [file.mime ? t("type", { mime: file.mime === "application/pdf" ? "pdf" : file.mime.startsWith("image/") ? "image" : "text" }) : null,
    file.size === null ? null : format.number(...fileSizeFormat(file.size))].filter(Boolean).join(", ");
  return <li data-member-file={file.id}>
    <button type="button" aria-label={c("openNamed", { name })} onClick={() => open(file)}
      className="flex min-h-16 w-full items-center gap-3 rounded-xl py-2.5 text-start outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
      <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[var(--hv-tile-blue)] text-[var(--hv-tile-fg)]"><Icon className="size-4" /></span>
      <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{name}</span><span className="block truncate text-xs text-muted-foreground" data-file-line="">{saved.has(file.id) ? t("savedLine", { line: facts }) : facts}</span></span>
      <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
    </button>
  </li>;
}

export function OwnedFiles({ files, label }: { files: OwnedFile[]; label: string }) {
  return <ul aria-label={label} className="divide-y rounded-2xl bg-card px-3 text-start shadow-soft">{files.map((file) => <Row key={file.id} file={file} />)}</ul>;
}
