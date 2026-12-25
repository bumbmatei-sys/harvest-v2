/** Harvest-owned composition of the shared file picker (from Files or uploaded) and installed shadcn Button: the sheet music or slides on a part. No new kit code. */
"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { FileText, Paperclip, X } from "lucide-react";
import { CatalogFilePicker } from "@/components/catalog/catalog-file-picker";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useRequest } from "@/hooks/use-request";
import type { CatalogFile } from "@/lib/catalog";

export function PartFile({ tenantId, fileId, name, onChange, children, under }: { /** What belongs right under the note, above the file. */ under?: React.ReactNode; /** The note field: the attach button stands beside it, so a part without a file is no taller. */ children: React.ReactNode; tenantId: string; fileId: string | null; /** The attached file's name, when it is known. */ name: string | null; onChange: (id: string | null, name: string | null) => void }) {
  const t = useTranslations("Services"), request = useRequest();
  const [files, setFiles] = useState<CatalogFile[] | null>(null), [loading, setLoading] = useState(false), [error, setError] = useState("");
  async function open() {
    setLoading(true); setError("");
    const result = await request<CatalogFile[]>(`/api/workspaces/${tenantId}/files?for=catalog`, { method: "GET" });
    setLoading(false);
    if (result.ok) setFiles(result.data); else setError(result.error);
  }
  return <div className="flex flex-col gap-2" data-service-part-file="">
    <div className="flex items-end gap-2">
      <div className="min-w-0 flex-1">{children}</div>
      {!fileId && !files && <Button type="button" variant="secondary" size="icon" data-round="" className="size-11 shrink-0 rounded-full" aria-label={t("addFile")} disabled={loading} onClick={() => void open()}>
        {loading ? <Spinner decorative size="sm" /> : <Paperclip aria-hidden="true" />}</Button>}
    </div>
    {under}
    {fileId && <div className="flex min-h-11 items-center gap-2 rounded-xl border px-3"><FileText aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1 truncate text-sm">{name ?? t("file")}</span>
      <Button type="button" variant="ghost" size="icon" className="-me-2 size-11 shrink-0 rounded-full" aria-label={t("removeFile")} onClick={() => { onChange(null, null); setFiles(null); }}><X aria-hidden="true" /></Button></div>}
    {!fileId && files && <CatalogFilePicker tenantId={tenantId} value={[]} files={files} onFiles={setFiles} disabled={false} limit={1} chosenLabel={t("file")}
      onChange={(next) => { const id = next[0] ?? null; if (!id) return; onChange(id, files.find((file) => file.id === id)?.name ?? null); setFiles(null); }} />}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
  </div>;
}
