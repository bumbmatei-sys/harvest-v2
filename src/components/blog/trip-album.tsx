"use client";
/* eslint-disable @next/next/no-img-element -- the person's own photos, served per request and never optimised */
import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Plus, Trash2 } from "lucide-react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { ResponsivePanel } from "@/components/responsive-panel";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useRequest } from "@/hooks/use-request";
import type { TeamAlbum } from "@/lib/blog-team";
import { encodeTeamPhoto } from "@/lib/team-picture";

/** A trip's album as someone on its team sees it: their own photos, "+" and "Add photos". Staff choose what appears; nothing here is public. */
export function TripAlbum({ ministryId, campaignId, initial }: { ministryId: string; campaignId: string; initial: TeamAlbum }) {
  const t = useTranslations("Blog.team"), request = useRequest();
  const api = `/api/trips/${ministryId}/${campaignId}/photos`;
  const [photos, setPhotos] = useState(initial.photos), [open, setOpen] = useState<string | null>(null), [busy, setBusy] = useState(""), [error, setError] = useState(""), [removing, setRemoving] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  /** One photo, re-made on the device without its place or time, and small (about half a megabyte). */
  async function send(file: File): Promise<string> {
    const ready = await encodeTeamPhoto(file);
    if (!ready) throw new Error("");
    const response = await fetch(api, { method: "POST", headers: { "Content-Type": ready.type }, body: ready });
    const answer = await response.json() as { id?: string; error?: string };
    if (!response.ok || !answer.id) throw new Error(answer.error ?? "");
    return answer.id;
  }
  async function add(files: File[]) {
    setError("");
    for (const [index, file] of files.entries()) {
      setBusy(t("uploading", { position: index + 1, count: files.length }));
      try {
        const id = await send(file);
        setPhotos((list) => [...list, { id }]);
      } catch (problem) { setError(problem instanceof Error && problem.message && !(problem instanceof TypeError) ? problem.message : t("refused", { name: file.name })); break; }
    }
    setBusy("");
  }
  async function remove() {
    const id = removing;
    if (!id) return undefined;
    const result = await request(`${api}/${id}`, { method: "DELETE" });
    if (!result.ok) return result.error;
    setPhotos((list) => list.filter((photo) => photo.id !== id));
    setOpen(null);
    return undefined;
  }
  const position = photos.findIndex((photo) => photo.id === open) + 1;
  return <div className="flex flex-1 flex-col gap-3" data-trip-album="">
    <div><h2 className="text-base font-semibold">{t("yours")}</h2><p className="text-sm text-muted-foreground">{t(initial.canAdd ? "hint" : "ended")}</p></div>
    <ul className="m-0 grid list-none grid-cols-3 gap-2 p-0 lg:grid-cols-5">
      {photos.map((photo, index) => <li key={photo.id} className="aspect-square min-w-0" data-trip-photo="">
        <button type="button" aria-label={t("photo", { position: index + 1 })} onClick={() => setOpen(photo.id)} className="block size-full overflow-hidden rounded-xl bg-muted outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
          <img src={`${api}/${photo.id}`} alt="" className="size-full object-cover" /></button></li>)}
      {initial.canAdd && <li className="aspect-square min-w-0"><button type="button" aria-label={t("add")} disabled={Boolean(busy)} onClick={() => input.current?.click()}
        className="grid size-full place-items-center rounded-xl bg-muted text-primary outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"><Plus aria-hidden="true" className="size-6" /></button></li>}
    </ul>
    <p className="text-xs text-muted-foreground">{t("location")}</p>
    {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
    <input ref={input} type="file" multiple accept="image/jpeg,image/png,image/webp" className="sr-only" tabIndex={-1} aria-label={t("add")} data-trip-input=""
      onChange={(event) => { const files = [...(event.target.files ?? [])]; event.target.value = ""; if (files.length) void add(files); }} />
    {initial.canAdd && <div className="sticky bottom-[calc(1rem+env(safe-area-inset-bottom))] mt-auto pt-4 lg:bottom-4"><Button type="button" className="h-12 w-full rounded-full" disabled={Boolean(busy)} onClick={() => input.current?.click()}>
      {busy ? <><Spinner decorative size="sm" />{busy}</> : <><Plus aria-hidden="true" />{t("add")}</>}</Button></div>}
    <p role="status" className="sr-only">{busy}</p>
    <ResponsivePanel fit open={open !== null} onOpenChange={(next) => { if (!next) setOpen(null); }} title={t("photo", { position })} name="data-trip-photo-panel">
      {open && <div className="space-y-3 px-1"><img src={`${api}/${open}`} alt={t("photo", { position })} className="max-h-[55dvh] w-full rounded-2xl object-contain" />
        <Button type="button" variant="ghost" className="min-h-11 w-full text-destructive" onClick={() => setRemoving(open)}><Trash2 aria-hidden="true" />{t("remove")}</Button></div>}
    </ResponsivePanel>
    <ConfirmDialog centered open={removing !== null} onOpenChange={(next) => { if (!next) setRemoving(null); }} title={t("removeQuestion")} description={t("removeConsequence")} cancelLabel={t("cancel")} confirmLabel={t("removeAny")} onConfirm={remove} />
  </div>;
}
