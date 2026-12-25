/** Harvest-owned: the owner's "Look inside" switch. This browser draws the first pages of the product's PDF and stores them as pictures; visitors get only those. */
"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { uploadCatalogFile } from "@/components/catalog/catalog-file-picker";
import { pdfjs } from "@/components/files/pdf-pages";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { useRequest } from "@/hooks/use-request";
import { tapArea } from "@/lib/tap-area";

const pages = 3, width = 800;

/** The first pages of a PDF as JPEG files. */
async function firstPages(data: ArrayBuffer): Promise<File[]> {
  const lib = await pdfjs(), task = lib.getDocument({ data: new Uint8Array(data), enableXfa: false });
  try {
    const doc = await task.promise, made: File[] = [];
    for (let number = 1; number <= Math.min(doc.numPages, pages); number++) {
      const page = await doc.getPage(number), viewport = page.getViewport({ scale: width / page.getViewport({ scale: 1 }).width });
      const canvas = Object.assign(document.createElement("canvas"), { width: Math.floor(viewport.width), height: Math.floor(viewport.height) });
      await page.render({ canvas, viewport }).promise;
      const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.85));
      if (!blob) throw new Error();
      made.push(new File([blob], `look-inside-${number}.jpg`, { type: "image/jpeg" }));
    }
    return made;
  } finally { void task.destroy(); }
}

export function LookInsideSwitch({ tenantId, itemId, on, disabled, onChange }: { tenantId: string; itemId: string; on: boolean; disabled: boolean; onChange: (ids: string[]) => void }) {
  const t = useTranslations("Catalog.editor.sales"), request = useRequest(), [busy, setBusy] = useState(false), [failed, setFailed] = useState(false);
  async function turn(next: boolean) {
    setFailed(false);
    if (!next) { onChange([]); return; }
    setBusy(true);
    try {
      // Read through Harvest's own address: the storage one does not let a script read it.
      const response = await fetch(`/api/workspaces/${tenantId}/catalog/${itemId}/look-inside`, { credentials: "same-origin" });
      if (!response.ok) throw new Error();
      const ids: string[] = [];
      for (const picture of await firstPages(await response.arrayBuffer())) {
        const outcome = await uploadCatalogFile(request, tenantId, picture, { onStage: () => undefined, onProgress: () => undefined });
        if (!outcome.ok) throw new Error();
        ids.push(outcome.id);
      }
      onChange(ids);
    } catch { setFailed(true); } finally { setBusy(false); }
  }
  return <div className="space-y-1" data-look-inside-switch="">
    <label className="flex min-h-11 items-center justify-between gap-3 font-medium">{t("lookInside")}
      <span className="flex items-center gap-2">{busy && <Spinner decorative size="sm" />}<Switch className={tapArea.switch} checked={on} disabled={disabled || busy} onCheckedChange={(next) => void turn(next)} /></span></label>
    {failed && <p role="alert" className="text-sm text-destructive">{t("lookInsideFailed")}</p>}
  </div>;
}
