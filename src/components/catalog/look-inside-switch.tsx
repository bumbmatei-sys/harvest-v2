/** Harvest-owned: the owner's "Look inside" switch. This browser draws the first pages of the product's PDF, shows them, and only on a yes stores them as pictures; visitors get only those. */
"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { uploadCatalogFile } from "@/components/catalog/catalog-file-picker";
import { pdfjs } from "@/components/files/pdf-pages";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { useRequest } from "@/hooks/use-request";
import { tapArea } from "@/lib/tap-area";

const width = 800, bytes = 600_000;
type Page = { blob: Blob; src: string };

/** At most three pages and never more than a third of the file (the server holds to the same rule). */
async function firstPages(data: ArrayBuffer): Promise<Page[]> {
  const lib = await pdfjs(), task = lib.getDocument({ data: new Uint8Array(data), enableXfa: false });
  try {
    const doc = await task.promise, made: Page[] = [];
    for (let number = 1; number <= Math.min(3, Math.floor(doc.numPages / 3)); number++) {
      const page = await doc.getPage(number), viewport = page.getViewport({ scale: width / page.getViewport({ scale: 1 }).width });
      const canvas = Object.assign(document.createElement("canvas"), { width: Math.floor(viewport.width), height: Math.floor(viewport.height) });
      await page.render({ canvas, viewport }).promise;
      let blob: Blob | null = null;
      for (const quality of [0.85, 0.65, 0.45]) {
        blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", quality));
        if (blob && blob.size <= bytes) break;
      }
      if (!blob || blob.size > bytes) throw new Error();
      made.push({ blob, src: canvas.toDataURL("image/jpeg", 0.6) });
    }
    return made;
  } finally { void task.destroy(); }
}

export function LookInsideSwitch({ tenantId, itemId, on, changed, disabled, onChange }: { tenantId: string; itemId: string; on: boolean; /** The pictures were switched off because the product's file changed. */ changed?: boolean; disabled: boolean; onChange: (ids: string[]) => void }) {
  const t = useTranslations("Catalog.editor.sales"), request = useRequest();
  const [busy, setBusy] = useState(false), [problem, setProblem] = useState<"failed" | "short" | null>(null), [seen, setSeen] = useState<Page[] | null>(null);
  async function turn(next: boolean) {
    setProblem(null); setSeen(null);
    if (!next) { onChange([]); return; }
    setBusy(true);
    try {
      // Read through Harvest's own address: the storage one does not let a script read it.
      const response = await fetch(`/api/workspaces/${tenantId}/catalog/${itemId}/look-inside`, { credentials: "same-origin" });
      if (!response.ok) throw new Error();
      const made = await firstPages(await response.arrayBuffer());
      if (made.length) setSeen(made); else setProblem("short");
    } catch { setProblem("failed"); } finally { setBusy(false); }
  }
  async function show() {
    if (!seen) return;
    setBusy(true); setProblem(null);
    try {
      const ids: string[] = [];
      for (const [index, page] of seen.entries()) {
        const outcome = await uploadCatalogFile(request, tenantId, new File([page.blob], `look-inside-${index + 1}.jpg`, { type: "image/jpeg" }), { onStage: () => undefined, onProgress: () => undefined });
        if (!outcome.ok) throw new Error();
        // The server marks it as a "Look inside" picture: it is no file to pick elsewhere.
        const marked = await request(`/api/workspaces/${tenantId}/catalog/${itemId}/look-inside`, { method: "POST", body: { fileId: outcome.id } });
        if (!marked.ok) throw new Error();
        ids.push(outcome.id);
      }
      onChange(ids); setSeen(null);
    } catch { setProblem("failed"); } finally { setBusy(false); }
  }
  return <div className="space-y-3" data-look-inside-switch="">
    <label className="flex min-h-11 items-center justify-between gap-3 font-medium">{t("lookInside")}
      <span className="flex items-center gap-2">{busy && <Spinner decorative size="sm" />}<Switch className={tapArea.switch} checked={on || seen !== null} disabled={disabled || busy} onCheckedChange={(next) => void turn(next)} /></span></label>
    {seen && !on && <div className="space-y-3" data-look-inside-preview="">
      <ul tabIndex={0} aria-label={t("lookInside")} className="flex gap-3 overflow-x-auto pb-1 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">{seen.map((page, index) => <li key={index} className="w-28 shrink-0 overflow-hidden rounded-lg border bg-card">
        {/* eslint-disable-next-line @next/next/no-img-element -- drawn in this browser */}
        <img src={page.src} alt={t("lookInsidePage", { page: index + 1 })} className="block h-auto w-full" />
      </li>)}</ul>
      <Button type="button" className="min-h-11" disabled={busy} onClick={() => void show()}>{t("lookInsideShow", { count: seen.length })}</Button>
    </div>}
    {changed && !on && !seen && <p role="status" className="text-sm text-muted-foreground" data-look-inside-changed="">{t("lookInsideChanged")}</p>}
    {problem && <p role="alert" className="text-sm text-destructive">{t(problem === "short" ? "lookInsideShort" : "lookInsideFailed")}</p>}
  </div>;
}
