/** Harvest-owned, from the drawings of 24 Dec 2026: public PDFs as rows that open in Harvest's reader. There is no download anywhere. */
"use client";
import { useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { ChevronRight, FileText } from "lucide-react";
import { FileViewer } from "@/components/files/file-viewer";
import { AppTile } from "@/components/phone-nav/app-dock";
import { Card } from "@/components/ui/card";
import { byteSize } from "@/lib/files-screen";
import type { BioPdf } from "@/lib/link-in-bio";

export const pdfTitle = (name: string) => name.replace(/\.pdf$/i, "");

export function usePdfLine() {
  const t = useTranslations("LinkInBio.public"), f = useTranslations("FilesScreen"), format = useFormatter();
  return (file: BioPdf) => {
    if (file.pages) return t("pdfPages", { count: file.pages });
    const size = byteSize(file.size);
    return t("pdfLine", { size: f("sizeValue", { value: format.number(size.value, size.unit === "B" ? "integer" : "fileSize"), unit: size.unit }) });
  };
}

export function PdfRowBody({ file }: { file: BioPdf }) {
  const line = usePdfLine();
  return <><AppTile app={{ icon: FileText, tone: "teal" }} className="size-11" />
    <span className="min-w-0 flex-1 text-start"><span className="line-clamp-2 text-[15px] leading-snug font-semibold break-words">{pdfTitle(file.name)}</span>
      <span className="block truncate text-[13px] text-muted-foreground">{line(file)}</span></span></>;
}

export function BioPdfs({ title, handle, files, seeAll, preview, onOpen }: {
  title: string; handle: string; files: BioPdf[]; seeAll: boolean; preview: boolean; onOpen?: (event: React.MouseEvent) => void;
}) {
  const t = useTranslations("LinkInBio.public");
  const [reading, setReading] = useState<BioPdf | null>(null);
  const base = `/@${encodeURIComponent(handle)}`;
  // The reader asks for a grant of a few minutes, then reads with it; the bare address gives no file.
  const load = async (file: BioPdf) => {
    const headers = { "X-Harvest-Reader": "1" };
    const granted = await fetch(`${base}/pdf/${file.id}/grant`, { cache: "no-store", headers }).catch(() => null);
    if (!granted?.ok) return null;
    const { grant } = await granted.json() as { grant: string };
    const response = await fetch(`${base}/pdf/${file.id}?grant=${encodeURIComponent(grant)}`, { cache: "no-store", headers }).catch(() => null);
    return response?.ok ? response.blob() : null;
  };
  return <section aria-label={title || t("pdfsTitle")} className="space-y-2.5" data-bio-pdfs>
    {(title || seeAll) && <div className="flex items-center justify-between gap-3 px-1">
      {title ? <h2 className="min-w-0 truncate text-[15px] font-bold">{title}</h2> : <span />}
      {seeAll && <a href={`${base}/pdfs`} onClick={preview ? (event) => event.preventDefault() : undefined} tabIndex={preview ? -1 : undefined} data-bio-see-all=""
        className="-my-3 inline-flex min-h-11 items-center gap-1 rounded-md text-[13px] font-semibold text-primary outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">{t("seeAll")}<ChevronRight className="size-4" aria-hidden="true" /></a>}
    </div>}
    <Card className="gap-0 border-0 py-0"><ul className="divide-y px-3">{files.map((file) => <li key={file.id}>
      <button type="button" tabIndex={preview ? -1 : undefined} data-bio-pdf={file.id} onClick={(event) => { if (preview) return; onOpen?.(event); setReading(file); }}
        className="flex min-h-16 w-full items-center gap-3 rounded-lg py-2.5 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
        <PdfRowBody file={file} /><ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" /></button>
    </li>)}</ul></Card>
    {reading && <FileViewer open onOpenChange={(open) => { if (!open) setReading(null); }} file={{ name: pdfTitle(reading.name), mime: "application/pdf" }} load={() => load(reading)} />}
  </section>;
}
