/** Harvest-owned composition of shared pieces (drawing "After getting it"): the files of a product the person has, each read in Harvest and kept offline. */
"use client";
import { createContext, useContext, useEffect, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { FileText, ImageIcon } from "lucide-react";
import { MemberFileViewer } from "@/components/files/member-file-viewer";
import { SaveOffline, useSavedCopy } from "@/components/files/saved-copy";
import { Button } from "@/components/ui/button";
import { plainName } from "@/lib/my-resources";
import { fileSizeFormat } from "@/lib/catalog";
import { readParam } from "./get-product";

export type OwnedFile = { id: string; name: string; mime: string | null; size: number | null };
const ref = (slug: string, file: OwnedFile) => ({ source: "product" as const, slug, fileId: file.id, lessonId: null, name: file.name, mime: file.mime });

/** One reader for the page: the rows and both "Read now" buttons (phone footer, computer card) open the same one. */
const Open = createContext<(file: OwnedFile) => void>(() => {});

export function OwnedReader({ slug, files, children }: { slug: string; files: OwnedFile[]; children: React.ReactNode }) {
  const [viewingId, setViewing] = useState<string | null>(null);
  const viewing = files.find((file) => file.id === viewingId) ?? null, first = files[0]?.id;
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
  return <Open.Provider value={(file) => setViewing(file.id)}>
    {children}
    {viewing && <MemberFileViewer file={{ ...ref(slug, viewing), name: plainName(viewing.name) }} onClose={() => setViewing(null)} />}
  </Open.Provider>;
}

export function ReadNow({ file }: { file: OwnedFile }) {
  const t = useTranslations("ProductPage"), open = useContext(Open);
  return <Button type="button" className="min-h-13 w-full rounded-full text-base" onClick={() => open(file)}>{t("readNow")}</Button>;
}

function Row({ slug, file }: { slug: string; file: OwnedFile }) {
  const t = useTranslations("ProductPage"), c = useTranslations("CatalogPublic"), format = useFormatter(), open = useContext(Open), state = useSavedCopy(ref(slug, file));
  const Icon = file.mime?.startsWith("image/") ? ImageIcon : FileText;
  const line = [file.mime ? t("type", { mime: file.mime === "application/pdf" ? "pdf" : file.mime.startsWith("image/") ? "image" : "text" }) : null,
    file.size === null ? null : format.number(...fileSizeFormat(file.size))].filter(Boolean).join(", ");
  return <li className="flex items-center gap-2" data-member-file={file.id}>
    <button type="button" aria-label={c("openNamed", { name: file.name })} onClick={() => open(file)}
      className="flex min-h-16 min-w-0 flex-1 items-center gap-3 rounded-xl py-2.5 text-start outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
      <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[var(--hv-tile-blue)] text-[var(--hv-tile-fg)]"><Icon className="size-4" /></span>
      <span className="min-w-0"><span className="block truncate text-sm font-semibold">{plainName(file.name)}</span>{line && <span className="block truncate text-xs text-muted-foreground">{line}</span>}</span>
    </button>
    <SaveOffline state={state} name={file.name} variant="row" />
  </li>;
}

export function OwnedFiles({ slug, files, label }: { slug: string; files: OwnedFile[]; label: string }) {
  return <ul aria-label={label} className="divide-y rounded-2xl bg-card px-3 text-start shadow-soft">{files.map((file) => <Row key={file.id} slug={slug} file={file} />)}</ul>;
}
