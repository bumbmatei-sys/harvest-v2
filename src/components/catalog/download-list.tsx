"use client";
/** Harvest-owned composition, no kit code: the files of a product the person has, each with "Open" (the shared reader) and "Save offline". */
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Eye, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/empty-state";
import { MemberFileViewer } from "@/components/files/member-file-viewer";
import { SaveOffline, useSavedCopy } from "@/components/files/saved-copy";
import { plainName } from "@/lib/my-resources";

type File = { id: string; name: string; title?: string };
const ref = (slug: string, file: File) => ({ source: "product" as const, slug, fileId: file.id, lessonId: null, name: file.name, mime: null });

function Row({ slug, file, onOpen }: { slug: string; file: File; onOpen: () => void }) {
  const t = useTranslations("CatalogPublic"), state = useSavedCopy(ref(slug, file));
  return <li className="flex items-center gap-2 p-3" data-member-file={file.id}>
    <FileText className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
    <span className="min-w-0 flex-1 truncate font-medium">{file.title || plainName(file.name)}</span>
    <SaveOffline state={state} name={file.name} variant="row" />
    <Button type="button" variant="outline" className="min-h-11 rounded-full" aria-label={t("openNamed", { name: file.name })} onClick={onOpen}><Eye aria-hidden="true" />{t("open")}</Button>
  </li>;
}

export function DownloadList({ slug, files }: { slug: string; files: File[] }) {
  const t = useTranslations("CatalogPublic");
  const [viewing, setViewing] = useState<File | null>(null);
  if (files.length === 0) return <EmptyState icon={FileText} title={t("noFiles")} size="compact" />;
  return <>
    <ul aria-label={t("files")} className="divide-y rounded-lg border bg-card">{files.map((file) => <Row key={file.id} slug={slug} file={file} onOpen={() => setViewing(file)} />)}</ul>
    {viewing && <MemberFileViewer file={ref(slug, viewing)} onClose={() => setViewing(null)} />}
  </>;
}
