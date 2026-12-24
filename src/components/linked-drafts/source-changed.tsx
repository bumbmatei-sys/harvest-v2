/** "Source changed" (U07): what is different, old struck through next to new, and the person's choice. Harvest composition of the shared PhoneDrawer (Dialog from 1024px). */
"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { PhoneDrawer } from "@/components/phone-drawer";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useRequest } from "@/hooks/use-request";
import type { ChangePart, DraftSource } from "@/lib/linked-drafts";
import { useHasUnsavedWords } from "@/lib/unsaved-words";

type View = { source: DraftSource; seen: string; editable: boolean; placeHidden: boolean; changes: { part: ChangePart; old: string | null; now: string | null; edited: boolean }[] };

export function SourceChanged({ tenantId, linkId, onClose }: { tenantId: string; linkId: string; /** `wrote` when the draft's words were changed, here or back again. */ onClose: (result: { wrote: boolean }) => void }) {
  const t = useTranslations("LinkedDrafts"), request = useRequest();
  const phone = useMediaQuery("(max-width: 1023.98px)"), unsaved = useHasUnsavedWords();
  const [open, setOpen] = useState(false), [view, setView] = useState<View | null>(null), [busy, setBusy] = useState(false);
  const [done, setDone] = useState<"use" | "keep" | null>(null), [undo, setUndo] = useState<unknown>(null), [error, setError] = useState(""), [wrote, setWrote] = useState(false);
  const endpoint = `/api/workspaces/${tenantId}/linked-drafts`;
  async function show() {
    setOpen(true); setView(null); setDone(null); setError(""); setWrote(false);
    const result = await request<View>(`${endpoint}?change=${linkId}`, { method: "GET" });
    if (result.ok) setView(result.data); else setError(result.error);
  }
  async function act(action: "use" | "keep" | "undo") {
    setBusy(true); setError("");
    const result = await request<{ undo?: unknown }>(endpoint, { method: "PATCH", body: { action, linkId, ...(action === "undo" ? { undo } : { seen: view?.seen }) } });
    setBusy(false);
    if (!result.ok) { setError(result.status === 409 ? t("moved") : result.error); return; }
    if (action === "use") setWrote(true);
    if (action === "undo") { if (done === "use") setWrote(true); setDone(null); } else { setUndo(result.data.undo); setDone(action); }
  }
  function close(next: boolean) {
    if (next) return;
    setOpen(false);
    onClose({ wrote });
  }
  const usable = !!view && view.editable && view.changes.some((change) => !change.edited);
  const body = <div className="grid gap-4" data-source-change="">
    {done ? <>
      <p role="status" className="text-sm">{t(done === "use" ? "used" : "kept")}</p>
      <div className="grid grid-cols-2 gap-2">
        <Button type="button" variant="outline" className="min-h-11" disabled={busy} onClick={() => void act("undo")}>{t("undo")}</Button>
        <Button type="button" className="min-h-11" onClick={() => close(false)}>{t("done")}</Button>
      </div>
    </> : view && <>
      <ul className="grid gap-5">{view.changes.map((change, index) => <li key={index} className="grid min-w-0 gap-5 break-words text-sm" data-change={change.part}>
        <span className="flex flex-wrap items-center gap-2 text-xs font-medium text-muted-foreground">{t(`parts.${change.part}`)}{change.edited && view.editable && <StatusBadge tone="warning" label={t("edited")} />}</span>
        {change.old !== null && <div className="grid gap-2"><span className="text-xs text-muted-foreground">{t("inDraft")}</span><del className="text-muted-foreground line-through decoration-muted-foreground/40">{change.old}</del></div>}
        {change.now !== null && <div className="grid gap-2"><span className="text-xs text-muted-foreground">{t("nowIn", { source: t(`sources.${view.source}`) })}</span><ins className="font-medium no-underline">{change.now}</ins></div>}
      </li>)}</ul>
      {view.placeHidden && view.changes.some((change) => change.part === "place") && <p className="text-sm text-muted-foreground" data-place-hidden="">{t("placeHidden")}</p>}
      <div className="grid gap-2">
        {usable && unsaved && <p className="text-sm text-muted-foreground">{t("saveFirst")}</p>}
        {usable && <Button type="button" className="min-h-11 w-full" disabled={busy || unsaved} onClick={() => void act("use")}>{t("use")}</Button>}
        <Button type="button" variant="outline" className="min-h-11 w-full" disabled={busy} onClick={() => void act("keep")}>{t("keep")}</Button>
      </div>
    </>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
  </div>;
  return <>
    <Button type="button" variant="outline" size="sm" data-round="" className="relative h-8 shrink-0 text-xs after:absolute after:inset-x-0 after:-inset-y-1.5 lg:h-9 lg:text-sm" onClick={() => void show()}>
      <span aria-hidden="true" className="size-2 rounded-full bg-warning" />{t("changed")}</Button>
    {phone ? <PhoneDrawer fit open={open} onOpenChange={close} title={t("changed")}>
      <div className="px-4 pt-1 pb-[max(1.5rem,env(safe-area-inset-bottom))]">{body}</div>
    </PhoneDrawer> : <Dialog open={open} onOpenChange={close}>
      <DialogContent aria-describedby={undefined} className="max-h-[85dvh] max-w-md overflow-y-auto"><DialogHeader><DialogTitle>{t("changed")}</DialogTitle></DialogHeader>{body}</DialogContent>
    </Dialog>}
  </>;
}
